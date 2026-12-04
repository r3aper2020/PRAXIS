# Praxis RPT launch checklist

The public site (this repository) is live on Firebase Hosting at
https://praxis-rpt.web.app. Three things still stand between it and a full
launch, and each can happen on its own:

1. **Inquiries and booking.** Turn on the backend in `functions/` and the admin page.
2. **The branded domain.** Move praxis-rpt.com from the Squarespace "Coming Soon" page to Firebase Hosting.
3. **Analytics** (optional). Turn on cookie-free analytics.

Until step 1 is live, ideas open an email draft and calls are booked straight
in Cal.com (with `PUBLIC_CAL_LINK` set) without being recorded anywhere.

---

## 1. Inquiries, booking and the admin page

Everything runs in the `praxis-rpt` Firebase project (Blaze plan): Firestore
stores inquiries, two Cloud Functions receive them (`/api/inquiry`) and Cal.com
bookings (`/api/cal-webhook`), Resend sends the emails, and `/admin` is the
private inbox.

### Owner steps (accounts and consoles)
- [ ] Confirm the project is on the **Blaze** plan (Firebase console, Usage and billing), and add a budget alert (for example $5 a month) in Google Cloud Billing.
- [ ] **Authentication:** Firebase console, Authentication, Get started, Sign-in method, enable **Google**. Under Settings, Authorized domains, keep `praxis-rpt.web.app` and add `praxis-rpt.com` once the domain moves.
- [ ] **Resend:** create an account, add the domain `praxis-rpt.com`, and add the DNS records Resend shows (in Squarespace DNS; leave the Google Workspace MX records alone). Create an API key with sending access only.
- [ ] Decide the sending address (default `Praxis RPT <hello@praxis-rpt.com>`, set as `EMAIL_FROM`) and the reply-to address for visitors (`CONTACT_EMAIL`, default `contact@praxis-rpt.com`; it must be a real mailbox or alias in Google Workspace).
- [ ] Tell us which Google accounts are admins.

### Setup (once)
1. Create the Firestore database (Native mode; the location cannot be changed later):
   `npx firebase-tools firestore:databases:create "(default)" --location=nam5 --project praxis-rpt`
2. Create the web app for the admin page and copy its config into `.env` (`PUBLIC_FIREBASE_*`):
   `npx firebase-tools apps:create WEB "Praxis site" --project praxis-rpt`, then `apps:sdkconfig WEB`.
3. Store the secrets (each command prompts for the value):
   `npx firebase-tools functions:secrets:set RESEND_API_KEY --project praxis-rpt`
   `npx firebase-tools functions:secrets:set CAL_WEBHOOK_SECRET --project praxis-rpt` (a long random string; generate one with `openssl rand -hex 32`).
   Without a Resend key yet, set `RESEND_API_KEY` to `unset`: inquiries are still stored and shown in the admin, only the emails are skipped.
4. Set `PUBLIC_INQUIRY_ENDPOINT=/api/inquiry` in `.env`, build, and deploy everything:
   `npm run build && npx firebase-tools deploy --only hosting,functions,firestore --project praxis-rpt`
5. Add each admin: Firestore, collection `admins`, document id = the Google account's email in lowercase, field `notify` (boolean) `true` to receive alerts.
6. **Cal.com:** Settings, Developer, Webhooks, New: URL `https://praxis-rpt.web.app/api/cal-webhook`, secret = the `CAL_WEBHOOK_SECRET` value, events Booking created, Booking rescheduled and Booking canceled. Use Cal.com's "Ping test" to check it answers.

### Smoke tests (use a mailbox you control; never a real customer)
- [ ] Send "Tell us your idea" on the live site. It appears in `/admin` within seconds; the confirmation and the admin alert arrive.
- [ ] Send the discovery call journey and book a time. The booking appears on that inquiry and its status becomes Call booked. Cancel it in Cal.com and the admin shows it canceled.
- [ ] Sign in to `/admin` with a Google account that is not an admin: it is refused.
- [ ] **Delete the test inquiries in the admin and cancel the test bookings afterward.**

