import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endOfToday } from './digest.js';
import { digestEmail, personalEmail, renderHtml, renderText } from './templates.js';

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
