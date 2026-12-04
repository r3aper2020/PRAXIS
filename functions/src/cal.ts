/**
 * POST /api/cal-webhook: Cal.com booking events (created, rescheduled,
 * canceled). Each booking is attached to its inquiry: by the inquiry id the
 * website passes to the calendar (metadata[inquiryId]), otherwise by the
 * attendee's email. A booking made straight from the Cal.com link, with no
 * inquiry yet, creates one, so every call shows up in the admin.
 *
 * Requests are verified with the webhook's signing secret
 * (X-Cal-Signature-256: hex HMAC-SHA256 of the raw body).
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { CAL_WEBHOOK_SECRET } from './config.js';
import { activity, firestore, inquiries } from './store.js';

type Attendee = { name?: string; email?: string; timeZone?: string };
type Payload = {
  uid?: string;
  rescheduleUid?: string;
  startTime?: string;
  endTime?: string;
  title?: string;
  description?: string;
  location?: string;
  status?: string;
  attendees?: Attendee[];
  metadata?: Record<string, unknown>;
  videoCallData?: { url?: string };
  responses?: Record<string, { value?: unknown } | undefined>;
  cancellationReason?: string;
};

const HANDLED = new Set(['BOOKING_CREATED', 'BOOKING_RESCHEDULED', 'BOOKING_CANCELLED']);
const ID = /^[A-Za-z0-9-]{1,64}$/;

export function signatureValid(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(header.trim().toLowerCase(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

const asDate = (s: unknown) => {
  const d = typeof s === 'string' ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

function meetingUrl(p: Payload): string | null {
  const candidates = [p.metadata?.videoCallUrl, p.videoCallData?.url, p.location];
  const url = candidates.find((c) => typeof c === 'string' && /^https:\/\//.test(c));
  return (url as string | undefined) ?? null;
}

/**
 * The inquiry this booking belongs to, or null. A cancellation only ever
 * matches the inquiry holding that exact booking, so it can never touch
 * another inquiry from the same person (for example after the original was
 * deleted). A new booking may also match by the inquiry id the site passed,
 * or by the attendee's email.
 */
async function findInquiry(p: Payload, email: string, event: string) {
  if (p.uid) {
    const byBooking = await inquiries().where('booking.uid', 'in', [p.uid, p.rescheduleUid].filter(Boolean)).limit(1).get();
    if (!byBooking.empty) return byBooking.docs[0];
  }
  if (event === 'BOOKING_CANCELLED') return null;
  const id = p.metadata?.inquiryId;
  if (typeof id === 'string' && ID.test(id)) {
    const snap = await inquiries().doc(id).get();
    if (snap.exists) return snap;
  }
  if (event === 'BOOKING_CREATED' && email) {
    const byEmail = await inquiries().where('email', '==', email).orderBy('createdAt', 'desc').limit(1).get();
    if (!byEmail.empty) return byEmail.docs[0];
  }
  return null;
}

export const calWebhook = onRequest({ secrets: [CAL_WEBHOOK_SECRET], maxInstances: 3, timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).send('Method not allowed');
    return;
  }
  // trim(): a secret stored from a file can carry a trailing line break.
  if (!signatureValid(req.rawBody, req.get('x-cal-signature-256'), CAL_WEBHOOK_SECRET.value().trim())) {
    logger.warn('Cal.com webhook with a missing or wrong signature');
    res.status(401).send('Invalid signature');
    return;
  }
  const body = (req.body ?? {}) as { triggerEvent?: string; payload?: Payload };
  const event = body.triggerEvent ?? '';
  const p = body.payload ?? {};
  if (!HANDLED.has(event) || !p.uid) {
    res.json({ ok: true, ignored: event || 'unknown' });
    return;
  }

  try {
    // Cal.com retries; handle each event once.
    const key = createHash('sha256').update(`${event}:${p.uid}:${p.startTime ?? ''}`).digest('hex').slice(0, 40);
    try {
      await firestore().collection('calEvents').doc(key).create({ event, uid: p.uid, at: FieldValue.serverTimestamp() });
    } catch (err) {
      if ((err as { code?: number }).code === 6) {
        res.json({ ok: true, duplicate: true });
        return;
      }
      throw err;
    }

    const attendee = p.attendees?.[0] ?? {};
    const email = (attendee.email ?? '').trim().toLowerCase();
    const start = asDate(p.startTime);
    const end = asDate(p.endTime);
    let snap = await findInquiry(p, email, event);

    if (!snap && event !== 'BOOKING_CANCELLED') {
      // Booked straight from the Cal.com link: start an inquiry for it.
      const notes = p.responses?.notes?.value;
      const ref = inquiries().doc();
      await ref.create({
        intent: 'call',
        name: (attendee.name ?? '').trim() || email,
        email,
        company: '',
        message: typeof notes === 'string' ? notes.slice(0, 4000) : '',
        source: { channel: 'cal.com' },
        status: 'new',
        booking: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await activity(ref.id, { type: 'created', text: 'Booked directly through Cal.com', by: 'Cal.com' });
      snap = await ref.get();
    }
    if (!snap) {
      logger.info('Cal.com cancellation for a booking with no inquiry', { event });
      res.json({ ok: true, matched: false });
      return;
    }

    const current = snap.data() ?? {};
    const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if (event === 'BOOKING_CANCELLED') {
      update['booking.status'] = 'cancelled';
      update['booking.updatedAt'] = FieldValue.serverTimestamp();
      await snap.ref.update(update);
      await activity(snap.id, { type: 'booking', text: 'Discovery call canceled', by: 'Cal.com', reason: (p.cancellationReason ?? '').slice(0, 500) });
    } else {
      update.booking = {
        uid: p.uid,
        status: 'booked',
        startTime: start ? Timestamp.fromDate(start) : null,
        endTime: end ? Timestamp.fromDate(end) : null,
        timeZone: attendee.timeZone ?? null,
        meetingUrl: meetingUrl(p),
        title: p.title ?? null,
        updatedAt: FieldValue.serverTimestamp(),
      };
      const moveStatus = current.status === 'new' || current.status === 'contacted';
      if (moveStatus) update.status = 'call-booked';
      await snap.ref.update(update);
      await activity(snap.id, {
        type: 'booking',
        text: event === 'BOOKING_RESCHEDULED' ? 'Discovery call rescheduled' : 'Discovery call booked',
        by: 'Cal.com',
        startTime: start ? Timestamp.fromDate(start) : null,
      });
      if (moveStatus) await activity(snap.id, { type: 'status', text: 'Status changed to Call booked', by: 'Cal.com', status: 'call-booked' });
    }
    res.json({ ok: true, matched: true });
  } catch (err) {
    logger.error('Could not process Cal.com webhook', { event, err: String(err) });
    res.status(500).json({ ok: false });
  }
});
