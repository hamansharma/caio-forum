// Writes a static HTML file for each indexable page after `npm run build`, so
// crawlers and link previews that don't run JavaScript still get the right
// title, description, canonical URL, social tags, structured data and content.
// The React app loads on top as usual and takes over the page.
//
// Runs automatically as `postbuild`. Posts need Firebase Admin credentials
// (FIREBASE_ADMIN_* from the environment or .env.local); without them only the
// static pages are written. Files are written as <path>.html and served at
// <path> by "cleanUrls" in vercel.json. Posts published after the build are
// rendered on request by api/post-page.js, with the same HTML (scripts/lib/pageHtml.js).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PAGE_META } from '../src/data/pageMeta.js';
import { FORUM_CATEGORIES, categoryPath } from '../src/data/forumCategories.js';
import { DATASETS, dataAtlasPath } from '../src/data/dataAtlas.js';
import { postPath } from '../src/utils/postUrl.js';
import { SORTS, excerpt } from '../src/utils/postDisplay.js';
import { esc, guideHtml, hasPageSlots, postPage, postPreview, renderPage } from './lib/pageHtml.js';
import { pageEntries, urlsetXml } from './lib/sitemaps.js';
import { SITE_OWNER } from '../src/data/siteOwner.js';
import { aboutStructuredData } from '../src/utils/structuredData.js';

const BUILD = new URL('../build/', import.meta.url).pathname;
const template = readFileSync(join(BUILD, 'index.html'), 'utf8');
if (!hasPageSlots(template)) throw new Error('build/index.html is missing the page-meta markers or the page-content slot');

const markdownHtml = markdown => renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, String(markdown || '')));

const postList = posts => (posts.length ? `<ul>${posts.map(post => `<li><a href="${esc(postPath(post))}">${esc(post.title)}</a> — ${esc(excerpt(post.body, 160))}</li>`).join('')}</ul>` : '');

// "/" is also the shell every app-only URL falls back to (e.g. /profile); its
// canonical URL and text are removed in the browser on any other URL (see the
// inline script in public/index.html). The rest become <path>.html files.
const written = [];
function write(path, meta, contentHtml, data = null) {
  const file = path === '/' ? join(BUILD, 'index.html') : join(BUILD, `${path.replace(/^\//, '')}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, renderPage(template, { ...meta, path, canonical: meta.canonical !== false }, contentHtml, path, data));
  written.push(path);
}

async function loadPosts() {
  try { if (existsSync('.env.local')) process.loadEnvFile('.env.local'); } catch { /* optional locally */ }
  const { FIREBASE_ADMIN_PROJECT_ID: projectId, FIREBASE_ADMIN_CLIENT_EMAIL: clientEmail, FIREBASE_ADMIN_PRIVATE_KEY: key } = process.env;
  if (!projectId || !clientEmail || !key) {
    console.warn('prerender: no Firebase Admin credentials, so post pages are skipped (static pages only).');
    return [];
  }
  try {
    const { cert, getApps, initializeApp } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const privateKey = key.trim().replace(/^['"]|['"]$/g, '').replace(/\\n/g, '\n');
    const app = getApps()[0] || initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    const snapshot = await getFirestore(app).collection('posts').get();
    return snapshot.docs.map(document => ({ id: document.id, ...document.data() })).filter(post => !post.deleted && post.title);
  } catch (error) {
    console.warn(`prerender: could not load posts (${error.message}); post pages are skipped.`);
    return [];
  }
}

const posts = await loadPosts();

// The published "What this means for AI leaders" summary for a Data Atlas page, if any.
async function loadAtlasSummary(id) {
  try {
    const { getApps } = await import('firebase-admin/app');
    if (!getApps().length) return null; // no credentials (see loadPosts)
    const { getFirestore } = await import('firebase-admin/firestore');
    const snapshot = await getFirestore(getApps()[0]).doc(`atlasSummaries/${id}`).get();
    return snapshot.exists ? snapshot.get('published') || null : null;
  } catch (error) {
    console.warn(`prerender: could not load the ${id} summary (${error.message}).`);
    return null;
  }
}
const forumPosts = posts.filter(post => !post.playground).sort(SORTS.new);

// Static pages from src/data/pageMeta.js; the home page also lists the latest posts.
for (const [key, meta] of Object.entries(PAGE_META)) {
  const list = meta.path === '/' ? postList(forumPosts.slice(0, 40)) : '';
  // The home page also ships previews of every forum post, so its list draws
  // immediately, and still shows if Firestore can't be reached (as for crawlers).
  const data = meta.path === '/' ? { posts: forumPosts.map(postPreview) } : null;
  // The About page also carries the owner's bio, highlights and what they offer.
  const about = key === 'about'
    ? `<h2>${esc(SITE_OWNER.name)}, ${esc(SITE_OWNER.jobTitle)}</h2>${SITE_OWNER.bio.map(p => `<p>${esc(p)}</p>`).join('')}<ul>${SITE_OWNER.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul><h2>Work with me</h2><ul>${SITE_OWNER.offers.map(o => `<li><strong>${esc(o.title)}</strong>: ${esc(o.text)}</li>`).join('')}</ul><p><a href="${esc(SITE_OWNER.linkedIn)}">LinkedIn</a></p>`
    : '';
  write(meta.path, key === 'about' ? { ...meta, jsonLd: aboutStructuredData(SITE_OWNER) } : meta, `<h1>${esc(meta.heading)}</h1><p>${esc(meta.intro)}</p>${about}${list}${guideHtml(key)}`, data);
}

for (const category of FORUM_CATEGORIES) {
  const inCategory = forumPosts.filter(post => post.category === category.id);
  // Category pages ship their post previews too, so their list shows even if Firestore can't be reached.
  write(categoryPath(category.id), { title: `${category.label} Discussions | CAIO Forum`, description: category.description },
    `<h1>${esc(category.heading)}</h1><p>${esc(category.description)}</p>${postList(inCategory)}`, { posts: inCategory.map(postPreview) });
}

for (const dataset of DATASETS) {
  const sources = dataset.sources.map(source => `<a href="${esc(source.url)}">${esc(source.name)}</a>`).join(', ');
  const summary = await loadAtlasSummary(dataset.id);
  const summaryHtml = summary ? `<h2>What this means for AI leaders (${esc(summary.period)})</h2><ul>${summary.items.map(item => `<li><strong>${esc(item.finding)}</strong> ${esc(item.action)}</li>`).join('')}</ul>` : '';
  const kind = dataset.kind === 'Interactive map' ? 'Map' : 'Charts';
  write(dataAtlasPath(dataset.id), { title: `${dataset.title} ${kind} | Data Atlas | CAIO Forum`, description: dataset.summary },
    `<h1>${esc(dataset.title)}</h1><p>${esc(dataset.summary)}</p>${summaryHtml}<p>Sources: ${sources}.</p>${guideHtml(dataset.id)}`,
    summary ? { atlasSummary: summary } : null);
}

for (const post of posts) {
  const { meta, contentHtml, data } = postPage(post, markdownHtml);
  write(meta.path, meta, contentHtml, data);
}

// The pages sitemap lists every page written above except posts, which have their
// own live sitemap (api/sitemap-posts.js), so it can never miss a page.
const pagesSitemap = pageEntries(posts);
writeFileSync(join(BUILD, 'sitemap-pages.xml'), urlsetXml(pagesSitemap));

console.log(`prerender: wrote ${written.length} pages (${posts.length} posts) and a sitemap of ${pagesSitemap.length} pages.`);
