import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endOfToday } from './digest.js';
import { digestEmail, linkify, personalEmail, renderHtml, renderText } from './templates.js';

const brand = { siteUrl: 'https://praxis-rpt.com', contactEmail: 'contact@praxis-rpt.com' };

test('end of today follows New York time, across midnight UTC', () => {
  // 02:30 UTC on Dec 5 is still Dec 4 (21:30) in New York.
  const end = endOfToday(new Date('2026-12-05T02:30:00Z'));
  assert.equal(end.toISOString(), '2026-12-05T04:59:59.999Z');
  // 15:00 UTC on Dec 5 is Dec 5 in New York.
  assert.equal(endOfToday(new Date('2026-12-05T15:00:00Z')).toISOString(), '2026-12-06T04:59:59.999Z');
});

test('personal emails keep paragraphs and line breaks, and sign off', () => {
  const c = personalEmail({ body: 'Hi Ada,\n\nThanks for the idea.\nTwo questions:\n\nTalk soon', senderName: 'Michael Williams' }, brand);
  assert.deepEqual(c.paragraphs, ['Hi Ada,', 'Thanks for the idea.\nTwo questions:', 'Talk soon']);
  const html = renderHtml(c, brand);
  assert.ok(html.includes('Thanks for the idea.<br>Two questions:'));
  assert.ok(html.includes('Michael Williams'));
  assert.ok(!html.includes('<h1'));
  assert.ok(renderText(c, brand).includes('Michael Williams\nPraxis RPT'));
});

test('personal emails escape what the admin typed', () => {
  const html = renderHtml(personalEmail({ body: '<script>x</script>', senderName: 'M' }, brand), brand);
  assert.ok(!html.includes('<script>x'));
});

test('digest subject counts overdue items', () => {
  const d = new Date('2026-12-07T15:00:00Z');
  const { subject } = digestEmail(
    [
      { id: 'a', name: 'Ada', company: '', status: 'new', note: 'Send scope', due: d, overdue: true },
      { id: 'b', name: 'Grace', company: 'Navy', status: 'scoping', note: '', due: d, overdue: false },
    ],
    brand,
    'America/New_York',
  );
  assert.equal(subject, '2 follow-ups due today (1 overdue) — Praxis RPT');
});

test('web addresses become links, punctuation stays outside', () => {
  const html = linkify('See https://praxis-rpt.com/showcase. And <b>this</b>.');
  assert.ok(html.includes('<a href="https://praxis-rpt.com/showcase"'));
  assert.ok(html.includes('</a>. And &lt;b&gt;'));
});

test('a booking button sits between the message and the sign-off', () => {
  const c = personalEmail({ body: 'Hi Ada,\n\nPick a time below.', senderName: 'Michael Williams', bookingUrl: 'https://cal.com/x/30min?name=Ada' }, brand);
  const html = renderHtml(c, brand);
  const btn = html.indexOf('Book a call'), sig = html.indexOf('Michael Williams'), msg = html.indexOf('Pick a time below');
  assert.ok(msg < btn && btn < sig);
  const text = renderText(c, brand);
  assert.ok(text.indexOf('Book a call: https://cal.com/x/30min?name=Ada') < text.indexOf('Michael Williams'));
});

test('booking links prefill the lead and carry the inquiry id', async () => {
  const { bookingLink } = await import('./send.js');
  const url = new URL(bookingLink('https://cal.com/x/30min', { name: 'Ada Lovelace', email: 'ada@example.com' }, 'inq-1')!);
  assert.equal(url.searchParams.get('name'), 'Ada Lovelace');
  assert.equal(url.searchParams.get('email'), 'ada@example.com');
  assert.equal(url.searchParams.get('metadata[inquiryId]'), 'inq-1');
  assert.equal(bookingLink('', {}, 'x'), null);
});

test('redrafts keep answers, your questions and your edits, with stable ids', async () => {
  const { toStored } = await import('./discovery.js');
  const previous = [
    { id: 'q_a', topic: 'Users and workflow', question: 'Who would use this?', why: '', timing: 'before' as const, answered: true, answer: 'Ops team' },
    { id: 'q_b', topic: 'Data and content', question: 'Where does the data live?', why: '', timing: 'before' as const, answered: true, answer: 'Spreadsheets' },
    { id: 'q_c', topic: 'Goals and outcomes', question: 'Unanswered one', why: '', timing: 'call' as const, answered: false, answer: '' },
    { id: 'q_d', topic: 'Your questions', question: 'Do you have a logo?', why: '', timing: 'before' as const, answered: false, answer: '', source: 'you' as const },
    { id: 'q_e', topic: 'Scope and must-haves', question: 'Reworded by us', why: '', timing: 'call' as const, answered: false, answer: '', edited: true },
    { id: 'q_f', topic: 'Goals and outcomes', question: 'Same text again', why: '', timing: 'call' as const, answered: false, answer: '' },
  ];
  const out = toStored({ summary: '', flags: [], questions: [
    { topic: 'Users and workflow', question: 'Who would use this?', why: 'x', timing: 'before' },
    { topic: 'Scope and must-haves', question: 'What is a must-have?', why: 'y', timing: 'call' },
    { topic: 'Goals and outcomes', question: 'Same text again', why: 'z', timing: 'call' },
  ] }, previous);
  const find = (t: string) => out.find((q) => q.question === t);
  assert.equal(find('Who would use this?')?.answer, 'Ops team');
  assert.equal(find('Who would use this?')?.id, 'q_a');
  assert.equal(find('Where does the data live?')?.answer, 'Spreadsheets');
  assert.ok(find('Do you have a logo?'));
  assert.ok(find('Reworded by us'));
  assert.equal(find('Unanswered one'), undefined);
  assert.equal(find('Same text again')?.id, 'q_f');
  assert.equal(out.filter((q) => q.question === 'Who would use this?').length, 1);
  assert.equal(new Set(out.map((q) => q.id)).size, out.length);
});

