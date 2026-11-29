import { FieldPath } from 'firebase-admin/firestore';
import { adminDb, requireUser } from './_lib/firebaseAdmin';
import { isCertificationAdmin, requireCertificationAdmin } from './_lib/certificationAdmin';

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const PAGE_SIZE = 24;
const SCAN_BATCH_SIZE = 60;
const MAX_SEARCH_SCAN = 1200;

const encodeCursor = document => Buffer.from(JSON.stringify({ name: document.get('name'), id: document.id })).toString('base64url');
const decodeCursor = value => {
  if (!value || typeof value !== 'string') return null;
  try {
    const cursor = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    return typeof cursor.name === 'string' && typeof cursor.id === 'string' ? cursor : null;
  } catch {
    return null;
  }
};
const searchMatches = (entry, search) => {
  if (!search) return true;
  const text = [entry.name, entry.authority, entry.category, ...(entry.skills || []), ...(entry.targetRoles || [])].join(' ').toLowerCase();
  return search.split(/\s+/).every(term => text.includes(term));
};
const slugify = value => clean(value, 160).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

async function refreshCatalogMetadata() {
  const activeCount = (await adminDb.collection('certifications').where('status', '==', 'Active').count().get()).data().count;
  await adminDb.collection('catalogMetadata').doc('certifications').set({ activeCount, updatedAt: new Date().toISOString() }, { merge: true });
}

async function attachAchievementCounts(entries) {
  if (!entries.length) return entries;
  const snapshots = await adminDb.getAll(...entries.map(entry => adminDb.collection('certificationSignals').doc(entry.id)));
  const counts = new Map(snapshots.filter(snapshot => snapshot.exists).map(snapshot => [snapshot.id, Math.max(0, Number(snapshot.data().achievedCount || 0))]));
  return entries.map(entry => ({ ...entry, achievedCount: counts.get(entry.id) || 0 }));
}

async function listCatalog(req, res) {
  // Catalog edits are imported directly into Firestore. Avoid serving a stale
  // edge-cached page after an administrator publishes new credentials.
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const requestedIds = clean(req.query.ids, 600).split(',').filter(id => /^[a-z0-9-]{1,160}$/i.test(id)).slice(0, 3);
  if (requestedIds.length) {
    const documents = await adminDb.getAll(...requestedIds.map(id => adminDb.collection('certifications').doc(id)));
    const byId = new Map(documents.filter(document => document.exists && document.data().status === 'Active').map(document => [document.id, { id: document.id, ...document.data() }]));
    return res.status(200).json({ entries: await attachAchievementCounts(requestedIds.map(id => byId.get(id)).filter(Boolean)) });
  }
  const metadataPromise = adminDb.collection('catalogMetadata').doc('certifications').get();
  const category = clean(req.query.category, 100);
  const level = clean(req.query.level, 30);
  const search = clean(req.query.q, 160).toLowerCase();
  const cursor = decodeCursor(req.query.cursor);
  let query = adminDb.collection('certifications').orderBy('name').orderBy(FieldPath.documentId());
  if (cursor) query = query.startAfter(cursor.name, cursor.id);

  const entries = [];
  let lastDocument = null;
  let scanned = 0;
  let hasMore = false;
  while (entries.length < PAGE_SIZE && scanned < MAX_SEARCH_SCAN) {
    const snapshot = await query.limit(SCAN_BATCH_SIZE).get();
    if (snapshot.empty) break;
    scanned += snapshot.size;
    for (let index = 0; index < snapshot.docs.length; index += 1) {
      const document = snapshot.docs[index];
      lastDocument = document;
      const entry = { id: document.id, ...document.data() };
      if (entry.status !== 'Active' || (category && entry.category !== category) || (level && entry.level !== level) || !searchMatches(entry, search)) continue;
      entries.push(entry);
      if (entries.length === PAGE_SIZE) {
        hasMore = index < snapshot.docs.length - 1 || snapshot.size === SCAN_BATCH_SIZE;
        break;
      }
    }
    if (entries.length === PAGE_SIZE || snapshot.size < SCAN_BATCH_SIZE) break;
    query = adminDb.collection('certifications').orderBy('name').orderBy(FieldPath.documentId()).startAfter(lastDocument.get('name'), lastDocument.id);
  }
  const metadata = await metadataPromise;
  return res.status(200).json({ entries: await attachAchievementCounts(entries), nextCursor: hasMore && lastDocument ? encodeCursor(lastDocument) : null, pageSize: PAGE_SIZE, totalEntries: Number.isInteger(metadata.data()?.activeCount) ? metadata.data().activeCount : null });
}

