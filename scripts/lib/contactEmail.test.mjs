import assert from 'node:assert/strict';
import test from 'node:test';
import { contactEmail, notifyOwner } from '../../api/_lib/contactEmail.js';

const message = { name: 'Jane\r\nBcc: evil@example.com', email: 'jane@example.org', organization: 'Acme', message: 'We would like to talk about a board seat.' };

test('the email goes to the owner, from the owner, with the visitor as reply-to', () => {
  const mail = contactEmail(message, { topicLabel: 'Board roles', to: 'owner@example.com' });
  assert.equal(mail.to, 'owner@example.com');
  assert.equal(mail.from.address, 'owner@example.com');
  assert.equal(mail.replyTo.address, 'jane@example.org');
  assert.equal(mail.subject, 'CAIO Forum: Board roles message from Jane Bcc: evil@example.com');
  assert.ok(!/[\r\n]/.test(mail.subject), 'no line breaks in headers');
  assert.match(mail.text, /Organization: Acme/);
  assert.match(mail.text, /We would like to talk about a board seat\./);
  assert.match(mail.text, /review-center/);
});

test('sends through Gmail when configured, and skips quietly when not', async () => {
  const sent = [];
  const createTransport = options => ({ sendMail: async mail => sent.push({ options, mail }) });
  delete process.env.GMAIL_USER;
  assert.equal(await notifyOwner(message, 'Advisory', { createTransport }), false);
  process.env.GMAIL_USER = 'owner@example.com';
  process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
  assert.equal(await notifyOwner(message, 'Advisory', { createTransport }), true);
  assert.equal(sent[0].options.service, 'gmail');
  assert.equal(sent[0].options.auth.pass, 'abcdefghijklmnop');
  assert.equal(sent[0].mail.to, 'owner@example.com');
});
