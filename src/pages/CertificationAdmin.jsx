import React, { useEffect, useState } from 'react';
import { BarChart3, Check, ExternalLink, Hourglass, Inbox, Lightbulb, MessageSquare, ShieldCheck, X } from 'lucide-react';
import { CONTACT_TOPICS } from '../data/siteOwner';
import { auth } from '../firebase';
import { useForum } from '../context/ForumContext';
import { certificationCategories } from '../data/certificationCategories';
import { playgroundTools } from '../data/playgroundCommunity';
import './CertificationAdmin.css';
import usePageMeta from '../hooks/usePageMeta';

async function api(path, options = {}) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in is required.');
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Request failed.');
  return body;
}

export default function CertificationAdmin() {
  usePageMeta('Admin Workspace | CAIO Forum', 'Private CAIO Leadership administration workspace.', { canonicalPath: '/workspace/review-center', noIndex: true });
  const { user, authLoading } = useForum();
  const [allowed, setAllowed] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [reports, setReports] = useState([]);
  const [requests, setRequests] = useState([]);
  const [moderationEntries, setModerationEntries] = useState([]);
  const [capsuleEntries, setCapsuleEntries] = useState([]);
  const [tab, setTab] = useState('catalog');
  const [message, setMessage] = useState('');
  const [publishing, setPublishing] = useState(null);

  const load = async () => {
    try {
      const access = await api('/api/certifications?action=admin');
      setAllowed(access.isAdmin);
      if (access.isAdmin) {
        const [result, reportResult, requestResult, moderationResult, capsuleResult] = await Promise.all([
          api('/api/certifications?action=submissions'),
          api('/api/certifications?action=reports'),
          api('/api/certifications?action=project-requests'),
          api('/api/certifications?action=community-moderation'),
          api('/api/time-capsule?action=admin'),
        ]);
        setSubmissions(result.submissions || []);
        setReports(reportResult.reports || []);
        setRequests(requestResult.requests || []);
        setModerationEntries(moderationResult.entries || []);
        setCapsuleEntries(capsuleResult.entries || []);
      }
    } catch (error) { setMessage(error.message); setAllowed(false); }
  };

  useEffect(() => { if (user) load(); }, [user]);
  const setStatus = async (id, status) => { try { await api('/api/certifications?action=submission', { method: 'PATCH', body: JSON.stringify({ id, status }) }); setSubmissions(current => current.map(item => item.id === id ? { ...item, status } : item)); } catch (error) { setMessage(error.message); } };
  const setReportStatus = async (id, status) => { try { await api('/api/certifications?action=report', { method: 'PATCH', body: JSON.stringify({ id, status }) }); setReports(current => current.map(item => item.id === id ? { ...item, status } : item)); } catch (error) { setMessage(error.message); } };
  const setRequestStatus = async (item, status) => { try { await api('/api/certifications?action=project-request', { method: 'PATCH', body: JSON.stringify({ id: item.id, status, adminNotes: item.adminNotes || '' }) }); setRequests(current => current.map(entry => entry.id === item.id ? { ...entry, status } : entry)); } catch (error) { setMessage(error.message); } };
  const moderateCapsule = async (item, action) => { try { await api('/api/time-capsule?action=moderate', { method: 'POST', body: JSON.stringify({ year: item.year, cell: item.cell, action }) }); setCapsuleEntries(current => current.map(entry => entry.year === item.year && entry.cell === item.cell ? { ...entry, hidden: action === 'hide', reports: [] } : entry)); } catch (error) { setMessage(error.message); } };
  const moderate = async (item, action) => { try { await api('/api/certifications?action=community-moderation', { method: 'PATCH', body: JSON.stringify({ postId: item.postId, commentId: item.commentId, action }) }); setModerationEntries(current => current.map(entry => entry.id === item.id ? { ...entry, status: action === 'hide' ? 'Hidden' : 'Visible', canRestore: action === 'hide' } : entry)); } catch (error) { setMessage(error.message); } };

  if (authLoading || (user && allowed === null)) return <main className="cert-admin-page"><p>Loading…</p></main>;
  if (!user || !allowed) return <main className="cert-admin-page"><section className="cert-admin-empty"><ShieldCheck size={22} /><h1>Admin workspace</h1><p>{message || 'This area is available only to configured administrators.'}</p></section></main>;
  return <main className="cert-admin-page"><section className="cert-admin-heading"><span><ShieldCheck size={15} /> Administrator</span><h1>Admin workspace</h1><p>Review catalog contributions, data-quality reports, community content, and member ideas that shape the AI Playground roadmap.</p></section><nav className="cert-admin-tabs" aria-label="Admin sections"><button className={tab === 'catalog' ? 'active' : ''} onClick={() => setTab('catalog')}>Catalog review</button><button className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>Project requests <b>{requests.filter(item => item.status === 'New').length}</b></button><button className={tab === 'community' ? 'active' : ''} onClick={() => setTab('community')}>Community moderation <b>{moderationEntries.filter(item => item.status === 'Visible').length}</b></button><button className={tab === 'capsule' ? 'active' : ''} onClick={() => setTab('capsule')}>Time capsule <b>{capsuleEntries.filter(item => item.reports.length).length}</b></button><button className={tab === 'atlas' ? 'active' : ''} onClick={() => setTab('atlas')}>AI on GitHub</button><button className={tab === 'messages' ? 'active' : ''} onClick={() => setTab('messages')}>Messages</button></nav>{message && <p className="cert-admin-message">{message}</p>}{tab === 'catalog' ? <CatalogReview submissions={submissions} reports={reports} onPublish={setPublishing} onSetStatus={setStatus} onSetReportStatus={setReportStatus} /> : tab === 'requests' ? <ProjectRequests requests={requests} onSetStatus={setRequestStatus} /> : tab === 'capsule' ? <CapsuleModeration entries={capsuleEntries} onModerate={moderateCapsule} /> : tab === 'atlas' ? <AtlasSummaryReview /> : tab === 'messages' ? <ContactMessages /> : <CommunityModeration entries={moderationEntries} onModerate={moderate} />}{publishing && <PublishSuggestion item={publishing} onClose={() => setPublishing(null)} onPublished={() => { setSubmissions(current => current.map(entry => entry.id === publishing.id ? { ...entry, status: 'Published' } : entry)); setPublishing(null); setMessage('Suggestion published to the catalog.'); }} />}</main>;
}

