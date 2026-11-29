import { createHash } from 'node:crypto';
import { adminDb, requireUser } from './_lib/firebaseAdmin';
import { requireCertificationAdmin } from './_lib/certificationAdmin';
import { notifyOwner } from './_lib/contactEmail';
import { CONTACT_TOPICS } from '../src/data/siteOwner';

// The About page's contact form (POST, open to signed-out visitors) and the
// admin's inbox in the review center (GET to list, PATCH to change a status).
// Messages are stored server-only (contactMessages) and never shown publicly,
// then emailed to the owner (see _lib/contactEmail.js).
//
// Spam protection: a hidden "website" field that people never fill in, a
// minimum time to fill the form, and at most MAX_PER_DAY messages per IP
// (stored as a salted hash, never the address itself).

const MAX_PER_DAY = 5;
const MIN_FILL_MS = 3000;
const STATUSES = ['New', 'Replied', 'Archived'];
const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
const ipKey = req => createHash('sha256').update(`${process.env.CRON_SECRET || 'caio-forum'}:${clientIp(req)}`).digest('hex').slice(0, 32);

async function submit(req) {
  const body = req.body || {};
  // Bots fill in every field, including the hidden one, and submit instantly.
  if (clean(body.website, 200) || Date.now() - Number(body.startedAt || 0) < MIN_FILL_MS) return; // pretend it worked
  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const topic = CONTACT_TOPICS.some(item => item.id === body.topic) ? body.topic : 'other';
  const organization = clean(body.organization, 160);
  const message = clean(body.message, 4000);
  if (!name) throw httpError(400, 'Please enter your name.');
  if (!isEmail(email)) throw httpError(400, 'Please enter a valid email address.');
  if (message.length < 20) throw httpError(400, 'Please write a little more about what you’re looking for (at least 20 characters).');

  const today = new Date().toISOString().slice(0, 10);
  const limitRef = adminDb.collection('contactRateLimits').doc(`${ipKey(req)}_${today}`);
  await adminDb.runTransaction(async transaction => {
    const used = (await transaction.get(limitRef)).get('count') || 0;
    if (used >= MAX_PER_DAY) throw httpError(429, 'You’ve sent several messages today. Please try again tomorrow.');
    transaction.set(limitRef, { count: used + 1, day: today });
    transaction.set(adminDb.collection('contactMessages').doc(), {
      name, email, organization, topic, message, status: 'New', receivedAt: new Date().toISOString(),
    });
  });
  // Saved first; a failed email only gets logged, and the message stays in the review center.
  const topicLabel = CONTACT_TOPICS.find(item => item.id === topic).label;
  await notifyOwner({ name, email, organization, message }, topicLabel)
    .catch(error => console.error('Contact email failed:', error.message));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (req.method === 'POST') {
      await submit(req);
      return res.status(200).json({ ok: true });
    }
    const user = await requireUser(req);
    requireCertificationAdmin(user);
    if (req.method === 'GET') {
      const snapshot = await adminDb.collection('contactMessages').orderBy('receivedAt', 'desc').limit(200).get();
      return res.status(200).json({ messages: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
    }
    if (req.method === 'PATCH') {
      const id = clean(req.body?.id, 200);
      const status = clean(req.body?.status, 20);
      if (!id || id.includes('/') || !STATUSES.includes(status)) throw httpError(400, 'A message and a valid status are required.');
      await adminDb.collection('contactMessages').doc(id).update({ status, updatedAt: new Date().toISOString() });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Contact failed:', error);
    return res.status(500).json({ error: 'Your message couldn’t be sent. Please try again.' });
  }
}
