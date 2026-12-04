/**
 * Validation for inquiries sent by the website's contact form. Pure functions,
 * so they can be tested without Firebase. Limits match the form in
 * src/components/ContactForm.tsx; the form checks first, this is the authority.
 */

export type Intent = 'idea' | 'call';

export interface InquiryInput {
  intent: Intent;
  name: string;
  email: string;
  company: string;
  message: string;
  /** Where on the site they came from. Short fixed labels only. */
  source: { project?: string; useCase?: string; interest?: string };
}

export type Parsed =
  | { ok: true; value: InquiryInput; submissionId: string | null; bot: boolean }
  | { ok: false; fieldErrors: Record<string, string> };

export const LIMITS = { name: 120, email: 254, company: 160, message: 4000, minIdea: 20 } as const;
const SLUG = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** A person cannot fill in the form faster than this (ms between page load and send). */
const MIN_FILL_MS = 2500;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
// Strip control characters other than line breaks and tabs.
const clean = (v: unknown) => str(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
const slug = (v: unknown) => {
  const s = str(v).trim();
  return SLUG.test(s) ? s : undefined;
};

export function parseInquiry(body: unknown, now = Date.now()): Parsed {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const intent: Intent = b.intent === 'call' ? 'call' : 'idea';
  const name = clean(b.name);
  const email = clean(b.email).toLowerCase();
  const company = clean(b.company);
  const message = clean(b.message);

  const e: Record<string, string> = {};
  if (!name) e.name = 'Please tell us your name.';
  else if (name.length > LIMITS.name) e.name = `Please keep your name under ${LIMITS.name} characters.`;
  if (!EMAIL.test(email) || email.length > LIMITS.email) e.email = 'Please enter a valid email address.';
  if (company.length > LIMITS.company) e.company = `Please keep the company name under ${LIMITS.company} characters.`;
  if (intent === 'idea' && message.length < LIMITS.minIdea) e.message = `A few more words, please: at least ${LIMITS.minIdea} characters.`;
  if (message.length > LIMITS.message) e.message = 'Please keep it under 4,000 characters.';
  if (b.consent !== true) e.consent = 'Please agree so that we can reply to you.';
  if (Object.keys(e).length) return { ok: false, fieldErrors: e };

  // A filled hidden field, or a form sent within moments of loading, is a robot.
  const renderedAt = typeof b.renderedAt === 'number' ? b.renderedAt : 0;
  const bot = str(b.website).length > 0 || (renderedAt > 0 && now - renderedAt < MIN_FILL_MS);
  const submissionId = UUID.test(str(b.submissionId)) ? str(b.submissionId).toLowerCase() : null;

  const source: InquiryInput['source'] = {};
  const project = slug(b.project);
  const useCase = slug(b.useCase);
  const interest = slug(b.interest);
  if (project) source.project = project;
  if (useCase) source.useCase = useCase;
  if (interest) source.interest = interest;

  return { ok: true, value: { intent, name, email, company, message, source }, submissionId, bot };
}

/** First name for greetings. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
