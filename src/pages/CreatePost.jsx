import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForum } from '../context/ForumContext';
import MarkdownEditor from '../components/MarkdownEditor';
import CharCount from '../components/CharCount';
import { validatePostTitle, validatePostBody, sanitizeText, LIMITS } from '../utils/validate';
import { playgroundPostTypes, playgroundTools } from '../data/playgroundCommunity';
import usePageMeta from '../hooks/usePageMeta';
import './CreatePost.css';

const MIN_LEAD_MINUTES = 15;
const pad = n => String(n).padStart(2, '0');
// A Date as the local "YYYY-MM-DDTHH:MM" a datetime-local input uses.
const localInputValue = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const whenText = date => date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

function ScheduledPosts({ watchScheduledPosts, cancelScheduledPost }) {
  const [items, setItems] = useState([]);
  useEffect(() => watchScheduledPosts(setItems), [watchScheduledPosts]);
  if (!items.length) return null;
  const cancel = item => {
    if (window.confirm(`Cancel "${item.title}"? It won't be published, and this can't be undone.`)) cancelScheduledPost(item.id).catch(() => window.alert('Couldn’t cancel it. Please try again.'));
  };
  return (
    <section className="scheduled-posts" aria-labelledby="scheduled-posts-title">
      <h2 id="scheduled-posts-title">Your scheduled posts</h2>
      <ul>
        {items.map(item => (
          <li key={item.id}>
            <div><strong>{item.title}</strong><span>{whenText(item.publishAt.toDate())} · {item.playground ? 'Playground' : item.category}</span></div>
            <button type="button" onClick={() => cancel(item)}>Cancel</button>
          </li>
        ))}
      </ul>
      <p>Posts go live within about 15 minutes of their time. Only you can see them until then.</p>
    </section>
  );
}

const CATEGORIES = ['concepts', 'discussion', 'strategy', 'ethics', 'links'];

