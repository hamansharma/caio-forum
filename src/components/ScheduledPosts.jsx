import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForum } from '../context/ForumContext';
import MarkdownRenderer from './MarkdownRenderer';
import './ScheduledPosts.css';

// The signed-in member's scheduled posts (only they can see them), shown on the
// Create page and on their private profile. Each opens a preview, can be edited
// (on the Create page, see editScheduledPath) or cancelled; scripts/publish-scheduled-posts.mjs publishes them when due.

export const whenText = date => date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

// Editing reopens the Create page with the post filled in (and, for a Playground
// post, its Playground context).
export const editScheduledPath = item => `/create?${new URLSearchParams({ edit: item.id, ...(item.playground ? { space: 'playground', tool: item.playgroundTool || 'general', type: item.playgroundType || 'question' } : {}) })}`;

export function useScheduledPosts() {
  const { watchScheduledPosts } = useForum();
  const [items, setItems] = useState(null);
  useEffect(() => watchScheduledPosts(setItems), [watchScheduledPosts]);
  return items;
}

export function ScheduledPostList({ items, heading = 'Your scheduled posts', headingLevel = 'h2', className = '' }) {
  const { cancelScheduledPost } = useForum();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState(null);
  if (!items?.length) return null;
  const Heading = headingLevel;
  const cancel = item => {
    if (window.confirm(`Cancel "${item.title}"? It won't be published, and this can't be undone.`)) cancelScheduledPost(item.id).catch(() => window.alert('Couldn’t cancel it. Please try again.'));
  };
  return (
    <section className={`scheduled-posts ${className}`.trim()} aria-label={heading}>
      <Heading>{heading}</Heading>
      <ul>
        {items.map(item => (
          <li key={item.id} className={openId === item.id ? 'open' : ''}>
            <div className="scheduled-post-row">
              <button type="button" className="scheduled-post-toggle" aria-expanded={openId === item.id} onClick={() => setOpenId(openId === item.id ? null : item.id)}>
                <strong>{item.title}</strong>
                <span>{whenText(item.publishAt.toDate())} · {item.playground ? 'Playground' : item.category} · {openId === item.id ? 'Hide preview' : 'Preview'}</span>
              </button>
              <button type="button" className="scheduled-post-edit" onClick={() => navigate(editScheduledPath(item))}>Edit</button>
              <button type="button" className="scheduled-post-cancel" onClick={() => cancel(item)}>Cancel</button>
            </div>
            {openId === item.id && <div className="scheduled-post-preview"><MarkdownRenderer content={item.body} /></div>}
          </li>
        ))}
      </ul>
      <p>Posts go live within about 15 minutes of their time. Only you can see them until then.</p>
    </section>
  );
}

export default function ScheduledPosts(props) {
  return <ScheduledPostList items={useScheduledPosts()} {...props} />;
}
