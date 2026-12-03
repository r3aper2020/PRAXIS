/**
 * Contact form endpoint for praxis-rpt.com.
 *
 * Optional: the static site works without this. When deployed, set
 * PUBLIC_CONTACT_ENDPOINT=/api/contact in the site's .env, add the rewrite
 * shown in README.md to firebase.json, and rebuild/redeploy hosting.
 *
 * Stores each inquiry in Firestore (collection "leads"), applies a honeypot
 * and a per-IP rate limit, and leaves a "mail" document that the Firebase
 * "Trigger Email" extension can send as the visitor's confirmation.
 */
import { onRequest } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

initializeApp();
const db = getFirestore();

const ALLOWED_ORIGINS = ['https://praxis-rpt.com', 'https://www.praxis-rpt.com'];
const REQUIRED = ['firstName', 'lastName', 'email', 'jobTitle', 'company', 'interest', 'concept', 'budget', 'timeframe'];
const MAX_PER_HOUR = 5;

const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export const contact = onRequest({ region: 'us-central1', cors: ALLOWED_ORIGINS, maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body || {};

  // Honeypot: real visitors never see this field
  if (clean(body.company_fax)) return res.status(200).json({ ok: true });

  for (const k of REQUIRED) {
    if (!clean(body[k])) return res.status(400).json({ error: `Missing ${k}` });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean(body.email))) return res.status(400).json({ error: 'Invalid email' });
  if (clean(body.concept, 5000).length < 30) return res.status(400).json({ error: 'Concept too short' });
  if (body.consent !== true) return res.status(400).json({ error: 'Consent required' });

  // Per-IP rate limit (sliding hour)
  const ip = (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim() || 'unknown';
  const since = Timestamp.fromMillis(Date.now() - 60 * 60 * 1000);
  const recent = await db.collection('leads').where('ip', '==', ip).where('createdAt', '>', since).count().get();
  if (recent.data().count >= MAX_PER_HOUR) return res.status(429).json({ error: 'Too many requests' });

  const lead = {
    firstName: clean(body.firstName, 100),
    lastName: clean(body.lastName, 100),
    email: clean(body.email, 200).toLowerCase(),
    jobTitle: clean(body.jobTitle, 150),
    company: clean(body.company, 150),
    website: clean(body.website, 200),
    interest: clean(body.interest, 40),
    concept: clean(body.concept, 5000),
    budget: clean(body.budget, 40),
    timeframe: clean(body.timeframe, 40),
    project: clean(body.project, 60),
    page: clean(body.page, 300),
    ip,
    userAgent: clean(req.headers['user-agent'], 300),
    status: 'submitted',
    createdAt: FieldValue.serverTimestamp(),
  };
  const ref = await db.collection('leads').add(lead);

  // Confirmation email via the "Trigger Email" extension (collection "mail"), if installed.
  await db.collection('mail').add({
    to: lead.email,
    message: {
      subject: 'We have your idea — Praxis RPT',
      text: `Hi ${lead.firstName},\n\nThank you for sending your idea to Praxis RPT. We will reply within one business day with a plan to approve, or a question or two first.\n\nNothing is charged until you sign off on written requirements.\n\n— Praxis RPT\ncontact@praxis-rpt.com`,
    },
    leadId: ref.id,
  }).catch(() => {});

  return res.status(200).json({ ok: true, id: ref.id });
});
