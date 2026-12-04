/**
 * Runtime settings. Plain values come from functions/.env.<project> (committed,
 * no secrets); secrets live in Google Secret Manager
 * (`firebase functions:secrets:set NAME`).
 */
import { defineSecret, defineString } from 'firebase-functions/params';

export const SITE_URL = defineString('SITE_URL', { default: 'https://praxis-rpt.com' });
export const EMAIL_FROM = defineString('EMAIL_FROM', { default: 'Praxis RPT <hello@praxis-rpt.com>' });
export const CONTACT_EMAIL = defineString('CONTACT_EMAIL', { default: 'contact@praxis-rpt.com' });
/** Where new-inquiry alerts go (comma-separated). Admins who tick "Email me new inquiries" are added. */
/** The public Cal.com booking link for discovery calls (used for "Book a call" buttons in emails). */
export const CAL_LINK = defineString('CAL_LINK', { default: '' });
export const ALERT_EMAILS = defineString('ALERT_EMAILS', { default: 'contact@praxis-rpt.com' });
/** Origins allowed to send inquiries (comma-separated, no trailing slash). */
export const ALLOWED_ORIGINS = defineString('ALLOWED_ORIGINS', {
  default: 'https://praxis-rpt.web.app,https://praxis-rpt.firebaseapp.com,https://praxis-rpt.com,https://www.praxis-rpt.com',
});

export const RESEND_API_KEY = defineSecret('RESEND_API_KEY');
export const CAL_WEBHOOK_SECRET = defineSecret('CAL_WEBHOOK_SECRET');
/** Cal.com API key (cal_...), used to cancel a booking when its inquiry is deleted. */
export const CAL_API_KEY = defineSecret('CAL_API_KEY');
/** Anthropic API key, used to draft discovery questions with Claude. */
export const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
/** Signing secret of the Resend "email.received" webhook (functions/src/received.ts). */
export const RESEND_WEBHOOK_SECRET = defineSecret('RESEND_WEBHOOK_SECRET');

export const emulated = process.env.FUNCTIONS_EMULATOR === 'true';
