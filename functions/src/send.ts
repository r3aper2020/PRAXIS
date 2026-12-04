/**
 * sendLeadEmail (callable): an admin writes to a lead from the admin page.
 * Only signed-in admins may call it, and it only ever sends to the email
 * address stored on the inquiry, so it cannot be used to mail anyone else.
 * The message goes out in the branded template from EMAIL_FROM, replies go
 * to CONTACT_EMAIL (which also receives a copy, so Gmail has the full
 * conversation), and the message is logged on the inquiry's timeline.
 */
import { onCall, HttpsError } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue } from 'firebase-admin/firestore';
import { CAL_LINK, CONTACT_EMAIL, EMAIL_FROM, RESEND_API_KEY, SITE_URL, emulated } from './config.js';
import { NO_KEY, sendMail } from './email.js';
import { personalEmail, renderHtml, renderText } from './templates.js';
import { ensureQuestionnaire, LINK_DAYS, questionnaireUrl } from './questionnaire.js';
import { activity, firestore, inquiries } from './store.js';

const LIMITS = { subject: 200, body: 20000 };

/**
 * The Cal.com link with the lead's name and email prefilled, and the inquiry
 * id in its metadata so the booking webhook attaches the call to this inquiry.
 */
export function bookingLink(base: string, lead: { name?: string; email?: string }, inquiryId: string): string | null {
  if (!base) return null;
  try {
    const url = new URL(base);
    if (lead.name) url.searchParams.set('name', lead.name);
    if (lead.email) url.searchParams.set('email', lead.email);
    url.searchParams.set('metadata[inquiryId]', inquiryId);
    return url.toString();
  } catch {
    return null;
  }
}

/** The display name part of "Name <address>", replaced by the sender's name. */
function fromAs(name: string, from: string): string {
  const address = from.match(/<([^>]+)>/)?.[1] ?? from;
  const safe = name.replace(/["<>\r\n]/g, '').trim();
  return safe ? `"${safe} | Praxis RPT" <${address}>` : from;
}

export const sendLeadEmail = onCall({ secrets: [RESEND_API_KEY], maxInstances: 3, timeoutSeconds: 30 }, async (req) => {
  const token = req.auth?.token;
  const email = typeof token?.email === 'string' ? token.email.toLowerCase() : '';
  if (!token || !email || token.email_verified !== true) throw new HttpsError('unauthenticated', 'Please sign in.');
  const admin = await firestore().collection('admins').doc(email).get();
  if (!admin.exists) throw new HttpsError('permission-denied', 'This account is not an admin.');

  const data = (req.data ?? {}) as { inquiryId?: unknown; subject?: unknown; body?: unknown; includeBooking?: unknown; includeQuestionnaire?: unknown; replyToMessageId?: unknown };
  const inquiryId = typeof data.inquiryId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(data.inquiryId) ? data.inquiryId : '';
  const subject = typeof data.subject === 'string' ? data.subject.replace(/[\r\n]+/g, ' ').trim() : '';
  const body = typeof data.body === 'string' ? data.body.replace(/\r\n/g, '\n').trim() : '';
  if (!inquiryId) throw new HttpsError('invalid-argument', 'Missing inquiry.');
  if (!subject || subject.length > LIMITS.subject) throw new HttpsError('invalid-argument', `Add a subject (up to ${LIMITS.subject} characters).`);
  if (!body || body.length > LIMITS.body) throw new HttpsError('invalid-argument', 'Write a message first.');

  const ref = inquiries().doc(inquiryId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'That inquiry no longer exists.');
  const lead = snap.data() as { email?: string; name?: string; status?: string };
  if (!lead.email) throw new HttpsError('failed-precondition', 'This inquiry has no email address.');

  const senderName = (admin.data()?.displayName as string | undefined)?.trim() || (typeof token.name === 'string' ? token.name : '') || 'Praxis RPT';
  const brand = { siteUrl: SITE_URL.value(), contactEmail: CONTACT_EMAIL.value() };
  const bookingUrl = data.includeBooking === true ? bookingLink(CAL_LINK.value(), lead, inquiryId) : null;
  if (data.includeBooking === true && !bookingUrl) throw new HttpsError('failed-precondition', 'No Cal.com booking link is set up (CAL_LINK).');
  const threadId = typeof data.replyToMessageId === 'string' && /^<[^<>\s]{3,300}>$/.test(data.replyToMessageId) ? data.replyToMessageId : null;
  const questionsUrl = data.includeQuestionnaire === true ? questionnaireUrl(await ensureQuestionnaire(inquiryId)) : null;
  const content = personalEmail({ body, senderName, bookingUrl, questionnaireUrl: questionsUrl, linkDays: LINK_DAYS }, brand);
  const sent = await sendMail(RESEND_API_KEY.value().trim(), fromAs(senderName, EMAIL_FROM.value()), {
    to: lead.email,
    bcc: brand.contactEmail,
    replyTo: brand.contactEmail,
    subject,
    text: renderText(content, brand),
    html: renderHtml(content, brand),
    // Answering one of their emails: thread it with theirs in their inbox.
    headers: threadId ? { 'In-Reply-To': threadId, References: threadId } : undefined,
  });
  // On the local emulators there is no Resend key: the email is logged, and treated as sent.
  const skippedLocally = emulated && RESEND_API_KEY.value().trim() === NO_KEY;
  if (!sent && !skippedLocally) throw new HttpsError('unavailable', 'The email could not be sent. Please try again in a moment.');

  const extras = [questionsUrl ? '[Answer the questions button]' : '', bookingUrl ? '[Book a call button]' : ''].filter(Boolean).join(' ');
  await activity(inquiryId, { type: 'email', text: extras ? `${body}\n\n${extras}` : body, subject, by: email, to: lead.email });
  if (questionsUrl) await inquiries().doc(inquiryId).update({ 'questionnaire.sentAt': FieldValue.serverTimestamp() });
  const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), lastEmailAt: FieldValue.serverTimestamp() };
  if (lead.status === 'new') {
    update.status = 'contacted';
    await activity(inquiryId, { type: 'status', text: 'Status changed to Contacted', by: email, status: 'contacted' });
  }
  await ref.update(update);
  logger.info('Lead email sent', { inquiryId });
  return { ok: true };
});
