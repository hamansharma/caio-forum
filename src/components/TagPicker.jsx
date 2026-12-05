import React from 'react';
import { playgroundPostTypes } from '../data/playgroundCommunity';
import './TagPicker.css';

// A post's tag: its category on the forum, or its type for Playground posts.
// Used when creating a post and when editing one (scheduled or published).
export const POST_CATEGORIES = ['concepts', 'discussion', 'strategy', 'ethics', 'links'];

export default function TagPicker({ playground, value, onChange, label = 'Post tag' }) {
  return (
    <div className="cat-pills" role="group" aria-label={label}>
      {playground
        ? playgroundPostTypes.map(item => <button type="button" key={item.key} aria-pressed={value === item.key} className={`cat-pill ${value === item.key ? 'active' : ''}`} onClick={() => onChange(item.key)}>{item.shortLabel}</button>)
        : POST_CATEGORIES.map(cat => <button type="button" key={cat} aria-pressed={value === cat} className={`cat-pill tag-${cat} ${value === cat ? 'active' : ''}`} onClick={() => onChange(cat)}>{cat}</button>)}
    </div>
  );
}
