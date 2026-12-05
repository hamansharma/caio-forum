// Tests for firestore.rules against the local Firestore emulator.
// Run with `npm run test:rules` (starts and stops the emulator; needs Java).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

let env;
const existingComment = { id: 'c1', postId: 'p1', parentId: null, author: 'bob', authorUid: 'bob', body: 'First!', votes: 1, createdAt: '2026-10-01T00:00:00.000Z' };
const newComment = (uid, id = 'c2') => ({ id, postId: 'p1', parentId: null, author: uid, authorUid: uid, body: 'Nice post', votes: 1, createdAt: '2026-10-02T00:00:00.000Z' });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-caio-forum',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/alice'), { email: 'alice@example.com', username: 'alice', votedComments: {} });
    await setDoc(doc(db, 'users/bob'), { email: 'bob@example.com', username: 'bob' });
    await setDoc(doc(db, 'posts/p1'), { title: 'Post', body: 'Body', category: 'strategy', author: 'alice', authorUid: 'alice', votes: 1, comments: [existingComment] });
    await setDoc(doc(db, 'posts/p2'), { title: 'Older post', body: 'Body', category: 'concepts', author: 'alice', authorUid: 'alice', votes: 1 });
    await setDoc(doc(db, 'posts/p3'), { title: 'New post', body: 'Body', category: 'ethics', author: 'alice', authorUid: 'alice', votes: 1, comments: [] });
    await setDoc(doc(db, 'chatUsage/alice'), { day: '2026-10-18', dayCount: 5 });
  });
});

// Members have verified emails unless a test says otherwise.
const as = (uid, token = { email_verified: true }) => (uid ? env.authenticatedContext(uid, token) : env.unauthenticatedContext()).firestore();
const unverified = uid => as(uid, { email_verified: false });
const anonymous = uid => as(uid, { firebase: { sign_in_provider: 'anonymous' } });

// ── Users ──
test('members can read their own profile', () => assertSucceeds(getDoc(doc(as('alice'), 'users/alice'))));
test('members cannot read other profiles', () => assertFails(getDoc(doc(as('alice'), 'users/bob'))));
test('visitors cannot read profiles', () => assertFails(getDoc(doc(as(null), 'users/alice'))));

// ── Comments ──
test('a member can append their own comment', () =>
  assertSucceeds(updateDoc(doc(as('carol'), 'posts/p1'), { comments: arrayUnion(newComment('carol')) })));
test('a first comment can be added to a new post (empty comments list)', () =>
  assertSucceeds(updateDoc(doc(as('carol'), 'posts/p3'), { comments: arrayUnion(newComment('carol')) })));
test('a first comment can be added to a post with no comments field', () =>
  assertSucceeds(updateDoc(doc(as('carol'), 'posts/p2'), { comments: arrayUnion(newComment('carol')) })));
test('a comment cannot be appended in someone else\'s name', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { comments: arrayUnion(newComment('bob')) })));
test('appending cannot also rewrite an existing comment', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { comments: [{ ...existingComment, body: 'defaced' }, newComment('carol')] })));
test('existing comments cannot be edited from the browser, even by their author', () =>
  assertFails(updateDoc(doc(as('bob'), 'posts/p1'), { comments: [{ ...existingComment, body: 'edited' }] })));
test('existing comments cannot be deleted from the browser', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { comments: [{ ...existingComment, body: '[deleted]', deleted: true }] })));
test('comments cannot be removed from the list', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { comments: [] })));

// ── Posts ──
test('anyone can read posts', () => assertSucceeds(getDoc(doc(as(null), 'posts/p1'))));
test('members can vote on posts (up to ±2 per update)', () =>
  assertSucceeds(updateDoc(doc(as('carol'), 'posts/p1'), { votes: 3, 'userVotes.carol': 1 })));
test('a single update cannot move votes by more than 2', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { votes: 10 })));
test('the author can edit their post', () =>
  assertSucceeds(updateDoc(doc(as('alice'), 'posts/p1'), { title: 'New title', editedAt: '2026-10-18T00:00:00.000Z' })));
test('others cannot edit the post', () =>
  assertFails(updateDoc(doc(as('carol'), 'posts/p1'), { title: 'Hijacked' })));
test('the author can soft-delete their post', () =>
  assertSucceeds(updateDoc(doc(as('alice'), 'posts/p1'), { deleted: true, deletedAt: '2026-10-18T00:00:00.000Z', title: '[deleted]', body: '[deleted]' })));

