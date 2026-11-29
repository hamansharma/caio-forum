import React, { useEffect, useRef, useState } from 'react';
import { Award, Briefcase, Check, ExternalLink, Landmark, Mic, Send, Sparkles } from 'lucide-react';
import usePageMeta from '../hooks/usePageMeta';
import useStructuredData from '../hooks/useStructuredData';
import { PAGE_META } from '../data/pageMeta';
import { CONTACT_TOPICS, SITE_OWNER } from '../data/siteOwner';
import { aboutStructuredData } from '../utils/structuredData';
import './About.css';

const OFFER_ICONS = { 'pro-bono': Sparkles, advisory: Briefcase, board: Landmark, speaking: Mic };

function ContactForm() {
  const startedAt = useRef(Date.now());
  const [form, setForm] = useState({ name: '', email: '', organization: '', topic: 'pro-bono', message: '', website: '' });
  const [status, setStatus] = useState({ sending: false, sent: false, error: '' });
  const update = field => event => { setForm(current => ({ ...current, [field]: event.target.value })); setStatus(current => ({ ...current, error: '' })); };

  const submit = async event => {
    event.preventDefault();
    if (!form.name.trim()) { setStatus({ sending: false, sent: false, error: 'Please enter your name.' }); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setStatus({ sending: false, sent: false, error: 'Please enter a valid email address.' }); return; }
    if (form.message.trim().length < 20) { setStatus({ sending: false, sent: false, error: 'Please write a little more about what you’re looking for.' }); return; }
    setStatus({ sending: true, sent: false, error: '' });
    try {
      const response = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, startedAt: startedAt.current }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Your message couldn’t be sent. Please try again.');
      setStatus({ sending: false, sent: true, error: '' });
    } catch (error) {
      setStatus({ sending: false, sent: false, error: error.message });
    }
  };

  if (status.sent) {
    return <div className="about-sent" role="status"><Check size={18} aria-hidden="true" /><div><strong>Thanks, your message is on its way.</strong><span>I read every message and usually reply within a few days.</span></div></div>;
  }
  return (
    <form className="about-form" onSubmit={submit} noValidate>
      <div className="about-form-row">
        <label>Your name<input value={form.name} onChange={update('name')} autoComplete="name" maxLength={120} required /></label>
        <label>Email<input type="email" value={form.email} onChange={update('email')} autoComplete="email" maxLength={200} required /></label>
      </div>
      <div className="about-form-row">
        <label><span>Organization <span className="about-optional">(optional)</span></span><input value={form.organization} onChange={update('organization')} autoComplete="organization" maxLength={160} /></label>
        <label>What it&apos;s about<select value={form.topic} onChange={update('topic')}>{CONTACT_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{topic.label}</option>)}</select></label>
      </div>
      <label>Message<textarea rows={5} value={form.message} onChange={update('message')} maxLength={4000} placeholder="A little about you, what you’re working on, and how I can help." required /></label>
      {/* Hidden from people; bots fill it in, and the server ignores those messages. */}
      <label className="about-trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={update('website')} /></label>
      {status.error && <p className="about-error" role="alert">{status.error}</p>}
      <div className="about-form-foot">
        <button type="submit" className="about-send" disabled={status.sending}><Send size={15} aria-hidden="true" /> {status.sending ? 'Sending…' : 'Send message'}</button>
        <span>Your details are used only to reply to you.</span>
      </div>
    </form>
  );
}

export default function About() {
  usePageMeta(PAGE_META.about.title, PAGE_META.about.description, { canonicalPath: PAGE_META.about.path });
  useStructuredData(aboutStructuredData(SITE_OWNER));
  // "Work with me" links point at the contact form (/about#about-contact-title).
  useEffect(() => {
    const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <main className="about-page">
      <header className="about-header">
        <div className="about-avatar" aria-hidden="true">{SITE_OWNER.name.split(' ').map(part => part[0]).join('')}</div>
        <div>
          <span className="about-eyebrow">The person behind CAIO Forum</span>
          <h1>{SITE_OWNER.name}</h1>
          <p className="about-title">{SITE_OWNER.jobTitle}</p>
          <a className="about-linkedin" href={SITE_OWNER.linkedIn} target="_blank" rel="noopener noreferrer">Connect on LinkedIn <ExternalLink size={13} aria-hidden="true" /></a>
        </div>
      </header>

      <section className="about-bio">
        {SITE_OWNER.bio.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        <ul className="about-highlights">
          {SITE_OWNER.highlights.map(item => <li key={item}><Award size={15} aria-hidden="true" />{item}</li>)}
        </ul>
      </section>

      <section aria-labelledby="about-work">
        <h2 id="about-work">Work with me</h2>
        <div className="about-offers">
          {SITE_OWNER.offers.map(offer => {
            const Icon = OFFER_ICONS[offer.id] || Sparkles;
            return <div className="about-offer" key={offer.id}><Icon size={18} aria-hidden="true" /><h3>{offer.title}</h3><p>{offer.text}</p></div>;
          })}
        </div>
      </section>

      <section className="about-contact" aria-labelledby="about-contact-title">
        <h2 id="about-contact-title">Get in touch</h2>
        <p className="about-sub">Tell me a little about what you&apos;re working on. Pro-bono requests, advisory, board roles, speaking invitations, or just a question about the forum.</p>
        <ContactForm />
      </section>
    </main>
  );
}