function CatalogReview({ submissions, reports, onPublish, onSetStatus, onSetReportStatus }) {
  return <><section className="cert-admin-submissions"><h2>Suggestions ({submissions.length})</h2>{!submissions.length ? <p>No suggestions awaiting review.</p> : submissions.map(item => <article key={item.id}><div><strong>{item.name}</strong><span>{item.authority}</span><a href={item.officialUrl} target="_blank" rel="noreferrer">Open official link <ExternalLink size={13} /></a>{item.note && <p>{item.note}</p>}</div><div className="cert-admin-status"><span>{item.status}</span><button onClick={() => onPublish(item)} title="Publish to catalog">Publish</button><button onClick={() => onSetStatus(item.id, 'Reviewed')} title="Mark reviewed"><Check size={15} /></button><button onClick={() => onSetStatus(item.id, 'Rejected')} title="Reject"><X size={15} /></button></div></article>)}</section><section className="cert-admin-submissions"><h2>Catalog reports ({reports.length})</h2>{!reports.length ? <p>No open reports.</p> : reports.map(item => <article key={item.id}><div><strong>{item.certificationId}</strong><p>{item.comment}</p></div><div className="cert-admin-status"><span>{item.status}</span><button onClick={() => onSetReportStatus(item.id, 'Resolved')}>Resolve</button><button onClick={() => onSetReportStatus(item.id, 'Dismissed')}>Dismiss</button></div></article>)}</section></>;
}

function ProjectRequests({ requests, onSetStatus }) {
  const statuses = ['New', 'Reviewing', 'Planned', 'Building', 'Shipped', 'Declined'];
  return <section className="cert-admin-submissions cert-admin-project-requests"><div className="cert-admin-request-heading"><span><Lightbulb size={15} /> Roadmap input</span><h2>Project requests ({requests.length})</h2><p>Requests are private. Member email is visible only when they opted into follow-up.</p></div>{!requests.length ? <p>No member ideas yet.</p> : requests.map(item => <article key={item.id}><div><strong>{playgroundTools[item.tool]?.label || item.tool}</strong><span>{item.valueSignal || 'Useful'} · {item.audience || 'Not specified'} · {new Date(item.submittedAt).toLocaleDateString()}</span><h3>{item.requestedCapability}</h3><p><b>Problem:</b> {item.problem}</p>{item.integrationOrData && <p><b>Context:</b> {item.integrationOrData}</p>}{item.contactOk && item.contactEmail && <a href={`mailto:${item.contactEmail}`}>Contact willing beta tester</a>}</div><label className="cert-admin-request-status">Status<select value={item.status || 'New'} onChange={event => onSetStatus(item, event.target.value)}>{statuses.map(status => <option key={status}>{status}</option>)}</select></label></article>)}</section>;
}