// ── Email verification ──
const newPost = uid => ({ title: 'Hello', body: 'Body', category: 'strategy', author: uid, authorUid: uid, votes: 1, comments: [] });
test('verified members can create posts', () => assertSucceeds(setDoc(doc(as('carol'), 'posts/new'), newPost('carol'))));
test('unverified members cannot create posts', () => assertFails(setDoc(doc(unverified('carol'), 'posts/new'), newPost('carol'))));
test('anonymous sessions cannot create posts', () => assertFails(setDoc(doc(anonymous('anon'), 'posts/new'), newPost('anon'))));
test('unverified members cannot comment', () =>
  assertFails(updateDoc(doc(unverified('carol'), 'posts/p1'), { comments: arrayUnion(newComment('carol')) })));
test('unverified members cannot vote', () =>
  assertFails(updateDoc(doc(unverified('carol'), 'posts/p1'), { votes: 2, 'userVotes.carol': 1 })));
test('unverified members can still create their profile and claim a username', async () => {
  await assertSucceeds(setDoc(doc(unverified('dave'), 'users/dave'), { email: 'dave@example.com', username: 'dave' }));
  await assertSucceeds(setDoc(doc(unverified('dave'), 'usernames/dave'), { uid: 'dave' }));
});
test('authors can still edit their posts before verifying', () =>
  assertSucceeds(updateDoc(doc(unverified('alice'), 'posts/p1'), { title: 'Fixed typo', editedAt: '2026-10-18T00:00:00.000Z' })));

// ── AI Time Capsule ──
test('anyone can read capsules and predictions', async () => {
  await assertSucceeds(getDoc(doc(as(null), 'timeCapsules/2026')));
  await assertSucceeds(getDoc(doc(as(null), 'timeCapsules/2026/predictions/0_0')));
});
test('members cannot write predictions directly (only through the API)', async () => {
  await assertFails(setDoc(doc(as('carol'), 'timeCapsules/2026/predictions/0_0'), { text: 'AI will do it all', authorUid: 'carol' }));
  await assertFails(setDoc(doc(as('carol'), 'timeCapsules/2026'), { size: 128, count: 0 }));
});
test('members can read only their own prediction counts, and never write them', async () => {
  await assertSucceeds(getDoc(doc(as('carol'), 'timeCapsuleMembers/carol')));
  await assertFails(getDoc(doc(as('carol'), 'timeCapsuleMembers/bob')));
  await assertFails(setDoc(doc(as('carol'), 'timeCapsuleMembers/carol'), { counts: { 2026: 0 } }));
});
test('prediction text is sealed: only its author can read it before the reveal', async () => {
  const future = 2040;
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), `timeCapsules/${future}/sealed/0_0`), { year: future, cell: '0_0', text: 'Secret call', authorUid: 'alice' }));
  await assertSucceeds(getDoc(doc(as('alice'), `timeCapsules/${future}/sealed/0_0`)));
  await assertFails(getDoc(doc(as('bob'), `timeCapsules/${future}/sealed/0_0`)));
  await assertFails(getDoc(doc(as(null), `timeCapsules/${future}/sealed/0_0`)));
  await assertFails(getDocs(collection(as('bob'), `timeCapsules/${future}/sealed`)), 'nobody can list sealed texts');
  await assertSucceeds(getDocs(query(collection(as('alice'), `timeCapsules/${future}/sealed`), where('authorUid', '==', 'alice'))), 'authors can list their own');
  await assertFails(setDoc(doc(as('alice'), `timeCapsules/${future}/sealed/1_1`), { text: 'x', authorUid: 'alice' }));
});
test('prediction text is public once its canvas is revealed', async () => {
  // A canvas whose year has ended (rules compare against the real clock).
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'timeCapsules/2020/sealed/0_0'), { year: 2020, cell: '0_0', text: 'Old call', authorUid: 'alice' }));
  await assertSucceeds(getDoc(doc(as(null), 'timeCapsules/2020/sealed/0_0')));
  await assertSucceeds(getDocs(collection(as(null), 'timeCapsules/2020/sealed')));
});
test('published Data Atlas summaries are public; drafts are server-only', async () => {
  await assertSucceeds(getDoc(doc(as(null), 'atlasSummaries/ai-on-github')));
  await assertFails(setDoc(doc(as('alice'), 'atlasSummaries/ai-on-github'), { published: {} }));
  await assertFails(getDoc(doc(as('alice'), 'atlasSummaryDrafts/ai-on-github')));
});
test('contact messages and their rate limits are server-only', async () => {
  await assertFails(getDoc(doc(as('alice'), 'contactMessages/m1')));
  await assertFails(setDoc(doc(as(null), 'contactMessages/m1'), { name: 'x', message: 'spam' }));
  await assertFails(getDoc(doc(as(null), 'contactRateLimits/abc_2026-11-29')));
});
test('reports and moderation records are server-only', async () => {
  await assertFails(getDoc(doc(as('carol'), 'timeCapsuleReports/2026_0_0_carol')));
  await assertFails(getDoc(doc(as('carol'), 'timeCapsuleModeration/2026_0_0')));
});

