// schema.org data for post pages, so search engines can recognise forum
// discussions (https://developers.google.com/search/docs/appearance/structured-data/discussion-forum).
import { memberPath, postPath } from './postUrl';
import { SITE_ORIGIN as publicOrigin } from '../data/site';
import { forumCategory, categoryPath } from '../data/forumCategories';
import { markdownToPlainText } from './postDisplay';

const toIso = value => {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined;
};


// Authors link to their public member page, which Google expects ("url" in "author").
const person = name => {
  const path = memberPath(name);
  return { '@type': 'Person', name: String(name || 'anonymous'), ...(path ? { url: `${publicOrigin}${path}` } : {}) };
};

// Replies nest under their parent; a reply whose parent was deleted moves to the top level.
function commentTree(comments) {
  const visible = comments.filter(comment => !comment.deleted && comment.body);
  const ids = new Set(visible.map(comment => comment.id));
  const toSchema = comment => {
    const replies = visible.filter(reply => reply.parentId === comment.id).map(toSchema);
    return {
      '@type': 'Comment',
      text: markdownToPlainText(comment.body),
      author: person(comment.author),
      datePublished: toIso(comment.createdAt),
      ...(replies.length ? { comment: replies } : {}),
    };
  };
  return visible.filter(comment => !comment.parentId || !ids.has(comment.parentId)).map(toSchema);
}

function breadcrumb(post, url) {
  const category = !post.playground && forumCategory(post.category);
  const trail = [
    { name: 'CAIO Forum', url: `${publicOrigin}/` },
    post.playground
      ? { name: 'AI Playground Community', url: `${publicOrigin}/playground/community` }
      : category && { name: category.label, url: `${publicOrigin}${categoryPath(category.id)}` },
    { name: post.title, url },
  ].filter(Boolean);
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
  };
}

export function postStructuredData(post) {
  const url = `${publicOrigin}${postPath(post)}`;
  const comments = commentTree(post.comments || []);
  const commentCount = (post.comments || []).filter(comment => !comment.deleted && comment.body).length;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'DiscussionForumPosting',
        '@id': url,
        url,
        mainEntityOfPage: url,
        headline: post.title,
        text: markdownToPlainText(post.body),
        author: person(post.author),
        datePublished: toIso(post.createdAt),
        ...(post.editedAt ? { dateModified: toIso(post.editedAt) } : {}),
        interactionStatistic: [
          { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: Math.max(0, Number(post.votes) || 0) },
          { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: commentCount },
        ],
        ...(comments.length ? { comment: comments } : {}),
      },
      breadcrumb(post, url),
    ],
  };
}

// A member's public page (/u/<name>), as Google's ProfilePage.
export function memberStructuredData({ name, posts, comments, firstActive }) {
  const url = `${publicOrigin}${memberPath(name)}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    ...(firstActive ? { dateCreated: new Date(firstActive).toISOString() } : {}),
    mainEntity: {
      '@type': 'Person',
      name,
      url,
      agentInteractionStatistic: [
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/WriteAction', userInteractionCount: posts.length },
        { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: comments.length },
      ],
    },
  };
}

// The site owner as a schema.org Person (About page, and the site's founder).
export function ownerPerson(owner) {
  return { '@type': 'Person', '@id': `${publicOrigin}/about#owner`, name: owner.name, jobTitle: owner.jobTitle, url: `${publicOrigin}/about`, sameAs: [owner.linkedIn] };
}

export function aboutStructuredData(owner) {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    url: `${publicOrigin}/about`,
    name: `About ${owner.name}`,
    mainEntity: ownerPerson(owner),
    about: { '@id': `${publicOrigin}/#organization` },
  };
}