function CommunityModeration({ entries, onModerate }) {
  return <section className="cert-admin-submissions cert-admin-community"><div className="cert-admin-request-heading"><span><MessageSquare size={15} /> Recent community content</span><h2>Posts and replies ({entries.length})</h2><p>Hide content only when necessary. Hidden content can be restored; author-deleted content remains untouched.</p></div>{!entries.length ? <p>No community content yet.</p> : <div className="cert-admin-table-wrap"><table><thead><tr><th>Type</th><th>Author</th><th>Content</th><th>Posted</th><th>Status</th><th>Action</th></tr></thead><tbody>{entries.map(item => <tr key={item.id}><td><span className="cert-admin-content-type">{item.type}</span></td><td>u/{item.author}</td><td><a href={`/post/${item.postId}`} target="_blank" rel="noreferrer"><strong>{item.title || 'Untitled post'}</strong><span>{item.body}</span></a></td><td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}</td><td><span className={`cert-admin-content-status ${item.status.toLowerCase()}`}>{item.status}</span></td><td>{item.canRestore ? <button className="cert-admin-restore" onClick={() => onModerate(item, 'restore')}>Restore</button> : item.status === 'Visible' ? <button className="cert-admin-hide" onClick={() => onModerate(item, 'hide')}>Hide</button> : <span>—</span>}</td></tr>)}</tbody></table></div>}</section>;
}

function CapsuleModeration({ entries, onModerate }) {
  return <section className="cert-admin-submissions cert-admin-community"><div className="cert-admin-request-heading"><span><Hourglass size={15} /> AI Time Capsule</span><h2>Predictions ({entries.length})</h2><p>Reported predictions are listed first. Hiding keeps the pixel taken but removes its text; restoring brings the text back.</p></div>{!entries.length ? <p>No predictions yet.</p> : <div className="cert-admin-table-wrap"><table><thead><tr><th>Author</th><th>Prediction</th><th>Reports</th><th>Added</th><th>Status</th><th>Action</th></tr></thead><tbody>{entries.map(item => <tr key={`${item.year}-${item.cell}`}><td>u/{item.author}</td><td><a href={`/playground/time-capsule?year=${item.year}`} target="_blank" rel="noreferrer"><strong>Due {item.year} · {item.topic} · predicted {item.madeIn}</strong><span>{item.text}</span></a></td><td>{item.reports.length ? <span title={item.reports.filter(Boolean).join('\n')}>{item.reports.length}{item.reports.some(Boolean) ? ': ' + item.reports.filter(Boolean).join('; ') : ''}</span> : '—'}</td><td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}</td><td><span className={`cert-admin-content-status ${item.hidden ? 'hidden' : 'visible'}`}>{item.hidden ? 'Hidden' : 'Visible'}</span></td><td>{item.hidden ? <button className="cert-admin-restore" onClick={() => onModerate(item, 'restore')}>Restore</button> : <button className="cert-admin-hide" onClick={() => onModerate(item, 'hide')}>Hide</button>}</td></tr>)}</tbody></table></div>}</section>;
}

// Messages from the About page's contact form (api/contact.js).
function ContactMessages() {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/contact').then(result => setMessages(result.messages || [])).catch(err => setError(err.message)); }, []);
  const setStatus = async (item, status) => {
    try { await api('/api/contact', { method: 'PATCH', body: JSON.stringify({ id: item.id, status }) }); setMessages(current => current.map(m => (m.id === item.id ? { ...m, status } : m))); } catch (err) { setError(err.message); }
  };
  const topicLabel = id => CONTACT_TOPICS.find(topic => topic.id === id)?.label || id;
  if (!messages) return <p>{error || 'Loading…'}</p>;
  return <section className="cert-admin-submissions contact-inbox"><div className="cert-admin-request-heading"><span><Inbox size={15} /> About page</span><h2>Messages ({messages.filter(m => m.status === 'New').length} new)</h2><p>Messages from the contact form on /about. Reply by email, then mark them replied or archived.</p></div>
    {error && <p className="cert-admin-message">{error}</p>}
    {!messages.length ? <p>No messages yet.</p> : messages.map(item => <article key={item.id} className={item.status === 'New' ? 'contact-new' : ''}><div><strong>{item.name}{item.organization ? ` · ${item.organization}` : ''}</strong><span>{topicLabel(item.topic)} · {new Date(item.receivedAt).toLocaleString()}</span><p className="contact-message">{item.message}</p><a href={`mailto:${item.email}?subject=${encodeURIComponent('Re: your message to CAIO Forum')}`}>Reply to {item.email}</a></div><label className="cert-admin-request-status">Status<select value={item.status} onChange={event => setStatus(item, event.target.value)}>{['New', 'Replied', 'Archived'].map(status => <option key={status}>{status}</option>)}</select></label></article>)}
  </section>;
}