### Rollback
Rebuild and redeploy hosting **without** `PUBLIC_INQUIRY_ENDPOINT`. The form returns to the email draft at once, whatever state the functions are in. Firebase Hosting can also roll back to the previous release from the console.

---

## 2. The branded domain (praxis-rpt.com)

**Connected Dec 4, 2026.** praxis-rpt.com and www (redirecting to it) are custom domains on Firebase Hosting; DNS at Squarespace holds A `@` 199.36.158.100, TXT `@` hosting-site=praxis-rpt and CNAME `www` praxis-rpt.web.app, alongside the Google Workspace and Resend records. The steps below are kept for reference.

Today praxis-rpt.com and www resolve to Squarespace (A records 198.185.159.144/145 and 198.49.23.144/145; nameservers at Squarespace). That is why canonical URLs, the sitemap and robots.txt use the Firebase address until the switch.

1. [ ] In the Firebase console (project `praxis-rpt`), go to Hosting, then Add custom domain. Add `praxis-rpt.com`, then `www.praxis-rpt.com` set to redirect to the apex (or the reverse, but choose one).
2. [ ] Firebase shows a **TXT** record for ownership verification and the **A** records (and/or CNAME for www) to use. Copy them exactly from the console; do not reuse addresses from elsewhere.
3. [ ] In Squarespace DNS, add the TXT record. **Remove** the Squarespace A records and the Squarespace `www` CNAME, and add the Firebase records. Leave MX, SPF, DKIM and any Resend records alone, so email keeps working.
4. [ ] Disconnect the "Coming Soon" site from the domain in Squarespace if it keeps re-adding its records.
5. [ ] Wait for Firebase to show the domain as **Connected** and the SSL certificate as issued (minutes to a few hours, occasionally up to 24 hours).
6. [ ] Build with `PUBLIC_SITE_URL=https://praxis-rpt.com` and deploy. Then check that `/robots.txt`, `/sitemap-index.xml`, the canonical tags and `og:image` all use praxis-rpt.com.
7. [ ] In Google Search Console, verify the domain property (DNS TXT) and submit `https://praxis-rpt.com/sitemap-index.xml`. Optionally keep praxis-rpt.web.app as a secondary property to watch the move.
8. [ ] Update links that point at the Firebase address: email signatures, social profiles, the Cal.com webhook URL, and `SITE_URL` in `functions/.env.praxis-rpt` (used for the admin link in alert emails). Add `praxis-rpt.com` to Firebase Authentication's authorized domains.

---

## 3. Analytics (optional)

The site carries a cookie-free, Plausible-compatible integration (`src/lib/analytics.ts`). It is **off** until configured, so no script loads today.

1. [ ] Create the site in Plausible (or a self-hosted instance) under the domain you will measure.
2. [ ] Build with `PUBLIC_ANALYTICS_DOMAIN=<that domain>`, plus `PUBLIC_ANALYTICS_SRC` if you are not using Plausible's hosted script. The privacy policy switches to the analytics wording automatically.
3. [ ] In Plausible, add these goals (custom events): CTA Click, Inquiry Started, Inquiry Submitted, Email Draft Opened, Booking Calendar Shown, Discovery Call Booked, Calculator Used, Demo Opened.

Read them carefully. **Inquiry Submitted** counts only inquiries the server confirmed it stored. **Email Draft Opened** only means an email draft opened, not that it was sent. **Discovery Call Booked** counts only bookings that Cal.com reported. No names, emails, company names, idea text or booking times are ever sent.

---

## Before you call it launched
- [ ] Owner sign-off on the claims listed in the Stage 8 report (AI provider terms, automated security review, NDA availability and similar).
- [ ] Replace or confirm the contact email address shown site-wide (`src/data/site.ts`).
- [ ] Re-run Lighthouse on the production domain, and watch real-user Core Web Vitals in Search Console once there is traffic.