async function toggleAchievement(user, req, res) {
  const certificationId = clean(req.body?.certificationId, 160);
  if (!certificationId) return res.status(400).json({ error: 'A certification is required.' });
  const certification = await adminDb.collection('certifications').doc(certificationId).get();
  if (!certification.exists || certification.data().status !== 'Active') return res.status(404).json({ error: 'Certification not found.' });
  const signalRef = adminDb.collection('certificationSignals').doc(certificationId);
  const memberRef = signalRef.collection('members').doc(user.uid);
  const result = await adminDb.runTransaction(async transaction => {
    const [signal, member] = await Promise.all([transaction.get(signalRef), transaction.get(memberRef)]);
    const currentCount = signal.exists ? Math.max(0, Number(signal.data().achievedCount || 0)) : 0;
    const now = new Date().toISOString();
    if (member.exists) {
      transaction.delete(memberRef);
      transaction.set(signalRef, { achievedCount: Math.max(0, currentCount - 1), updatedAt: now }, { merge: true });
      return { achieved: false, achievedCount: Math.max(0, currentCount - 1) };
    }
    transaction.set(memberRef, { achievedAt: now, isAnonymous: user.firebase?.sign_in_provider === 'anonymous' });
    transaction.set(signalRef, { achievedCount: currentCount + 1, updatedAt: now }, { merge: true });
    return { achieved: true, achievedCount: currentCount + 1 };
  });
  return res.status(200).json(result);
}