// The monthly AI-drafted "What this means for AI leaders" summary: edit, then publish.
function AtlasSummaryReview() {
  const [state, setState] = useState({ loading: true, draft: null, published: null });
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api('/api/certifications?action=atlas-summary&dataset=ai-on-github')
      .then(result => { setState({ loading: false, ...result }); setItems(result.draft?.draft?.items || []); })
      .catch(error => { setState({ loading: false, draft: null, published: null }); setMessage(error.message); });
  }, []);
  const draft = state.draft?.draft;
  const update = (i, field, value) => setItems(current => current.map((item, k) => (k === i ? { ...item, [field]: value } : item)));
  const publish = async () => {
    setSaving(true); setMessage('');
    try {
      const result = await api('/api/certifications?action=atlas-summary', { method: 'POST', body: JSON.stringify({ dataset: 'ai-on-github', period: draft.period, items }) });
      setState(current => ({ ...current, published: result.published, draft: { ...current.draft, status: 'approved' } }));
      setMessage('Published. It now shows on the AI on GitHub page.');
    } catch (error) { setMessage(error.message); } finally { setSaving(false); }
  };
  if (state.loading) return <p>Loading…</p>;
  return <section className="cert-admin-submissions atlas-review"><div className="cert-admin-request-heading"><span><BarChart3 size={15} /> Data Atlas · AI on GitHub</span><h2>What this means for AI leaders</h2><p>Each month the data refresh drafts four takeaways from the new numbers. Check them against the facts, edit anything, then publish. Nothing appears on the page until you do.</p></div>
    {!draft ? <p>No draft yet. One is created by the monthly refresh.</p> : <>
      <p className="atlas-review-status">Draft for <strong>{draft.period}</strong> · {state.draft.status === 'approved' ? 'published' : 'waiting for review'} · drafted {new Date(draft.generatedAt).toLocaleDateString()} by {draft.model}</p>
      {items.map((item, i) => <div className="atlas-review-item" key={i}><label>Finding {i + 1}<textarea rows={2} value={item.finding} onChange={event => update(i, 'finding', event.target.value)} /></label><label>So what<textarea rows={3} value={item.action} onChange={event => update(i, 'action', event.target.value)} /></label></div>)}
      <details className="atlas-review-facts"><summary>Facts the draft was written from ({draft.facts?.length || 0})</summary><ul>{(draft.facts || []).map(fact => <li key={fact}>{fact}</li>)}</ul></details>
      <button className="atlas-review-publish" onClick={publish} disabled={saving}>{saving ? 'Publishing…' : state.draft.status === 'approved' ? 'Publish changes' : 'Approve and publish'}</button>
    </>}
    {message && <p className="cert-admin-message">{message}</p>}
    {state.published && <div className="atlas-review-live"><h3>Live on the page now ({state.published.period})</h3><ul>{state.published.items.map(item => <li key={item.finding}><strong>{item.finding}</strong> {item.action}</li>)}</ul></div>}
  </section>;
}

function PublishSuggestion({ item, onClose, onPublished }) {
  const [form, setForm] = useState({ category: 'Technology & Cloud', level: 'Intermediate', description: item.note || '', cost: '', prerequisites: '', validity: '', geography: 'Global', skills: '', targetRoles: '' }); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async event => { event.preventDefault(); setSaving(true); try { await api('/api/certifications?action=publish-submission', { method: 'POST', body: JSON.stringify({ submissionId: item.id, record: { ...form, name: item.name, authority: item.authority, officialUrl: item.officialUrl, skills: form.skills.split(',').map(x => x.trim()).filter(Boolean), targetRoles: form.targetRoles.split(',').map(x => x.trim()).filter(Boolean) } }) }); onPublished(); } catch (err) { setError(err.message); } finally { setSaving(false); } };
  return <div className="cert-admin-modal"><form onSubmit={submit}><button type="button" onClick={onClose}>Close</button><h2>Publish suggestion</h2><p>{item.name} · {item.authority}</p><label>Category<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>{certificationCategories.map(category => <option key={category}>{category}</option>)}</select></label><label>Level<select value={form.level} onChange={event => setForm({ ...form, level: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label><label>Description<textarea value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label><label>Skills (comma separated)<input value={form.skills} onChange={event => setForm({ ...form, skills: event.target.value })} /></label><label>Target roles (comma separated)<input value={form.targetRoles} onChange={event => setForm({ ...form, targetRoles: event.target.value })} /></label>{error && <p>{error}</p>}<button disabled={saving}>{saving ? 'Publishing…' : 'Publish credential'}</button></form></div>;
}
