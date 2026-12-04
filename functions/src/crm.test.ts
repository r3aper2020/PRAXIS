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

test('regenerated questions keep answers that carry over, and never drop an answer', async () => {
  const { toStored } = await import('./discovery.js');
  const previous = [
    { id: 'q1', topic: 'Users and workflow', question: 'Who would use this?', why: '', timing: 'before' as const, answered: true, answer: 'Ops team' },
    { id: 'q2', topic: 'Data and content', question: 'Where does the data live?', why: '', timing: 'before' as const, answered: true, answer: 'Spreadsheets' },
    { id: 'q3', topic: 'Goals and outcomes', question: 'Unanswered one', why: '', timing: 'call' as const, answered: false, answer: '' },
  ];
  const out = toStored({ summary: '', flags: [], questions: [
    { topic: 'Users and workflow', question: 'Who would use this?', why: 'x', timing: 'before' },
    { topic: 'Scope and must-haves', question: 'What is a must-have?', why: 'y', timing: 'call' },
  ] }, previous);
  assert.equal(out.find((q) => q.question === 'Who would use this?')?.answer, 'Ops team');
  assert.equal(out.find((q) => q.question === 'Where does the data live?')?.answer, 'Spreadsheets');
  assert.equal(out.some((q) => q.question === 'Unanswered one'), false);
  assert.equal(new Set(out.map((q) => q.id)).size, out.length);
});
