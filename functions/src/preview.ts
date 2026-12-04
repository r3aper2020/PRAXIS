/** Writes preview HTML of every email to ./email-previews (local only, not deployed). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { alertEmail, digestEmail, personalEmail, renderHtml, renderText, visitorEmail, type InquiryEmailInput } from './templates.js';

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
const personal = personalEmail({ body: 'Hi Ada,\n\nThanks for sending over your idea. Two quick questions before we scope it:\n1. Who reviews designs today?\n2. Roughly how many a month?\n\nTalk soon. Details are on https://praxis-rpt.com/how-it-works.', senderName: 'Michael Williams', bookingUrl: 'https://cal.com/mike-williams-cbhhtu/30min?name=Ada+Lovelace&email=ada%40example.com' }, brand);
writeFileSync('email-previews/personal.html', renderHtml(personal, brand));
const now = new Date();
const digest = digestEmail([
  { id: 'a', name: 'Alan Turing', company: '', status: 'contacted', note: 'Chase for budget', due: new Date(now.getTime() - 2 * 864e5), overdue: true },
  { id: 'b', name: 'Ada Lovelace', company: 'Analytical Engines', status: 'new', note: 'Send scope draft', due: now, overdue: false },
], brand, 'America/New_York');
writeFileSync('email-previews/digest.html', renderHtml(digest.content, brand));
console.log('wrote email-previews/', digest.subject);
