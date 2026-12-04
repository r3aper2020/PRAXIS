/**
 * emailReceived (POST /api/email-received): Resend's "email.received"
 * webhook. Gmail forwards a copy of mail that reaches contact@praxis-rpt.com
 * to the account's Resend receiving address; this stores the new part of
 * each message from someone who is already a lead or client, on their
 * Emails tab. Mail from anyone else is ignored: its content is never fetched
 * or stored here.
 *
 * Every request is checked against RESEND_WEBHOOK_SECRET (Svix signatures).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { CONTACT_EMAIL, EMAIL_FROM, RESEND_API_KEY, RESEND_WEBHOOK_SECRET, emulated } from './config.js';
import { isClosedStatus, inquiries } from './store.js';

const TOLERANCE_S = 5 * 60;

/** Checks a Svix-signed webhook (the scheme Resend uses). */
export function verifySvix(secret: string, h: { id?: string; timestamp?: string; signature?: string }, raw: string, nowS = Date.now() / 1000): boolean {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > TOLERANCE_S) return false;
  const key = Buffer.from(secret.trim().replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${h.id}.${h.timestamp}.${raw}`).digest();
  return h.signature.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const given = Buffer.from(sig, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Plain text from an HTML email: quoted history (blockquotes) dropped, line breaks kept. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '')
    .replace(/<div class="gmail_quote[\s\S]*$/i, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The new part of a reply: stops at the quoted history and the "-- " signature line. */
export function newPart(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    const two = `${line} ${lines[n + 1] ?? ''}`;
    if (/^\s*>/.test(line)) break;
    if (/^\s*On .{4,300}wrote:\s*$/.test(line) || (/^\s*On .{4,200}$/.test(line) && /wrote:\s*$/.test(two) && two.length < 400)) break;
    if (/^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}/i.test(line)) break;
    if (/^\s*From:\s.+/.test(line) && lines.slice(n + 1, n + 4).some((l) => /^\s*(Sent|Date):\s/.test(l))) break;
    if (/^\s*_{10,}\s*$/.test(line)) break;
    if (line === '-- ') break;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase();
const bare = (from: string) => (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
const nameFrom = (header: string | undefined) => header?.match(/^\s*"?([^"<]+?)"?\s*</)?.[1]?.trim() ?? '';

interface Received {
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string>;
}

async function fetchReceived(apiKey: string, id: string): Promise<Received> {
  const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}?html_format=cid`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Received;
}

export const emailReceived = onRequest({ secrets: [RESEND_API_KEY, RESEND_WEBHOOK_SECRET], maxInstances: 5, timeoutSeconds: 60 }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).send('Method not allowed');
    return;
  }
  const raw = req.rawBody?.toString('utf8') ?? '';
  const ok = verifySvix(
    RESEND_WEBHOOK_SECRET.value(),
    { id: req.get('svix-id'), timestamp: req.get('svix-timestamp'), signature: req.get('svix-signature') },
    raw,
  );
  if (!ok) {
    logger.warn('Rejected an unsigned email webhook');
    res.status(401).send('Bad signature');
    return;
  }

  try {
    const event = JSON.parse(raw) as { type?: string; data?: { email_id?: string; from?: string; subject?: string; message_id?: string; created_at?: string } };
    const d = event.data ?? {};
    if (event.type !== 'email.received' || !d.email_id || !d.from) {
      res.json({ ok: true, ignored: 'not a received email' });
      return;
    }
    const from = bare(d.from);

    // Gmail's forwarding check: the code is in the subject. It shows here and in Resend's dashboard.
    if (from === 'forwarding-noreply@google.com') {
      logger.info('Gmail forwarding confirmation received', { subject: d.subject });
      res.json({ ok: true, ignored: 'gmail confirmation' });
      return;
    }
    // Our own mail (the BCC copy of each email sent from the admin, alerts) is already on the timeline.
    const ours = new Set([domainOf(bare(EMAIL_FROM.value())), domainOf(CONTACT_EMAIL.value())]);
    if (ours.has(domainOf(from))) {
      res.json({ ok: true, ignored: 'our own mail' });
      return;
    }

    const snap = await inquiries().where('email', '==', from).get();
    if (snap.empty) {
      res.json({ ok: true, ignored: 'not a lead or client' });
      return;
    }
    // The newest open request, else the newest one.
    const docs = snap.docs.sort((a, b) => (b.get('createdAt')?.toMillis?.() ?? 0) - (a.get('createdAt')?.toMillis?.() ?? 0));
    const target = docs.find((x) => !isClosedStatus(String(x.get('status')))) ?? docs[0];

    const entryId = `r_${d.email_id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)}`;
    const entryRef = target.ref.collection('activity').doc(entryId);
    if ((await entryRef.get()).exists) {
      res.json({ ok: true, ignored: 'already stored' });
      return;
    }

    const apiKey = RESEND_API_KEY.value().trim();
    const content: Received = emulated && apiKey === 'unset' ? { text: (req.body?.data?.text as string) ?? '' } : await fetchReceived(apiKey, d.email_id);
    const full = (content.text?.trim() || htmlToText(content.html ?? '')).slice(0, 50_000);
    const text = (newPart(full) || full.slice(0, 2000)).slice(0, 20_000);
    const at = d.created_at && !Number.isNaN(Date.parse(d.created_at)) ? Timestamp.fromDate(new Date(d.created_at)) : Timestamp.now();

    await entryRef.create({
      type: 'reply',
      text: text || '(No text in this email.)',
      subject: (d.subject ?? '').slice(0, 300),
      from,
      fromName: nameFrom(content.headers?.from).slice(0, 120),
      messageId: (d.message_id ?? '').slice(0, 500),
      by: 'client',
      at,
    });
    const last = target.get('lastReplyAt') as Timestamp | undefined;
    await target.ref.update({
      ...(last && last.toMillis() >= at.toMillis() ? {} : { lastReplyAt: at }),
      updatedAt: FieldValue.serverTimestamp(),
    });
    logger.info('Stored a reply', { inquiryId: target.id });
    res.json({ ok: true, stored: true });
  } catch (err) {
    // A failure here makes Resend retry later.
    logger.error('Could not store a received email', { err: String(err) });
    res.status(500).json({ ok: false });
  }
});
