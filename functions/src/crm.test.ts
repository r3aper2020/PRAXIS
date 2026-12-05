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
  const out = toStored({ understanding: '', assumptions: [], scope: [], readiness: { status: 'needs-discovery', reason: '' }, questions: [
    { kind: 'need', topic: 'Users and priorities', question: 'Who would use this?', priority: 'critical', why: 'x', timing: 'before' },
    { kind: 'need', topic: 'Features and functionality', question: 'What is a must-have?', priority: 'important', why: 'y', timing: 'call' },
    { kind: 'need', topic: 'Business objective', question: 'Same text again', priority: 'optional', why: 'z', timing: 'call' },
    { kind: 'idea', topic: 'Ideas to make it stronger', question: 'Would a summary screen help?', priority: 'optional', why: 'w', timing: 'call' },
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
  assert.equal(find('Would a summary screen help?')?.kind, 'idea');
  assert.equal(find('Same text again')?.kind, 'need');
  assert.equal(find('Same text again')?.priority, 'optional');
});

test('a reassessment shows Claude every current question with its status and answer', async () => {
  const { describe } = await import('./discovery.js');
  const text = describe({ name: 'Kat', message: 'A booking tool' }, ['Team note: prefers calls after 2pm'], [
    { id: 'a', topic: '', question: 'Who books?', why: '', timing: 'before', answered: true, answer: 'Front desk', answeredBy: 'client' },
    { id: 'b', topic: '', question: 'Which clinic first?', why: '', timing: 'call', answered: false, answer: '' },
    { id: 'c', topic: '', question: 'Do you have a logo?', why: '', timing: 'before', answered: false, answer: '', source: 'you' },
  ]);
  assert.match(text, /\[answered\] Who books\?\n  Answer \(from the client\): Front desk/);
  assert.match(text, /\[open\] Which clinic first\?/);
  assert.match(text, /\[added by the team, keep\] Do you have a logo\?/);
  assert.match(text, /Team note: prefers calls after 2pm/);
  assert.doesNotMatch(describe({ message: 'x' }, []), /current_questions/);
});

test('clients only see unanswered pre-call questions (and their own answers)', async () => {
  const { visibleTo } = await import('./questionnaire.js');
  const qs = [
    { id: 'a', topic: '', question: 'A', why: '', timing: 'before' as const, answered: false, answer: '' },
    { id: 'b', topic: '', question: 'B', why: '', timing: 'before' as const, answered: true, answer: 'x', answeredBy: 'admin' as const },
    { id: 'c', topic: '', question: 'C', why: '', timing: 'before' as const, answered: true, answer: 'y', answeredBy: 'client' as const },
    { id: 'd', topic: '', question: 'D', why: '', timing: 'call' as const, answered: false, answer: '' },
    { id: 'e', kind: 'idea' as const, topic: '', question: 'E', why: '', timing: 'before' as const, answered: false, answer: '' },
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

test('the plan sees discovery, the current plan and the engineer\'s instructions', async () => {
  const { describePlan } = await import('./plan.js');
  const text = describePlan(
    { name: 'Kat', message: 'A booking tool' },
    { summary: 'Three clinics, one calendar', assumptions: ['Desktop first'], scope: ['Keep reminders simulated'], questions: [
      { id: 'a', topic: '', question: 'Who books?', why: '', timing: 'before', answered: true, answer: 'Front desk' },
    ] },
    ['Team note: owners decide'],
    { title: 'Clinic calendar', overview: 'x' },
    'Make it phone-first',
  );
  for (const bit of ['Three clinics, one calendar', '- Desktop first', '- Keep reminders simulated', 'Answer: Front desk', 'Team note: owners decide', '"title": "Clinic calendar"', 'Make it phone-first', 'Revise the statement of work.'])
    assert.ok(text.includes(bit), bit);
  assert.match(describePlan({ message: 'x' }, undefined, []), /Draft the statement of work\.$/);
});

test('the build plan sees the signed-off statement of work (not its bookkeeping) and the engineer\'s instructions', async () => {
  const { describeBuild } = await import('./build.js');
  const text = describeBuild(
    { name: 'Kat', message: 'A booking tool' },
    { questions: [] },
    { title: 'Clinic calendar', features: ['Shared calendar'], status: 'ready', sentAt: 'x', approvedAt: 'y' },
    [],
    undefined,
    'Use React and Vite',
  );
  assert.ok(text.includes('"title": "Clinic calendar"'));
  assert.ok(text.includes('Use React and Vite'));
  assert.ok(!text.includes('approvedAt') && !text.includes('"status"'));
  assert.match(text, /Write the build plan\.$/);
});
