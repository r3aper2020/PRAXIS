/**
 * POST /api/inquiry (a Firebase Hosting rewrite, so the form posts to its own
 * origin). Stores the inquiry in Firestore, then emails a confirmation to the
 * visitor and an alert to admins. Responses:
 *   200 { status: 'success', id, firstName, confirmation }
 *   400 { status: 'error', message, fieldErrors }
 *   403 / 405 / 413 / 429 / 500 { status: 'error', message }
 */
import { onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue } from 'firebase-admin/firestore';
import { parseInquiry, firstName, type InquiryInput } from './validate.js';
import { sendMail } from './email.js';
import { alertEmail, renderHtml, renderText, visitorEmail } from './templates.js';
import { ALERT_EMAILS, CONTACT_EMAIL, EMAIL_FROM, RESEND_API_KEY, SITE_URL } from './config.js';
import { activity, alertRecipients, inquiries } from './store.js';
import { originAllowed, withinRateLimit } from './guard.js';

const MAX_BODY = 16 * 1024;

/** "operations-request-manager" → "Operations Request Manager". */
const label = (slug: string) => slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());



/** The ?interest= values the site's links use (see src/data/plans.ts). */
const INTERESTS: Record<string, string> = {
  sprint: 'Prototype Sprint',
  partner: 'Innovation Partner',
  lab: 'Innovation Lab',
  embedded: 'Embedded Innovation',
  walkthrough: 'A prototype walkthrough',
};

function sourceRows(s: InquiryInput['source']): [string, string][] {
  return [
    ['Showcase project', s.project ? label(s.project) : ''],
    ['Use case', s.useCase ? label(s.useCase) : ''],
    ['Interested in', s.interest ? (INTERESTS[s.interest] ?? label(s.interest)) : ''],
  ];
}

/** Sends both emails; resolves to whether the visitor's confirmation went out. */
async function notify(id: string, v: InquiryInput): Promise<boolean> {
  const key = RESEND_API_KEY.value().trim();
  const from = EMAIL_FROM.value();
  const contact = CONTACT_EMAIL.value();
  const brand = { siteUrl: SITE_URL.value(), contactEmail: contact };
  const data = { id, ...v, firstName: firstName(v.name), sourceRows: sourceRows(v.source) };
  const toThem = visitorEmail(data, brand);
  const toUs = alertEmail(data, brand);

  const recipients = await alertRecipients(ALERT_EMAILS.value()).catch((err) => {
    logger.error('Could not read alert recipients', { err: String(err) });
    return [] as string[];
  });

  const [toVisitor, toAdmins] = await Promise.all([
    sendMail(key, from, { to: v.email, replyTo: contact, subject: toThem.subject, text: renderText(toThem.content, brand), html: renderHtml(toThem.content, brand) }),
    recipients.length
      ? sendMail(key, from, { to: recipients, replyTo: v.email, subject: toUs.subject, text: renderText(toUs.content, brand), html: renderHtml(toUs.content, brand) })
      : Promise.resolve(false),
  ]);
  await inquiries().doc(id).update({ 'emails.confirmation': toVisitor, 'emails.alert': toAdmins });
  // The automatic confirmation shows on their Emails tab with the emails sent from the admin.
  if (toVisitor)
    await activity(id, { type: 'email', auto: true, subject: toThem.subject, text: toThem.content.paragraphs.join('\n\n'), by: 'website', to: v.email }).catch((err) =>
      logger.error('Could not log the confirmation email', { id, err: String(err) }),
    );
  return toVisitor;
}

export const inquiry = onRequest({ secrets: [RESEND_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const fail = (code: number, message: string, extra: object = {}) => {
    res.status(code).json({ status: 'error', message, ...extra });
  };
  if (req.method !== 'POST') return fail(405, 'Method not allowed.');
  if (!originAllowed(req.get('origin'))) return fail(403, 'This form can only be sent from the Praxis RPT website.');
  if ((req.rawBody?.length ?? 0) > MAX_BODY) return fail(413, 'That is too long to send.');

  const parsed = parseInquiry(req.body);
  if (!parsed.ok) return fail(400, 'Please check the highlighted fields.', { fieldErrors: parsed.fieldErrors });
  const v = parsed.value;
  if (parsed.bot) {
    logger.info('Inquiry dropped as automated');
    res.json({ status: 'success', id: null, firstName: firstName(v.name), confirmation: false });
    return;
  }

  try {
    if (!(await withinRateLimit(req.ip ?? 'unknown'))) {
      return fail(429, 'Too many messages from this connection. Please try again later or email us directly.');
    }
    const ref = parsed.submissionId ? inquiries().doc(parsed.submissionId) : inquiries().doc();
    try {
      await ref.create({
        intent: v.intent,
        name: v.name,
        email: v.email,
        company: v.company,
        message: v.message,
        source: { ...v.source, channel: 'website' },
        status: 'new',
        booking: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      // The same submission sent twice (a double click or a retry): already stored.
      if ((err as { code?: number }).code === 6) {
        res.json({ status: 'success', id: ref.id, firstName: firstName(v.name), confirmation: false });
        return;
      }
      throw err;
    }
    await activity(ref.id, { type: 'created', text: v.intent === 'call' ? 'Discovery call request from the website' : 'Idea sent from the website', by: 'website' });
    const confirmation = await notify(ref.id, v).catch((err) => {
      logger.error('Inquiry stored but emails failed', { id: ref.id, err: String(err) });
      return false;
    });
    res.json({ status: 'success', id: ref.id, firstName: firstName(v.name), confirmation });
  } catch (err) {
    logger.error('Could not store inquiry', { err: String(err) });
    fail(500, 'Something went wrong on our side.');
  }
});
