import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowUp, ArrowDown, ArrowLeft, MessageSquare, Clock, TrendingUp, History, Pencil, Trash2, Layers } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useForum } from '../context/ForumContext';
import CommentThread from '../components/CommentThread';
import MarkdownRenderer from '../components/MarkdownRenderer';
import MarkdownEditor from '../components/MarkdownEditor';
import InlineConfirm from '../components/InlineConfirm';
import './PostDetail.css';
import CharCount from '../components/CharCount';
import { validateComment, sanitizeText, LIMITS } from '../utils/validate';
import usePageMeta from '../hooks/usePageMeta';
import useStructuredData from '../hooks/useStructuredData';
import { postStructuredData } from '../utils/structuredData';
import CategoryTag from '../components/CategoryTag';
import { pageData } from '../utils/pageData';
import MemberLink from '../components/MemberLink';
import { postPath } from '../utils/postUrl';
import { postMetaTitle, postMetaDescription } from '../utils/postDisplay';
import TagPicker from '../components/TagPicker';

const SORT_OPTS = [
  { key: 'newest', label: 'Newest', icon: Clock },
  { key: 'oldest', label: 'Oldest', icon: History },
  { key: 'top', label: 'Top Voted', icon: TrendingUp },
];

function sortComments(comments, sort) {
  const topLevel = comments.filter(c => !c.parentId);
  const rest = comments.filter(c => c.parentId);
  const sorted = [...topLevel].sort((a, b) => {
    if (sort === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
    if (sort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sort === 'top') return (b.votes || 0) - (a.votes || 0);
    return 0;
  });
  return [...sorted, ...rest];
}

export default function PostDetail() {
  const { key } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { posts, watchPost, user, votePost, votedPosts, addComment,
          editPost, deletePost } = useForum();
  // The post loaded for a given URL key: post is null when it doesn't exist.
  // A pre-rendered post page ships its post, so it shows before Firestore answers.
  const [watched, setWatched] = useState(() => (pageData.post && (pageData.post.slug === key || pageData.post.id === key)
    ? { key, post: pageData.post } : { key: null, post: null }));
  const [comment, setComment] = useState('');
  const [commentSort, setCommentSort] = useState('newest');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editTag, setEditTag] = useState('');
  const [commentError, setCommentError] = useState('');
  // Set when the post couldn't be loaded (not the same as "doesn't exist").
  const [loadFailedKey, setLoadFailedKey] = useState(null);

  // Use the shared posts list when another page already loaded it; otherwise load just this post.
  // Previews in the shared list (`partial`, from the home page) have shortened bodies, so they don't count.
  const listedPost = posts.find(p => (p.slug === key || p.id === key) && !p.partial);
  const isListed = Boolean(listedPost);
  useEffect(() => {
    if (isListed) return undefined;
    return watchPost(key, loaded => { setWatched({ key, post: loaded }); setLoadFailedKey(null); }, () => setLoadFailedKey(key));
  }, [key, isListed, watchPost]);
  // Ignore a post loaded for a previous URL, so moving between posts never
  // redirects back to the one we just left. undefined means still loading.
  const watchedPost = watched.key === key ? watched.post : undefined;
  const post = listedPost || watchedPost;

  // Send old /post/<id> links and outdated title slugs to the post's current URL.
  const canonicalPath = post ? postPath(post) : null;
  useEffect(() => {
    if (canonicalPath && location.pathname !== canonicalPath) navigate(canonicalPath, { replace: true });
  }, [canonicalPath, location.pathname, navigate]);

  // Comment links (from the profile page) end in #comment-<id>: once the post
  // has loaded, scroll to that comment and briefly highlight it.
  const hasPost = Boolean(post);
  useEffect(() => {
    if (!hasPost || !location.hash.startsWith('#comment-')) return undefined;
    const element = document.getElementById(location.hash.slice(1));
    if (!element) return undefined;
    element.scrollIntoView({ block: 'center' });
    element.classList.add('comment-highlight');
    const timer = setTimeout(() => element.classList.remove('comment-highlight'), 2500);
    return () => clearTimeout(timer);
  }, [hasPost, location.hash]);

  const postDescription = post ? postMetaDescription(post) : 'Read a community discussion on AI leadership, strategy, and technology.';
  usePageMeta(post ? postMetaTitle(post) : 'Discussion | CAIO Forum', postDescription, { canonicalPath: canonicalPath || location.pathname, noIndex: post === null, pending: post === undefined });
  useStructuredData(post && !post.deleted ? postStructuredData(post) : null);
  if (post === undefined) return <div className="not-found">{loadFailedKey === key ? <>We couldn't load this discussion. <button type="button" className="not-found-retry" onClick={() => window.location.reload()}>Try again</button></> : 'Loading discussion…'}</div>;
  if (!post) return <div className="not-found">Post not found. <Link to="/">Go home</Link></div>;

  const voted = votedPosts[post.id] || 0;
  const isAuthor = user?.uid && user.uid === post.authorUid;

  const handleComment = async (e) => {
    e.preventDefault();
    const err = validateComment(comment);
    if (err) { setCommentError(err); return; }
    try {
      await addComment(post.id, sanitizeText(comment), null);
      setComment('');
      setCommentError('');
    } catch (error) {
      setCommentError(error.code === 'email-not-verified' ? error.message : 'Failed to post comment. Please try again.');
    }
  };

  const handleEdit = () => {
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditTag(post.playground ? post.playgroundType : post.category);
    setEditing(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTitle.trim() || !editBody.trim()) return;
    await editPost(post.id, editTitle.trim(), editBody.trim(), editTag);
    setEditing(false);
  };

  const handleDelete = async () => {
    await deletePost(post.id);
    navigate('/');
  };

  const sortedComments = sortComments(post.comments || [], commentSort);
  const related = post.related || [];

  return (
    <div className={`detail-page ${related.length ? 'has-related' : ''}`}>
      <Link to="/" className="back-link"><ArrowLeft size={16} /> Back to feed</Link>

      <article className="detail-post">
        <div className="detail-vote">
          <button className={`vote-btn up ${voted === 1 ? 'active' : ''}`} aria-label={user ? 'Upvote' : 'Sign in to vote'} title={user ? 'Upvote' : 'Sign in to vote'} aria-pressed={voted === 1}
            onClick={() => votePost(post.id, voted === 1 ? 0 : 1)}>
            <ArrowUp size={18} />
          </button>
          <span className={`vote-count ${voted !== 0 ? 'voted' : ''}`}>{post.votes}</span>
          <button className={`vote-btn down ${voted === -1 ? 'active' : ''}`} aria-label={user ? 'Downvote' : 'Sign in to vote'} title={user ? 'Downvote' : 'Sign in to vote'} aria-pressed={voted === -1}
            onClick={() => votePost(post.id, voted === -1 ? 0 : -1)}>
            <ArrowDown size={18} />
          </button>
        </div>

        <div className="detail-content">
          <div className="post-meta">
            <CategoryTag post={post} />
            {post.playgroundTool && <span className="post-playground-tool">{post.playgroundTool === 'general' ? 'AI Playground' : post.playgroundTool === 'certifications' ? 'Certification Navigator' : post.playgroundTool === 'compass' ? 'CAIO Compass' : 'Health Analytics'}</span>}
            <span className="meta-text">
              <strong><MemberLink name={post.author} /></strong> · {post.createdAt
                ? formatDistanceToNow(post.createdAt.toDate ? post.createdAt.toDate() : new Date(post.createdAt))
                : 'just now'} ago
            </span>
            {post.editedAt && (
              <span className="edited-badge">edited</span>
            )}
          </div>

          {editing ? (
            <form className="edit-post-form" onSubmit={handleSaveEdit}>
              <TagPicker playground={post.playground} value={editTag} onChange={setEditTag} />
              <input
                className="edit-title-input"
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                placeholder="Post title"
                required
              />
              <MarkdownEditor
                value={editBody}
                onChange={setEditBody}
                rows={10}
              />
              <div className="edit-actions">
                <button type="button" className="btn-cancel-edit"
                  onClick={() => setEditing(false)}>Cancel</button>
                <button type="submit" className="btn-save-edit">Save Changes</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="detail-title">{post.title}</h1>
              <MarkdownRenderer content={post.body} />
              {isAuthor && !post.deleted && (
                <div className="post-author-actions">
                  <button className="author-action-btn edit" onClick={handleEdit}>
                    <Pencil size={13} /> Edit
                  </button>
                  {confirmDelete ? (
                    <InlineConfirm
                      message="Delete this post?"
                      onConfirm={handleDelete}
                      onCancel={() => setConfirmDelete(false)}
                    />
                  ) : (
                    <button className="author-action-btn delete"
                      onClick={() => setConfirmDelete(true)}>
                      <Trash2 size={13} /> Delete
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </article>

      {/* Stored on the post by `npm run update:related`, so this needs no extra reads.
          Sidebar on wide screens; a card between the post and comments otherwise. */}
      {related.length > 0 && (
        <aside className="related-section" aria-labelledby="related-heading">
          <h2 id="related-heading"><Layers size={15} /> Related Posts</h2>
          <ul className="related-list">
            {related.map(item => (
              <li key={item.id}>
                <Link to={postPath(item)}>
                  {item.category && <span className={`tag tag-${item.category}`}>{item.playgroundType || item.category}</span>}
                  <span className="related-title">{item.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      )}

      <section className="comments-section">
        <div className="comments-header">
          <h2><MessageSquare size={16} /> {post.comments.length} Comments</h2>
          <div className="comment-sort-bar">
            {SORT_OPTS.map(({ key, label, icon: Icon }) => (
              <button key={key}
                className={`comment-sort-btn ${commentSort === key ? 'active' : ''}`}
                onClick={() => setCommentSort(key)}>
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        </div>

        {user ? (
          <form className="comment-form" onSubmit={handleComment}>
            <MarkdownEditor
              value={comment}
              onChange={(val) => { setComment(val); setCommentError(''); }}
              placeholder={`Comment as u/${user.username}`}
              rows={4}
            />
            <div className="comment-form-footer">
              <div>
                {commentError && <span className="field-error">{commentError}</span>}
              </div>
              <div className="comment-form-right">
                <CharCount current={comment.length} max={LIMITS.COMMENT_MAX} />
                <button type="submit"
                  disabled={!comment.trim() || comment.length > LIMITS.COMMENT_MAX}>
                  Add Comment
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="login-prompt">Sign in to leave a comment</div>
        )}

        <CommentThread postId={post.id} comments={sortedComments} />
      </section>

    </div>
  );
}
