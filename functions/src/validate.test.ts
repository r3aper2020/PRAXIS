import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parseInquiry } from './validate.js';
import { signatureValid } from './cal.js';

const base = { intent: 'idea', name: ' Ada Lovelace ', email: 'Ada@Example.com', company: '', message: 'A tool for tracking engine designs.', consent: true };

test('accepts a valid idea and normalizes it', () => {
  const r = parseInquiry({ ...base, project: 'operations-request-manager', interest: 'partner', submissionId: '3F2504E0-4F89-11D3-9A0C-0305E82C3301' }, 10_000);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.value.name, 'Ada Lovelace');
  assert.equal(r.value.email, 'ada@example.com');
  assert.deepEqual(r.value.source, { project: 'operations-request-manager', interest: 'partner' });
  assert.equal(r.submissionId, '3f2504e0-4f89-11d3-9a0c-0305e82c3301');
  assert.equal(r.bot, false);
});

test('rejects missing fields, short ideas and no consent', () => {
  const r = parseInquiry({ intent: 'idea', name: '', email: 'nope', message: 'short', consent: false });
  assert.ok(!r.ok);
  if (r.ok) return;
  assert.deepEqual(Object.keys(r.fieldErrors).sort(), ['consent', 'email', 'message', 'name']);
});

test('a call needs no message', () => {
  assert.ok(parseInquiry({ ...base, intent: 'call', message: '' }).ok);
});

test('rejects overlong text and bad slugs are dropped', () => {
  assert.ok(!parseInquiry({ ...base, message: 'x'.repeat(4001) }).ok);
  const r = parseInquiry({ ...base, project: '<script>', useCase: 'a'.repeat(81) });
  assert.ok(r.ok && Object.keys(r.value.source).length === 0);
});

test('flags robots: honeypot or instant submit', () => {
  const now = 100_000;
  const a = parseInquiry({ ...base, website: 'http://spam' }, now);
  const b = parseInquiry({ ...base, renderedAt: now - 500 }, now);
  const c = parseInquiry({ ...base, renderedAt: now - 30_000 }, now);
  assert.ok(a.ok && a.bot && b.ok && b.bot && c.ok && !c.bot);
});

test('Cal.com signatures', () => {
  const body = Buffer.from('{"triggerEvent":"BOOKING_CREATED"}');
  const sig = createHmac('sha256', 's3cret').update(body).digest('hex');
  assert.ok(signatureValid(body, sig, 's3cret'));
  assert.ok(!signatureValid(body, sig, 'other'));
  assert.ok(!signatureValid(body, undefined, 's3cret'));
  assert.ok(!signatureValid(Buffer.from('{}'), sig, 's3cret'));
});
