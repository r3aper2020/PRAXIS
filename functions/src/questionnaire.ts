/**
 * The client questionnaire: a private link (praxis-rpt.com/q/<token>) where a
 * client answers their pre-call discovery questions.
 *
 * - ensureQuestionnaire: creates (or reuses) the link for an inquiry. Called
 *   by sendLeadEmail when an admin includes the link in an email.
 * - questionnaire (GET /api/questionnaire?t=..., POST /api/questionnaire):
 *   shows only that inquiry's unanswered "before the call" questions and only
 *   writes answers to them. The token is unguessable (24 random bytes) and
 *   is looked up through a server-only collection; nothing else is readable.
 *   Links are temporary: each works for LINK_DAYS after it was last sent or
 *   copied, then shows an "expired" message until it is sent again.
 * - questionnaireLink (callable, admins only): the link, for copying into an
 *   email the admin writes elsewhere.
 */
import { randomBytes } from 'node:crypto';
import { HttpsError, onCall, onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { ALERT_EMAILS, CONTACT_EMAIL, EMAIL_FROM, RESEND_API_KEY, SITE_URL } from './config.js';
import { sendMail } from './email.js';
import { originAllowed, withinRateLimit } from './guard.js';
import { activity, alertRecipients, firestore, inquiries } from './store.js';
import { answersReceivedEmail, renderHtml, renderText } from './templates.js';
import type { StoredQuestion } from './discovery.js';

const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;
const MAX_ANSWER = 3000;
/** How long a link works after it was last sent or copied. */
export const LINK_DAYS = 30;

export const questionnaireUrl = (token: string) => `${SITE_URL.value().replace(/\/+$/, '')}/q/${token}`;

/**
 * The questionnaire link token for an inquiry: created on first use, reused
 * after that, and (re)opened for another LINK_DAYS each time it is sent or copied.
 */
export async function ensureQuestionnaire(inquiryId: string, now = Date.now()): Promise<string> {
  const ref = inquiries().doc(inquiryId);
  const snap = await ref.get();
  const existing = snap.data()?.questionnaire?.token as string | undefined;
  const expiresAt = Timestamp.fromMillis(now + LINK_DAYS * 86_400_000);
  const batch = firestore().batch();
  if (existing && TOKEN.test(existing)) {
    batch.set(firestore().collection('questionnaires').doc(existing), { inquiryId, expiresAt }, { merge: true });
    batch.update(ref, { 'questionnaire.expiresAt': expiresAt });
    await batch.commit();
    return existing;
  }
  const token = randomBytes(24).toString('base64url');
  batch.set(firestore().collection('questionnaires').doc(token), { inquiryId, createdAt: FieldValue.serverTimestamp(), expiresAt });
  batch.update(ref, { questionnaire: { token, createdAt: FieldValue.serverTimestamp(), expiresAt } });
  await batch.commit();
  return token;
}

/** Whether a link has run out. Links made before expiry existed count as open. */
export const linkExpired = (expiresAt: Timestamp | undefined, now = Date.now()) => !!expiresAt && expiresAt.toMillis() <= now;

/** Questions the client may see: pre-call ones not already answered by the team. */
export const visibleTo = (questions: StoredQuestion[]) =>
  questions.filter((q) => q.timing === 'before' && q.kind !== 'idea' && !(q.answered && q.answeredBy !== 'client'));

async function resolve(token: string) {
  if (!TOKEN.test(token)) return null;
  const link = await firestore().collection('questionnaires').doc(token).get();
  const inquiryId = link.data()?.inquiryId as string | undefined;
  if (!inquiryId) return null;
  const snap = await inquiries().doc(inquiryId).get();
  if (!snap.exists) return null;
  // The inquiry's copy is the one that counts (an old token stops when a new one is made).
  const data = snap.data() as Record<string, any>;
  if (data.questionnaire?.token !== token) return null;
  return { inquiryId, data, expired: linkExpired(data.questionnaire?.expiresAt as Timestamp | undefined) };
}

export const questionnaire = onRequest({ secrets: [RESEND_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  const fail = (code: number, message: string, reason?: string) => {
    res.status(code).json({ status: 'error', message, ...(reason ? { reason } : {}) });
  };
  const EXPIRED = 'This link has expired. Reply to our email and we will send you a fresh one.';

  try {
    if (req.method === 'GET') {
      const found = await resolve(String(req.query.t ?? ''));
      if (!found) return fail(404, 'This link is not valid any more.');
      if (found.expired) return fail(410, EXPIRED, 'expired');
      const { data } = found;
      const questions = visibleTo((data.discovery?.questions ?? []) as StoredQuestion[]);
      res.json({
        status: 'ok',
        firstName: String(data.name ?? '').split(/\s+/)[0],
        company: data.company ?? '',
        submittedAt: data.questionnaire?.submittedAt ? (data.questionnaire.submittedAt as Timestamp).toDate().toISOString() : null,
        questions: questions.map((q) => ({ id: q.id, question: q.question, answer: q.answeredBy === 'client' ? q.answer : '' })),
      });
      return;
    }

    if (req.method !== 'POST') return fail(405, 'Method not allowed.');
    if (!originAllowed(req.get('origin'))) return fail(403, 'Please use the link from your email.');
    if ((req.rawBody?.length ?? 0) > 64 * 1024) return fail(413, 'That is too long to send.');
    if (!(await withinRateLimit(req.ip ?? 'unknown', 'questionnaire'))) return fail(429, 'Too many attempts. Please try again later.');

    const body = (req.body ?? {}) as { token?: unknown; answers?: unknown };
    const found = await resolve(String(body.token ?? ''));
    if (!found) return fail(404, 'This link is not valid any more.');
    if (found.expired) return fail(410, EXPIRED, 'expired');
    const answers = body.answers && typeof body.answers === 'object' ? (body.answers as Record<string, unknown>) : {};

    const ref = inquiries().doc(found.inquiryId);
    const saved: { question: string; answer: string }[] = [];
    await firestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const questions = ((snap.data()?.discovery?.questions ?? []) as StoredQuestion[]).slice();
      const allowed = new Set(visibleTo(questions).map((q) => q.id));
      for (const [n, q] of questions.entries()) {
        if (!allowed.has(q.id)) continue;
        const raw = answers[q.id];
        const text = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim().slice(0, MAX_ANSWER) : '';
        if (!text) continue;
        questions[n] = { ...q, answer: text, answered: true, answeredBy: 'client' };
        saved.push({ question: q.question, answer: text });
      }
      if (!saved.length) return;
      tx.update(ref, {
        'discovery.questions': questions,
        'questionnaire.submittedAt': FieldValue.serverTimestamp(),
        'questionnaire.answers': saved.length,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    if (!saved.length) return fail(400, 'Please answer at least one question.');

    const name = String(found.data.name ?? 'The client');
    await activity(found.inquiryId, {
      type: 'answers',
      text: `${name.split(/\s+/)[0]} answered ${saved.length} question${saved.length === 1 ? '' : 's'} through the questions link`,
      by: 'client',
    });

    const brand = { siteUrl: SITE_URL.value(), contactEmail: CONTACT_EMAIL.value() };
    const { subject, content } = answersReceivedEmail(
      { id: found.inquiryId, name, company: String(found.data.company ?? ''), firstName: name.split(/\s+/)[0], answers: saved },
      brand,
    );
    const to = await alertRecipients(ALERT_EMAILS.value()).catch(() => [] as string[]);
    if (to.length) {
      await sendMail(RESEND_API_KEY.value().trim(), EMAIL_FROM.value(), { to, replyTo: found.data.email, subject, text: renderText(content, brand), html: renderHtml(content, brand) }).catch(
        (err) => logger.error('Answers alert failed', { err: String(err) }),
      );
    }
    res.json({ status: 'ok', saved: saved.length });
  } catch (err) {
    logger.error('Questionnaire failed', { err: String(err) });
    fail(500, 'Something went wrong on our side. Please try again.');
  }
});

export const questionnaireLink = onCall({ maxInstances: 3 }, async (req) => {
  const token = req.auth?.token;
  const email = typeof token?.email === 'string' ? token.email.toLowerCase() : '';
  if (!token || !email || token.email_verified !== true) throw new HttpsError('unauthenticated', 'Please sign in.');
  if (!(await firestore().collection('admins').doc(email).get()).exists) throw new HttpsError('permission-denied', 'This account is not an admin.');
  const inquiryId = typeof req.data?.inquiryId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(req.data.inquiryId) ? req.data.inquiryId : '';
  if (!inquiryId || !(await inquiries().doc(inquiryId).get()).exists) throw new HttpsError('not-found', 'That inquiry no longer exists.');
  return { url: questionnaireUrl(await ensureQuestionnaire(inquiryId)) };
});
