/** Writes preview HTML of every email to ./email-previews (local only, not deployed). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { alertEmail, renderHtml, renderText, visitorEmail, type InquiryEmailInput } from './templates.js';

const brand = { siteUrl: process.env.SITE_URL ?? 'https://praxis-rpt.web.app', contactEmail: 'contact@praxis-rpt.com' };
const base: InquiryEmailInput = {
  id: 'preview-id',
  intent: 'idea',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: 'Analytical Engines Ltd',
  message: 'We track engine designs in spreadsheets and email. We would like one place where the team can review, comment on and approve each design before it goes to the workshop.',
  firstName: 'Ada',
  sourceRows: [['Showcase project', 'Operations Request Manager'], ['Interested in', 'Innovation Partner']],
};
const call = { ...base, intent: 'call' as const, message: 'A tool for scheduling field engineers.' };
mkdirSync('email-previews', { recursive: true });
for (const [name, e] of [
  ['visitor-idea', visitorEmail(base, brand)],
  ['visitor-call', visitorEmail(call, brand)],
  ['alert-idea', alertEmail(base, brand)],
  ['alert-call', alertEmail(call, brand)],
] as const) {
  writeFileSync(`email-previews/${name}.html`, renderHtml(e.content, brand));
  writeFileSync(`email-previews/${name}.txt`, `Subject: ${e.subject}\n\n${renderText(e.content, brand)}`);
}
console.log('wrote email-previews/');
