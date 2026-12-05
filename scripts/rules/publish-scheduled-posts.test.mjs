// Tests scripts/publish-scheduled-posts.mjs against the Firestore emulator.
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { test } from 'node:test';
import { publishDue } from '../publish-scheduled-posts.mjs';
// Runs against the Firestore emulator (npm run test:rules), as an admin like the GitHub Action.
const db = getFirestore(initializeApp({ projectId: 'demo-caio-forum' }));
const base = { title: 'Board roles for AI leaders', body: 'Body', category: 'strategy', playground: false, playgroundTool: null, playgroundType: null, author: 'carol', authorUid: 'carol', authorFullName: 'Carol' };

test('publishes due scheduled posts once, with a fresh slug, votes and publish time', async () => {
  await db.doc('posts/existing').set({ ...base, slug: 'board-roles-for-ai-leaders', votes: 3 });
  await db.doc('scheduledPosts/dueOne').set({ ...base, votes: 999, publishAt: Timestamp.fromMillis(Date.now() - 60000) });
  await db.doc('scheduledPosts/later').set({ ...base, title: 'Later', publishAt: Timestamp.fromMillis(Date.now() + 3600000) });
  const published = await publishDue(db, { FieldValue, Timestamp });
  assert.deepEqual(published, ['/post/board-roles-for-ai-leaders-2']);
  const post = (await db.doc('posts/dueOne').get()).data();
  assert.equal(post.slug, 'board-roles-for-ai-leaders-2');
  assert.equal(post.votes, 1, 'votes reset');
  assert.deepEqual(post.comments, []);
  assert.ok(post.createdAt.toMillis() > Date.now() - 60000, 'createdAt is publish time');
  assert.equal(post.publishAt, undefined);
  assert.equal((await db.doc('scheduledPosts/dueOne').get()).exists, false, 'removed from schedule');
  assert.equal((await db.doc('scheduledPosts/later').get()).exists, true, 'future post untouched');
  assert.deepEqual(await publishDue(db, { FieldValue, Timestamp }), [], 'second run publishes nothing');
});