// ── Server-only collections ──
test('chat usage counts are server-only', async () => {
  await assertFails(getDoc(doc(as('alice'), 'chatUsage/alice')));
  await assertFails(setDoc(doc(as('alice'), 'chatUsage/alice'), { day: '2026-10-18', dayCount: 0 }));
});

// ── Scheduled posts ──
const inHours = hours => Timestamp.fromMillis(Date.now() + hours * 3600000);
const scheduled = (uid, publishAt = inHours(24)) => ({ ...newPost(uid), publishAt });
test('a verified member can schedule their own post for the coming year', () =>
  assertSucceeds(setDoc(doc(as('carol'), 'scheduledPosts/s1'), scheduled('carol'))));
test('scheduled posts must be valid, in the future, within a year and the caller\'s own', async () => {
  await assertFails(setDoc(doc(as('carol'), 'scheduledPosts/s1'), scheduled('carol', inHours(-1))));
  await assertFails(setDoc(doc(as('carol'), 'scheduledPosts/s1'), scheduled('carol', inHours(24 * 400))));
  await assertFails(setDoc(doc(as('carol'), 'scheduledPosts/s1'), { ...newPost('carol'), publishAt: '2027-01-01' }));
  await assertFails(setDoc(doc(as('carol'), 'scheduledPosts/s1'), scheduled('alice')));
  await assertFails(setDoc(doc(unverified('carol'), 'scheduledPosts/s1'), scheduled('carol')));
  await assertFails(setDoc(doc(as('carol'), 'scheduledPosts/s1'), { ...scheduled('carol'), title: '' }));
});
test('only the author can see, list or cancel a scheduled post, and nobody can edit it', async () => {
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'scheduledPosts/s1'), scheduled('carol')));
  await assertSucceeds(getDoc(doc(as('carol'), 'scheduledPosts/s1')));
  await assertSucceeds(getDocs(query(collection(as('carol'), 'scheduledPosts'), where('authorUid', '==', 'carol'))));
  await assertFails(getDoc(doc(as('alice'), 'scheduledPosts/s1')));
  await assertFails(getDoc(doc(as(null), 'scheduledPosts/s1')));
  await assertFails(getDocs(collection(as('alice'), 'scheduledPosts')));
  await assertFails(updateDoc(doc(as('carol'), 'scheduledPosts/s1'), { publishAt: inHours(1) }));
  await assertFails(deleteDoc(doc(as('alice'), 'scheduledPosts/s1')));
  await assertSucceeds(deleteDoc(doc(as('carol'), 'scheduledPosts/s1')));
});

// ── Editing a post's tag ──
test('an author can change their post\'s category or Playground type when editing', async () => {
  await assertSucceeds(updateDoc(doc(as('alice'), 'posts/p1'), { title: 'Post', body: 'Edited', category: 'ethics', editedAt: '2026-12-05T00:00:00.000Z' }));
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'posts/pg'), { title: 'Idea', body: 'Body', category: 'discussion', playground: true, playgroundType: 'question', author: 'alice', authorUid: 'alice', votes: 1, comments: [] }));
  await assertSucceeds(updateDoc(doc(as('alice'), 'posts/pg'), { playgroundType: 'learning', editedAt: '2026-12-05T00:00:00.000Z' }));
});
test('tags must be valid, and only the author can change them', async () => {
  await assertFails(updateDoc(doc(as('alice'), 'posts/p1'), { category: 'not-a-category', editedAt: '2026-12-05T00:00:00.000Z' }));
  await assertFails(updateDoc(doc(as('alice'), 'posts/p1'), { playgroundType: 'nonsense', editedAt: '2026-12-05T00:00:00.000Z' }));
  await assertFails(updateDoc(doc(as('bob'), 'posts/p1'), { category: 'ethics', editedAt: '2026-12-05T00:00:00.000Z' }));
  await assertFails(updateDoc(doc(as('alice'), 'posts/p1'), { category: 'ethics', votes: 50 }));
});
test('editing a scheduled post replaces it in one write, and fails once it is gone', async () => {
  const { writeBatch } = await import('firebase/firestore');
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'scheduledPosts/old'), scheduled('carol')));
  const db = as('carol');
  const swap = () => { const batch = writeBatch(db); batch.set(doc(collection(db, 'scheduledPosts')), { ...scheduled('carol'), category: 'ethics' }); batch.delete(doc(db, 'scheduledPosts/old')); return batch.commit(); };
  await assertSucceeds(swap());
  await assertFails(swap()); // the old one is gone (e.g. already published): nothing is written
});
