// Publishes scheduled posts whose time has come: moves each due document from
// scheduledPosts (private to its author) into posts, under the same ID, with a
// fresh slug and createdAt set to now so it appears at the top of the feed, then
// tells IndexNow about it. Run every 15 minutes by
// .github/workflows/publish-scheduled-posts.yml.
//
//   node --import ./scripts/lib/register-extensionless.mjs scripts/publish-scheduled-posts.mjs
//
// Needs FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL and
// FIREBASE_ADMIN_PRIVATE_KEY (or FIRESTORE_EMULATOR_HOST for local testing).
import { fileURLToPath } from 'node:url';
import { submitToIndexNow } from '../api/_lib/indexNow.js';
import { SITE_ORIGIN } from '../src/data/site.js';
import { looksLikePostId, postPath, slugify } from '../src/utils/postUrl.js';

// The fields a scheduled post carries over; everything else is set here, so a
// scheduled document can't arrive with, say, extra votes.
const POST_FIELDS = ['title', 'body', 'category', 'playground', 'playgroundTool', 'playgroundType', 'author', 'authorUid', 'authorFullName'];

async function uniqueSlug(db, title) {
  const base = slugify(title) || 'discussion';
  for (let n = 1; n <= 20; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (looksLikePostId(candidate)) continue;
    const taken = await db.collection('posts').where('slug', '==', candidate).limit(1).get();
    if (taken.empty) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// Publishes everything due at `now`; returns the paths of the posts published.
export async function publishDue(db, { FieldValue, Timestamp }, now = new Date()) {
  const due = await db.collection('scheduledPosts').where('publishAt', '<=', Timestamp.fromDate(now)).get();
  const published = [];
  for (const scheduled of due.docs) {
    const slug = await uniqueSlug(db, scheduled.get('title'));
    const postRef = db.collection('posts').doc(scheduled.id);
    const moved = await db.runTransaction(async transaction => {
      const fresh = await transaction.get(scheduled.ref);
      if (!fresh.exists) return false; // cancelled meanwhile
      const data = fresh.data();
      const post = Object.fromEntries(POST_FIELDS.filter(field => data[field] !== undefined).map(field => [field, data[field]]));
      transaction.create(postRef, { ...post, slug, createdAt: FieldValue.serverTimestamp(), votes: 1, comments: [] });
      transaction.delete(scheduled.ref);
      return true;
    });
    if (moved) published.push(postPath({ slug }));
  }
  return published;
}

async function main() {
  const { cert, initializeApp } = await import('firebase-admin/app');
  const { FieldValue, Timestamp, getFirestore } = await import('firebase-admin/firestore');
  const { FIREBASE_ADMIN_PROJECT_ID: projectId, FIREBASE_ADMIN_CLIENT_EMAIL: clientEmail, FIREBASE_ADMIN_PRIVATE_KEY: key, FIRESTORE_EMULATOR_HOST: emulator } = process.env;
  let app;
  if (emulator) app = initializeApp({ projectId: projectId || 'demo-caio-forum' });
  else {
    if (!projectId || !clientEmail || !key) throw new Error('FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY are required.');
    const privateKey = key.trim().replace(/^['"]|['"]$/g, '').replace(/\\n/g, '\n');
    app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  const published = await publishDue(getFirestore(app), { FieldValue, Timestamp });
  if (!published.length) { console.log('No scheduled posts due.'); return; }
  console.log(`Published ${published.length}:\n${published.map(path => `  ${path}`).join('\n')}`);
  if (!emulator) {
    const result = await submitToIndexNow(published.map(path => `${SITE_ORIGIN}${path}`));
    console.log(`IndexNow: ${result.ok ? 'submitted' : `not submitted (${result.status})`}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exit(1); });