async function createSubmission(user, req, res) {
  const name = clean(req.body?.name, 160);
  const authority = clean(req.body?.authority, 160);
  const officialUrl = clean(req.body?.officialUrl, 1000);
  const note = clean(req.body?.note, 1200);
  if (!name || !authority || !/^https:\/\//i.test(officialUrl)) return res.status(400).json({ error: 'Name, issuing authority, and an HTTPS official link are required.' });
  await adminDb.collection('certificationSubmissions').add({ name, authority, officialUrl, note, status: 'Pending review', submittedByUid: user.uid, submittedAt: new Date().toISOString() });
  return res.status(201).json({ ok: true });
}

async function listSubmissions(user, res) {
  requireCertificationAdmin(user);
  const snapshot = await adminDb.collection('certificationSubmissions').orderBy('submittedAt', 'desc').limit(100).get();
  return res.status(200).json({ submissions: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
}

async function updateSubmission(user, req, res) {
  requireCertificationAdmin(user);
  const id = clean(req.body?.id, 200);
  const status = clean(req.body?.status, 40);
  if (!id || !['Pending review', 'Reviewed', 'Rejected'].includes(status)) return res.status(400).json({ error: 'A valid submission status is required.' });
  await adminDb.collection('certificationSubmissions').doc(id).set({ status, reviewedAt: new Date().toISOString(), reviewedByUid: user.uid }, { merge: true });
  return res.status(200).json({ ok: true });
}

async function publishSubmission(user, req, res) {
  requireCertificationAdmin(user);
  const submissionId = clean(req.body?.submissionId, 200);
  const submission = await adminDb.collection('certificationSubmissions').doc(submissionId).get();
  if (!submission.exists) return res.status(404).json({ error: 'Suggestion not found.' });
  const draft = req.body?.record || {};
  const name = clean(draft.name || submission.data().name, 160);
  const authority = clean(draft.authority || submission.data().authority, 160);
  const officialUrl = clean(draft.officialUrl || submission.data().officialUrl, 1000);
  const category = clean(draft.category, 100);
  const level = clean(draft.level, 30);
  if (!name || !authority || !/^https:\/\//i.test(officialUrl) || !category || !['Beginner', 'Intermediate', 'Advanced'].includes(level)) return res.status(400).json({ error: 'Name, authority, official link, category, and level are required to publish.' });
  const id = slugify(draft.id || name);
  const now = new Date().toISOString();
  await adminDb.collection('certifications').doc(id).set({
    id, name, authority, officialUrl, category, level,
    credentialType: clean(draft.credentialType, 80) || 'Certification',
    description: clean(draft.description, 1200) || submission.data().note || 'Official credential submitted for catalog review.',
    cost: clean(draft.cost, 240) || 'See official issuer pricing',
    prerequisites: clean(draft.prerequisites, 500) || 'See official issuer requirements',
    validity: clean(draft.validity, 300) || 'See official issuer policy',
    geography: clean(draft.geography, 120) || 'See official issuer details',
    skills: Array.isArray(draft.skills) ? draft.skills.map(skill => clean(skill, 60)).filter(Boolean).slice(0, 12) : [],
    targetRoles: Array.isArray(draft.targetRoles) ? draft.targetRoles.map(role => clean(role, 80)).filter(Boolean).slice(0, 12) : [],
    lastVerified: now.slice(0, 10), status: 'Active', sourceType: 'Official issuer', createdAt: now, updatedAt: now,
  }, { merge: true });
  await adminDb.collection('certificationSubmissions').doc(submissionId).set({ status: 'Published', publishedAt: now, publishedByUid: user.uid, publishedCertificationId: id }, { merge: true });
  await refreshCatalogMetadata();
  return res.status(200).json({ ok: true, id });
}

async function createReport(user, req, res) {
  const certificationId = clean(req.body?.certificationId, 200);
  const comment = clean(req.body?.comment, 1200);
  if (!certificationId || comment.length < 10) return res.status(400).json({ error: 'Please provide at least a short explanation for the report.' });
  await adminDb.collection('certificationReports').add({ certificationId, comment, status: 'Open', reportedByUid: user.uid, reportedAt: new Date().toISOString() });
  return res.status(201).json({ ok: true });
}

async function listReports(user, res) {
  requireCertificationAdmin(user);
  const snapshot = await adminDb.collection('certificationReports').orderBy('reportedAt', 'desc').limit(100).get();
  return res.status(200).json({ reports: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
}

async function updateReport(user, req, res) {
  requireCertificationAdmin(user);
  const id = clean(req.body?.id, 200);
  const status = clean(req.body?.status, 40);
  if (!id || !['Open', 'Resolved', 'Dismissed'].includes(status)) return res.status(400).json({ error: 'A valid report status is required.' });
  await adminDb.collection('certificationReports').doc(id).set({ status, reviewedAt: new Date().toISOString(), reviewedByUid: user.uid }, { merge: true });
  return res.status(200).json({ ok: true });
}

const projectRequestStatuses = ['New', 'Reviewing', 'Planned', 'Building', 'Shipped', 'Declined'];

async function createProjectRequest(user, req, res) {
  const tool = clean(req.body?.tool, 80);
  const problem = clean(req.body?.problem, 1600);
  const requestedCapability = clean(req.body?.requestedCapability, 1200);
  const audience = clean(req.body?.audience, 40);
  const valueSignal = clean(req.body?.valueSignal, 20);
  const integrationOrData = clean(req.body?.integrationOrData, 1200);
  const contactOk = Boolean(req.body?.contactOk);
  if (!tool || problem.length < 20 || requestedCapability.length < 15 || !['Just me', 'My team', 'My organization'].includes(audience) || !['Useful', 'Important', 'Critical'].includes(valueSignal)) {
    return res.status(400).json({ error: 'Please describe the problem, requested capability, audience, and expected value.' });
  }
  const submittedAt = new Date().toISOString();
  await adminDb.collection('playgroundRequests').add({
    tool, problem, requestedCapability, audience, valueSignal, integrationOrData,
    contactOk, contactEmail: contactOk ? clean(user.email, 320) : '',
    status: 'New', submittedByUid: user.uid, submittedAt,
  });
  return res.status(201).json({ ok: true });
}

async function listProjectRequests(user, res) {
  requireCertificationAdmin(user);
  const snapshot = await adminDb.collection('playgroundRequests').orderBy('submittedAt', 'desc').limit(100).get();
  return res.status(200).json({ requests: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
}

async function updateProjectRequest(user, req, res) {
  requireCertificationAdmin(user);
  const id = clean(req.body?.id, 200);
  const status = clean(req.body?.status, 30);
  const adminNotes = clean(req.body?.adminNotes, 1600);
  if (!id || !projectRequestStatuses.includes(status)) return res.status(400).json({ error: 'A valid request status is required.' });
  await adminDb.collection('playgroundRequests').doc(id).set({ status, adminNotes, reviewedAt: new Date().toISOString(), reviewedByUid: user.uid }, { merge: true });
  return res.status(200).json({ ok: true });
}

const toIso = value => value?.toDate ? value.toDate().toISOString() : typeof value === 'string' ? value : '';

async function listCommunityModeration(user, res) {
  requireCertificationAdmin(user);
  const snapshot = await adminDb.collection('posts').orderBy('createdAt', 'desc').limit(100).get();
  const entries = [];
  snapshot.docs.forEach(document => {
    const post = document.data();
    const moderation = post.moderation || {};
    entries.push({
      id: `post:${document.id}`, type: 'Post', postId: document.id, commentId: '',
      author: moderation.originalAuthor || post.author || 'unknown',
      title: moderation.originalTitle || post.title || '', body: moderation.originalBody || post.body || '',
      createdAt: toIso(post.createdAt), status: moderation.status === 'Hidden' ? 'Hidden' : post.deleted ? 'Deleted' : 'Visible',
      canRestore: moderation.status === 'Hidden',
    });
    (post.comments || []).forEach(comment => {
      const commentModeration = comment.moderation || {};
      entries.push({
        id: `comment:${document.id}:${comment.id}`, type: comment.parentId ? 'Reply' : 'Comment', postId: document.id, commentId: comment.id || '',
        author: commentModeration.originalAuthor || comment.author || 'unknown', title: post.title || '', body: commentModeration.originalBody || comment.body || '',
        createdAt: toIso(comment.createdAt), status: commentModeration.status === 'Hidden' ? 'Hidden' : comment.deleted ? 'Deleted' : 'Visible',
        canRestore: commentModeration.status === 'Hidden',
      });
    });
  });
  entries.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return res.status(200).json({ entries });
}

// ── Data Atlas summaries ("What this means for AI leaders") ──
// The monthly refresh saves a draft (scripts/data-atlas/ai-on-github/draft-summary.mjs);
// an admin edits and approves it here, which publishes it on the dataset page.
const ATLAS_SUMMARIES = ['ai-on-github'];

async function getAtlasSummary(user, req, res) {
  requireCertificationAdmin(user);
  const id = clean(req.query?.dataset, 80);
  if (!ATLAS_SUMMARIES.includes(id)) return res.status(400).json({ error: 'Unknown dataset.' });
  const [draft, published] = await Promise.all([
    adminDb.collection('atlasSummaryDrafts').doc(id).get(),
    adminDb.collection('atlasSummaries').doc(id).get(),
  ]);
  return res.status(200).json({ draft: draft.exists ? draft.data() : null, published: published.exists ? published.get('published') : null });
}

async function publishAtlasSummary(user, req, res) {
  requireCertificationAdmin(user);
  const id = clean(req.body?.dataset, 80);
  if (!ATLAS_SUMMARIES.includes(id)) return res.status(400).json({ error: 'Unknown dataset.' });
  const period = clean(req.body?.period, 40);
  const items = Array.isArray(req.body?.items) ? req.body.items.map(item => ({ finding: clean(item?.finding, 400), action: clean(item?.action, 600) })) : [];
  if (!period || items.length < 1 || items.length > 6 || items.some(item => !item.finding || !item.action)) {
    return res.status(400).json({ error: 'Each takeaway needs a finding and a "so what".' });
  }
  const approvedAt = new Date().toISOString();
  await adminDb.collection('atlasSummaries').doc(id).set({ published: { period, items, approvedAt, approvedByUid: user.uid } });
  await adminDb.collection('atlasSummaryDrafts').doc(id).set({ status: 'approved', approvedAt }, { merge: true });
  // Rebuild the site so the page's pre-rendered HTML (what crawlers read) includes it.
  if (process.env.VERCEL_DEPLOY_HOOK_URL) await fetch(process.env.VERCEL_DEPLOY_HOOK_URL, { method: 'POST' }).catch(() => {});
  return res.status(200).json({ ok: true, published: { period, items, approvedAt } });
}

async function updateCommunityModeration(user, req, res) {
  requireCertificationAdmin(user);
  const postId = clean(req.body?.postId, 200);
  const commentId = clean(req.body?.commentId, 200);
  const action = clean(req.body?.action, 20);
  if (!postId || !['hide', 'restore'].includes(action)) return res.status(400).json({ error: 'A post and moderation action are required.' });
  const reference = adminDb.collection('posts').doc(postId);
  const snapshot = await reference.get();
  if (!snapshot.exists) return res.status(404).json({ error: 'Post not found.' });
  const now = new Date().toISOString();
  const moderator = user.uid;
  if (!commentId) {
    const post = snapshot.data();
    const moderation = post.moderation || {};
    if (action === 'hide') await reference.set({
      deleted: true, deletedAt: now, title: '[removed by moderator]', body: '[removed by moderator]',
      moderation: { status: 'Hidden', originalTitle: moderation.originalTitle || post.title || '', originalBody: moderation.originalBody || post.body || '', originalAuthor: moderation.originalAuthor || post.author || '', moderatedAt: now, moderatedByUid: moderator },
    }, { merge: true });
    else if (moderation.status === 'Hidden') await reference.set({
      deleted: false, deletedAt: null, title: moderation.originalTitle || '', body: moderation.originalBody || '',
      moderation: { ...moderation, status: 'Restored', restoredAt: now, restoredByUid: moderator },
    }, { merge: true });
    else return res.status(400).json({ error: 'Only moderator-hidden posts can be restored.' });
  } else {
    const post = snapshot.data();
    const index = (post.comments || []).findIndex(comment => comment.id === commentId);
    if (index < 0) return res.status(404).json({ error: 'Reply not found.' });
    const comments = [...post.comments];
    const comment = comments[index];
    const moderation = comment.moderation || {};
    if (action === 'hide') comments[index] = { ...comment, deleted: true, author: '[moderated]', body: '[removed by moderator]', moderation: { status: 'Hidden', originalAuthor: moderation.originalAuthor || comment.author || '', originalBody: moderation.originalBody || comment.body || '', moderatedAt: now, moderatedByUid: moderator } };
    else if (moderation.status === 'Hidden') comments[index] = { ...comment, deleted: false, author: moderation.originalAuthor || '', body: moderation.originalBody || '', moderation: { ...moderation, status: 'Restored', restoredAt: now, restoredByUid: moderator } };
    else return res.status(400).json({ error: 'Only moderator-hidden replies can be restored.' });
    await reference.update({ comments });
  }
  return res.status(200).json({ ok: true });
}

async function buildPathway(user, req, res) {
  const targetRole = clean(req.body?.targetRole, 100);
  const domain = clean(req.body?.domain, 100);
  const experience = clean(req.body?.experience, 30);
  if (!targetRole || !domain || !['New', 'Some experience', 'Experienced'].includes(experience)) return res.status(400).json({ error: 'Choose a target role, domain, and experience level.' });
  const date = new Date().toISOString().slice(0, 10);
  // Rank before consuming a credit so a transient catalog-read failure never
  // charges the member for a pathway we could not produce.
  const snapshot = await adminDb.collection('certifications').where('status', '==', 'Active').get();
  const target = `${targetRole} ${domain}`.toLowerCase();
  const preferredLevels = experience === 'New' ? ['Beginner', 'Intermediate'] : experience === 'Some experience' ? ['Intermediate', 'Advanced'] : ['Advanced', 'Intermediate'];
  const recommendations = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })).map(entry => {
    const text = [entry.name, entry.category, entry.authority, ...(entry.skills || []), ...(entry.targetRoles || [])].join(' ').toLowerCase();
    const matches = target.split(/\s+/).filter(word => word.length > 2 && text.includes(word)).length;
    const score = matches * 10 + (preferredLevels.indexOf(entry.level) === 0 ? 5 : preferredLevels.includes(entry.level) ? 2 : 0);
    return { ...entry, score };
  }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 4);
  const usageRef = adminDb.collection('certificationPathUsage').doc(user.uid).collection('days').doc(date);
  const remaining = await adminDb.runTransaction(async transaction => {
    const usage = await transaction.get(usageRef);
    const used = usage.exists ? Number(usage.data().used || 0) : 0;
    if (used >= 2) {
      const error = new Error('You have used both free pathway requests for today. Please return tomorrow.');
      error.statusCode = 429;
      throw error;
    }
    transaction.set(usageRef, { used: used + 1, updatedAt: new Date().toISOString() }, { merge: true });
    return 1 - used;
  });
  const createdAt = new Date().toISOString();
  const rationale = `Ranked from the verified catalog for ${targetRole} in ${domain}, prioritizing ${experience.toLowerCase()} candidates.`;
  const history = { targetRole, domain, experience, recommendations, remaining, rationale, createdAt };
  await adminDb.collection('certificationPathways').doc(user.uid).collection('history').add(history);
  return res.status(200).json(history);
}

async function pathwayStatus(user, res) {
  const date = new Date().toISOString().slice(0, 10);
  const usage = await adminDb.collection('certificationPathUsage').doc(user.uid).collection('days').doc(date).get();
  const used = usage.exists ? Math.min(2, Number(usage.data().used || 0)) : 0;
  return res.status(200).json({ used, remaining: Math.max(0, 2 - used) });
}

async function pathwayHistory(user, res) {
  const snapshot = await adminDb.collection('certificationPathways').doc(user.uid).collection('history').orderBy('createdAt', 'desc').limit(30).get();
  return res.status(200).json({ pathways: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
}

const planStatuses = ['Exploring', 'Studying', 'Scheduled', 'Completed'];

async function listPlan(user, res) {
  const snapshot = await adminDb.collection('certificationPlans').doc(user.uid).collection('items').orderBy('updatedAt', 'desc').limit(100).get();
  return res.status(200).json({ items: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
}

async function savePlanItems(user, req, res) {
  const ids = Array.isArray(req.body?.certificationIds) ? [...new Set(req.body.certificationIds.filter(id => typeof id === 'string' && /^[a-z0-9-]{1,160}$/i.test(id)))].slice(0, 12) : [];
  if (!ids.length) return res.status(400).json({ error: 'Select at least one certification to save.' });
  const documents = await adminDb.getAll(...ids.map(id => adminDb.collection('certifications').doc(id)));
  const valid = documents.filter(document => document.exists && document.data().status === 'Active');
  if (!valid.length) return res.status(400).json({ error: 'The selected credentials are no longer available.' });
  const now = new Date().toISOString();
  const batch = adminDb.batch();
  valid.forEach(document => {
    const entry = document.data();
    batch.set(adminDb.collection('certificationPlans').doc(user.uid).collection('items').doc(document.id), {
      certificationId: document.id, name: entry.name, authority: entry.authority, officialUrl: entry.officialUrl,
      cost: entry.cost || 'See official issuer pricing', validity: entry.validity || 'See official issuer policy',
      level: entry.level, status: 'Exploring', targetDate: '', createdAt: now, updatedAt: now,
    }, { merge: true });
  });
  await batch.commit();
  return res.status(201).json({ saved: valid.map(document => document.id) });
}

async function updatePlanItem(user, req, res) {
  const id = clean(req.body?.certificationId, 160);
  const status = clean(req.body?.status, 30);
  const targetDate = clean(req.body?.targetDate, 10);
  if (!id || !planStatuses.includes(status) || (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate))) return res.status(400).json({ error: 'A valid plan status and target date are required.' });
  const reference = adminDb.collection('certificationPlans').doc(user.uid).collection('items').doc(id);
  if (!(await reference.get()).exists) return res.status(404).json({ error: 'Plan item not found.' });
  await reference.update({ status, targetDate, updatedAt: new Date().toISOString() });
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  const action = req.query.action || '';
  try {
    if (req.method === 'GET' && !action) return await listCatalog(req, res);
    res.setHeader('Cache-Control', 'no-store');
    const user = await requireUser(req);
    if (req.method === 'GET' && action === 'admin') return res.status(200).json({ isAdmin: isCertificationAdmin(user) });
    if (req.method === 'GET' && action === 'submissions') return await listSubmissions(user, res);
    if (req.method === 'GET' && action === 'reports') return await listReports(user, res);
    if (req.method === 'GET' && action === 'project-requests') return await listProjectRequests(user, res);
    if (req.method === 'GET' && action === 'community-moderation') return await listCommunityModeration(user, res);
    if (req.method === 'GET' && action === 'pathway-status') return await pathwayStatus(user, res);
    if (req.method === 'GET' && action === 'pathway-history') return await pathwayHistory(user, res);
    if (req.method === 'GET' && action === 'plan') return await listPlan(user, res);
    if (req.method === 'POST' && action === 'submission') return await createSubmission(user, req, res);
    if (req.method === 'POST' && action === 'publish-submission') return await publishSubmission(user, req, res);
    if (req.method === 'POST' && action === 'report') return await createReport(user, req, res);
    if (req.method === 'POST' && action === 'project-request') return await createProjectRequest(user, req, res);
    if (req.method === 'POST' && action === 'pathway') return await buildPathway(user, req, res);
    if (req.method === 'POST' && action === 'plan') return await savePlanItems(user, req, res);
    if (req.method === 'POST' && action === 'achievement') return await toggleAchievement(user, req, res);
    if (req.method === 'PATCH' && action === 'submission') return await updateSubmission(user, req, res);
    if (req.method === 'PATCH' && action === 'report') return await updateReport(user, req, res);
    if (req.method === 'PATCH' && action === 'project-request') return await updateProjectRequest(user, req, res);
    if (req.method === 'PATCH' && action === 'community-moderation') return await updateCommunityModeration(user, req, res);
    if (req.method === 'GET' && action === 'atlas-summary') return await getAtlasSummary(user, req, res);
    if (req.method === 'POST' && action === 'atlas-summary') return await publishAtlasSummary(user, req, res);
    if (req.method === 'PATCH' && action === 'plan') return await updatePlanItem(user, req, res);
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    console.error('Unable to process certification request:', error.message);
    return res.status(error.statusCode || 500).json({ error: error.message || 'Unable to process certification request.' });
  }
}
