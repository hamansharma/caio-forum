import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForum } from '../context/ForumContext';
import MarkdownEditor from '../components/MarkdownEditor';
import { ScheduledPostList, useScheduledPosts, whenText } from '../components/ScheduledPosts';
import TagPicker from '../components/TagPicker';
import CharCount from '../components/CharCount';
import { validatePostTitle, validatePostBody, sanitizeText, LIMITS } from '../utils/validate';
import { playgroundPostTypes, playgroundTools } from '../data/playgroundCommunity';
import usePageMeta from '../hooks/usePageMeta';
import './CreatePost.css';

const MIN_LEAD_MINUTES = 15;
const pad = n => String(n).padStart(2, '0');
// A Date as the local "YYYY-MM-DDTHH:MM" a datetime-local input uses.
const localInputValue = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

export default function CreatePost() {
  usePageMeta('Create a Discussion | CAIO Forum', 'Create a discussion for the CAIO Forum community.', { canonicalPath: '/create', noIndex: true });
  const { user, addPost, schedulePost, cancelScheduledPost } = useForum();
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
  // ?edit=<id>: editing a scheduled post. Saving replaces it; the original stays
  // scheduled until then.
  const editId = params.get('edit');
  const scheduledItems = useScheduledPosts();
  const editingItem = editId ? scheduledItems?.find(item => item.id === editId) : null;
  const filledFor = useRef(null);
  useEffect(() => {
    if (!editingItem || filledFor.current === editingItem.id) return;
    filledFor.current = editingItem.id;
    setForm({ title: editingItem.title, body: editingItem.body, category: editingItem.category || 'discussion' });
    if (editingItem.playgroundType) setPlaygroundType(editingItem.playgroundType);
    setScheduling(true);
    setPublishAt(localInputValue(editingItem.publishAt.toDate()));
    setErrors({});
  }, [editingItem]);
  // An old or stale edit link (the post was published or cancelled): treat as new.
  const editGone = Boolean(editId) && scheduledItems !== null && !editingItem && filledFor.current === null;
  const replacingId = editingItem ? editingItem.id : null;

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
        await schedulePost(post, when, replacingId);
        setForm(f => ({ ...f, title: '', body: '' }));
        setPublishAt('');
        setScheduling(false);
        setScheduledNote(`${replacingId ? 'Changes saved. ' : ''}Scheduled for ${whenText(when)}.`);
        filledFor.current = null;
        if (editId) navigate('/create', { replace: true });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      // Publishing a scheduled post now: take it off the schedule first, so it
      // can't also be published later (this fails if it already went out).
      if (replacingId) await cancelScheduledPost(replacingId);
      navigate(await addPost(post));
    } catch (err) {
      setErrors({ submit: err.code === 'email-not-verified' ? err.message
        : replacingId ? 'Couldn’t save your changes. The post may already have been published or cancelled; check your profile.'
        : scheduling ? 'Failed to schedule the post. Please try again.' : 'Failed to create post. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const isOver = form.title.length > LIMITS.POST_TITLE_MAX ||
    form.body.length > LIMITS.POST_BODY_MAX;

  return (
    <div className="create-page">
      <h1>{editId ? 'Edit Scheduled Post' : isPlaygroundDiscussion ? 'Start a Playground Discussion' : 'Create a Discussion'}</h1>
      {editGone && <div className="submit-error" role="alert">This scheduled post isn’t on your schedule anymore: it was published or cancelled. Anything you save here is a new post.</div>}
      {scheduledNote && <div className="schedule-success" role="status">{scheduledNote} You’ll find it under “Your scheduled posts” below.</div>}
      <form className="create-form" onSubmit={handleSubmit}>

        <div className="form-group">
          <label>{isPlaygroundDiscussion ? 'What are you contributing?' : 'Category'}</label>
          <TagPicker playground={isPlaygroundDiscussion} value={isPlaygroundDiscussion ? playgroundType : form.category} onChange={value => (isPlaygroundDiscussion ? setPlaygroundType(value) : set('category', value))} />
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
            onClick={() => {
              if (!editId) { navigate(isPlaygroundDiscussion ? '/playground/community' : '/'); return; }
              // Leave the scheduled post as it was and clear the form.
              filledFor.current = null;
              setForm({ title: '', body: '', category: 'discussion' });
              setScheduling(false); setPublishAt(''); setErrors({});
              navigate('/create', { replace: true });
            }}>Cancel</button>
          <button type="submit" className="btn-post"
            disabled={submitting || isOver}>
            {scheduling
              ? (submitting ? 'Saving…' : editId ? 'Save Changes' : 'Schedule Post')
              : (submitting ? 'Posting…' : editId ? 'Post Now' : 'Post Discussion')}
          </button>
        </div>
      </form>
      <ScheduledPostList items={scheduledItems} />
    </div>
  );
}
