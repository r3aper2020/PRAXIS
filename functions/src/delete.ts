/**
 * deleteInquiry (callable, admins only): permanently deletes an inquiry and
 * its history. If it has an upcoming booked call, the call is cancelled in
 * Cal.com first (Cal.com emails the client the cancellation). If Cal.com
 * cannot cancel it, nothing is deleted and the admin is told why; they can
 * then retry with keepCall: true to delete without cancelling.
 */
import { onCall, HttpsError } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import type { Timestamp } from 'firebase-admin/firestore';
import { CAL_API_KEY } from './config.js';
import { firestore, inquiries } from './store.js';

const ID = /^[A-Za-z0-9-]{1,64}$/;

/** Cancels a Cal.com booking. Resolves to an error message, or null on success. */
export async function cancelCalBooking(apiKey: string, uid: string, reason: string): Promise<string | null> {
  if (!apiKey || apiKey === 'unset') return 'no Cal.com API key is set up';
  try {
    const res = await fetch(`https://api.cal.com/v2/bookings/${encodeURIComponent(uid)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'cal-api-version': '2026-02-25', 'Content-Type': 'application/json' },
      body: JSON.stringify({ cancellationReason: reason }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as { status?: string; error?: { message?: string }; message?: string } | null;
    if (res.ok && body?.status === 'success') return null;
    const message = body?.error?.message ?? body?.message ?? `HTTP ${res.status}`;
    // Already cancelled counts as done.
    if (/already\s+(been\s+)?cancel/i.test(message)) return null;
    logger.warn('Cal.com did not cancel the booking', { status: res.status, message: String(message).slice(0, 300) });
    return String(message);
  } catch (err) {
    logger.error('Could not reach Cal.com', { err: String(err) });
    return 'Cal.com could not be reached';
  }
}

export const deleteInquiry = onCall({ secrets: [CAL_API_KEY], maxInstances: 3, timeoutSeconds: 60 }, async (req) => {
  const token = req.auth?.token;
  const email = typeof token?.email === 'string' ? token.email.toLowerCase() : '';
  if (!token || !email || token.email_verified !== true) throw new HttpsError('unauthenticated', 'Please sign in.');
  if (!(await firestore().collection('admins').doc(email).get()).exists) throw new HttpsError('permission-denied', 'This account is not an admin.');

  const data = (req.data ?? {}) as { inquiryId?: unknown; keepCall?: unknown };
  const inquiryId = typeof data.inquiryId === 'string' && ID.test(data.inquiryId) ? data.inquiryId : '';
  if (!inquiryId) throw new HttpsError('invalid-argument', 'Missing inquiry.');
  const ref = inquiries().doc(inquiryId);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true, cancelledCall: false };

  const booking = snap.data()?.booking as { uid?: string; status?: string; startTime?: Timestamp | null } | null;
  const upcoming = booking?.uid && booking.status === 'booked' && booking.startTime && booking.startTime.toMillis() > Date.now();
  let cancelledCall = false;
  if (upcoming && data.keepCall !== true) {
    const problem = await cancelCalBooking(CAL_API_KEY.value().trim(), booking!.uid!, 'Cancelled by Praxis RPT');
    if (problem) throw new HttpsError('failed-precondition', `The call could not be cancelled in Cal.com (${problem}). Nothing was deleted.`);
    cancelledCall = true;
  }

  await firestore().recursiveDelete(ref);
  logger.info('Inquiry deleted', { inquiryId, cancelledCall, by: email });
  return { ok: true, cancelledCall };
});