test('clients only see unanswered pre-call questions (and their own answers)', async () => {
  const { visibleTo } = await import('./questionnaire.js');
  const qs = [
    { id: 'a', topic: '', question: 'A', why: '', timing: 'before' as const, answered: false, answer: '' },
    { id: 'b', topic: '', question: 'B', why: '', timing: 'before' as const, answered: true, answer: 'x', answeredBy: 'admin' as const },
    { id: 'c', topic: '', question: 'C', why: '', timing: 'before' as const, answered: true, answer: 'y', answeredBy: 'client' as const },
    { id: 'd', topic: '', question: 'D', why: '', timing: 'call' as const, answered: false, answer: '' },
  ];
  assert.deepEqual(visibleTo(qs).map((q) => q.id), ['a', 'c']);
});

test('questions links run out after their time, and old links without a date stay open', async () => {
  const { linkExpired } = await import('./questionnaire.js');
  const { Timestamp } = await import('firebase-admin/firestore');
  const now = Date.UTC(2026, 11, 4);
  assert.equal(linkExpired(undefined, now), false);
  assert.equal(linkExpired(Timestamp.fromMillis(now + 1000), now), false);
  assert.equal(linkExpired(Timestamp.fromMillis(now - 1000), now), true);
});

test('the questions button leads, booking becomes the secondary link', () => {
  const c = personalEmail({ body: 'Hi', senderName: 'M', questionnaireUrl: 'https://praxis-rpt.com/q/abc', bookingUrl: 'https://cal.com/x' }, brand);
  assert.equal(c.button?.label, 'Answer the questions');
  assert.equal(c.link?.href, 'https://cal.com/x');
  assert.match(c.reason ?? '', /works for 30 days/);
  const html = renderHtml(c, brand);
  assert.ok(html.indexOf('Answer the questions') < html.indexOf('Book a call') && html.indexOf('Book a call') < html.indexOf('>M<'));
});

test('received emails: only the new part of a reply is kept', async () => {
  const { newPart, htmlToText } = await import('./received.js');
  const gmail = 'Sounds good, Tuesday works.\n\nKat\n\nOn Thu, Dec 3, 2026 at 4:10 PM Michael Williams | Praxis RPT <\nhello@praxis-rpt.com> wrote:\n> Hi Kat,\n> Does Tuesday work?';
  assert.equal(newPart(gmail), 'Sounds good, Tuesday works.\n\nKat');
  assert.equal(newPart('Yes please.\n\n-----Original Message-----\nFrom: x'), 'Yes please.');
  assert.equal(newPart('Thanks!\n\nFrom: Michael <hello@praxis-rpt.com>\nSent: Monday\nTo: me'), 'Thanks!');
  assert.equal(newPart('Short answer.\n-- \nKat Johnson\nOrbital Co'), 'Short answer.');
  assert.equal(newPart('No quote here.\nSecond line.'), 'No quote here.\nSecond line.');
  assert.equal(htmlToText('<div>Hi <b>there</b></div><div>Line&nbsp;two</div><blockquote>old</blockquote>'), 'Hi there\nLine two');
});

test('received emails: Svix signatures are checked, including their age', async () => {
  const { verifySvix } = await import('./received.js');
  const { createHmac } = await import('node:crypto');
  const secret = 'whsec_' + Buffer.from('test-secret-123').toString('base64');
  const raw = '{"type":"email.received"}';
  const now = 1_800_000_000;
  const sig = createHmac('sha256', Buffer.from('test-secret-123')).update(`msg_1.${now}.${raw}`).digest('base64');
  assert.equal(verifySvix(secret, { id: 'msg_1', timestamp: String(now), signature: `v1,${sig}` }, raw, now), true);
  assert.equal(verifySvix(secret, { id: 'msg_1', timestamp: String(now), signature: `v1,${sig}` }, raw + ' ', now), false);
  assert.equal(verifySvix(secret, { id: 'msg_1', timestamp: String(now), signature: `v1,${sig}` }, raw, now + 3600), false);
  assert.equal(verifySvix(secret, { id: 'msg_1', timestamp: String(now) }, raw, now), false);
});