export default function CreatePost() {
  usePageMeta('Create a Discussion | CAIO Forum', 'Create a discussion for the CAIO Forum community.', { canonicalPath: '/create', noIndex: true });
  const { user, addPost, schedulePost, watchScheduledPosts, cancelScheduledPost } = useForum();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const isPlaygroundDiscussion = params.get('space') === 'playground';
  const playgroundTool = playgroundTools[params.get('tool')] && params.get('tool') !== 'all' ? params.get('tool') : 'general';
  const initialPlaygroundType = playgroundPostTypes.some(item => item.key === params.get('type')) ? params.get('type') : 'question';
  const [form, setForm] = useState({ title: '', body: '', category: 'discussion' });
  const [playgroundType, setPlaygroundType] = useState(initialPlaygroundType);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [publishAt, setPublishAt] = useState('');
  const [scheduledNote, setScheduledNote] = useState('');

  if (!user) return (
    <div className="create-gate">
      <h2>Sign in to create a post</h2>
      <p>You need to be signed in to start a discussion.</p>
      <button onClick={() => navigate(isPlaygroundDiscussion ? '/playground/community' : '/')}>Back to Forum</button>
    </div>
  );

  const set = (field, value) => {
    setForm(f => ({ ...f, [field]: value }));
    if (errors[field]) setErrors(e => ({ ...e, [field]: null }));
  };

  const validate = () => {
    const errs = {};
    const titleErr = validatePostTitle(form.title);
    const bodyErr = validatePostBody(form.body);
    if (titleErr) errs.title = titleErr;
    if (bodyErr) errs.body = bodyErr;
    if (scheduling) {
      const when = new Date(publishAt);
      if (!publishAt || Number.isNaN(when.getTime())) errs.publishAt = 'Choose a date and time.';
      else if (when < new Date(Date.now() + MIN_LEAD_MINUTES * 60000)) errs.publishAt = `Choose a time at least ${MIN_LEAD_MINUTES} minutes from now.`;
      else if (when > new Date(Date.now() + 365 * 86400000)) errs.publishAt = 'Choose a time within the next year.';
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setSubmitting(true);
    setScheduledNote('');
    const post = {
      ...form,
      playground: isPlaygroundDiscussion,
      playgroundTool: isPlaygroundDiscussion ? playgroundTool : null,
      playgroundType: isPlaygroundDiscussion ? playgroundType : null,
      title: sanitizeText(form.title),
      body: sanitizeText(form.body),
    };
    try {
      if (scheduling) {
        const when = new Date(publishAt);
        await schedulePost(post, when);
        setForm(f => ({ ...f, title: '', body: '' }));
        setPublishAt('');
        setScheduling(false);
        setScheduledNote(`Scheduled for ${whenText(when)}.`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      navigate(await addPost(post));
    } catch (err) {
      setErrors({ submit: err.code === 'email-not-verified' ? err.message : scheduling ? 'Failed to schedule the post. Please try again.' : 'Failed to create post. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const isOver = form.title.length > LIMITS.POST_TITLE_MAX ||
    form.body.length > LIMITS.POST_BODY_MAX;

  return (
    <div className="create-page">
      <h1>{isPlaygroundDiscussion ? 'Start a Playground Discussion' : 'Create a Discussion'}</h1>
      {scheduledNote && <div className="schedule-success" role="status">{scheduledNote} You’ll find it under “Your scheduled posts” below.</div>}
      <form className="create-form" onSubmit={handleSubmit}>

        <div className="form-group">
          <label>{isPlaygroundDiscussion ? 'What are you contributing?' : 'Category'}</label>
          <div className="cat-pills">
            {isPlaygroundDiscussion ? playgroundPostTypes.map(item => <button type="button" key={item.key} className={`cat-pill ${playgroundType === item.key ? 'active' : ''}`} onClick={() => setPlaygroundType(item.key)}>{item.shortLabel}</button>) : CATEGORIES.map(cat => <button type="button" key={cat} className={`cat-pill tag-${cat} ${form.category === cat ? 'active' : ''}`} onClick={() => set('category', cat)}>{cat}</button>)}
          </div>
          {isPlaygroundDiscussion && <p className="create-playground-context">Posting to <strong>{playgroundTools[playgroundTool].label}</strong> · {playgroundPostTypes.find(item => item.key === playgroundType).prompt}</p>}
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <label>Title</label>
            <CharCount current={form.title.length} max={LIMITS.POST_TITLE_MAX} />
          </div>
          <input
            placeholder="What's your discussion about?"
            value={form.title}
            onChange={e => set('title', e.target.value)}
            maxLength={LIMITS.POST_TITLE_MAX + 50}
            className={errors.title ? 'input-error' : ''}
          />
          {errors.title && <span className="field-error">{errors.title}</span>}
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <label>Body</label>
            <CharCount current={form.body.length} max={LIMITS.POST_BODY_MAX} />
          </div>
          <MarkdownEditor
            value={form.body}
            onChange={val => set('body', val)}
            placeholder="Share your thoughts, insights, or questions..."
            rows={8}
          />
          {errors.body && <span className="field-error">{errors.body}</span>}
        </div>

        <div className="form-group">
          <label>When</label>
          <div className="cat-pills">
            <button type="button" className={`cat-pill when-pill ${!scheduling ? 'active' : ''}`} onClick={() => setScheduling(false)}>Post now</button>
            <button type="button" className={`cat-pill when-pill ${scheduling ? 'active' : ''}`} onClick={() => setScheduling(true)}>Schedule for later</button>
          </div>
          {scheduling && (
            <div className="schedule-picker">
              <input
                type="datetime-local"
                aria-label="Publish date and time"
                value={publishAt}
                min={localInputValue(new Date(Date.now() + MIN_LEAD_MINUTES * 60000))}
                onChange={e => { setPublishAt(e.target.value); if (errors.publishAt) setErrors(x => ({ ...x, publishAt: null })); }}
                className={errors.publishAt ? 'input-error' : ''}
              />
              <span>Your time ({Intl.DateTimeFormat().resolvedOptions().timeZone}). It goes live within about 15 minutes of this time.</span>
              {errors.publishAt && <span className="field-error">{errors.publishAt}</span>}
            </div>
          )}
        </div>

        {errors.submit && <div className="submit-error">{errors.submit}</div>}

        <div className="form-actions">
          <button type="button" className="btn-cancel"
            onClick={() => navigate(isPlaygroundDiscussion ? '/playground/community' : '/')}>Cancel</button>
          <button type="submit" className="btn-post"
            disabled={submitting || isOver}>
            {scheduling ? (submitting ? 'Scheduling…' : 'Schedule Post') : (submitting ? 'Posting…' : 'Post Discussion')}
          </button>
        </div>
      </form>
      <ScheduledPosts watchScheduledPosts={watchScheduledPosts} cancelScheduledPost={cancelScheduledPost} />
    </div>
  );
}
