import nodemailer from 'nodemailer';

// Emails the site owner when someone sends a message from the About page, so
// new messages arrive in their inbox without signing in. Sent through their own
// Gmail (GMAIL_USER + a Google app password in GMAIL_APP_PASSWORD), from and to
// that address, with the visitor as reply-to so "Reply" answers them directly.
// The message is already saved to Firestore before this runs.

const SITE = 'https://caioleadership.com';
const oneLine = value => String(value || '').replace(/[\r\n]+/g, ' ').trim();

export function contactEmail(message, { topicLabel, to }) {
  const who = oneLine(message.name);
  const lines = [
    `From: ${who} <${oneLine(message.email)}>`,
    message.organization ? `Organization: ${oneLine(message.organization)}` : null,
    `Topic: ${topicLabel}`,
    '',
    message.message,
    '',
    '—',
    `Reply to this email to answer ${who}.`,
    `All messages: ${SITE}/workspace/review-center`,
  ].filter(line => line !== null);
  return {
    from: { name: 'CAIO Forum', address: to },
    to,
    replyTo: { name: who, address: oneLine(message.email) },
    subject: `CAIO Forum: ${topicLabel} message from ${who}`,
    text: lines.join('\n'),
  };
}

export async function notifyOwner(message, topicLabel, { createTransport = nodemailer.createTransport } = {}) {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!user || !pass) return false;
  await createTransport({ service: 'gmail', auth: { user, pass } }).sendMail(contactEmail(message, { topicLabel, to: user }));
  return true;
}
