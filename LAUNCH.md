# Praxis RPT launch checklist

The public site (this repository) is live on Firebase Hosting at
https://praxis-rpt.web.app. Three things still stand between it and a full
launch, and each can happen on its own:

1. **Production inquiries and scheduling.** Deploy the platform (Rapid-Prototype-App) and point the contact form at it.
2. **The branded domain.** Move praxis-rpt.com from the Squarespace "Coming Soon" page to Firebase Hosting.
3. **Analytics** (optional). Turn on cookie-free analytics.

Until step 1, the contact form opens an email draft to the contact address, and
the call action reads "Request a discovery call". Nothing on the public site
needs to change for that to keep working.

---

## 1. Production inquiries and scheduling

The platform's inquiry work (`recordWebsiteInquiry`, `POST /api/inquiries`, CORS
via `INQUIRY_ALLOWED_ORIGINS`) is on the branch `stage-2-public-inquiries` of
Rapid-Prototype-App. It has been pushed, but it is **not merged and not deployed**.

### Before deploying
- [ ] Review and merge `stage-2-public-inquiries` into the platform's main branch.
- [ ] Create the hosted Supabase project and apply every migration in `supabase/migrations` (`supabase link`, then `supabase db push`). Confirm the `leads` table and its policies exist.
- [ ] Create production accounts and keys: Resend (domain verified), Cal.com (event type for the 30-minute discovery call), and Stripe only if billing goes live at the same time.

### Platform environment variables (names only, set in the host's dashboard)
| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The platform's own public URL (e.g. `https://app.praxis-rpt.com`) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Hosted Supabase |
| `INQUIRY_ALLOWED_ORIGINS` | `https://praxis-rpt.web.app` and, once live, `https://praxis-rpt.com,https://www.praxis-rpt.com` (comma-separated, no trailing slash) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAILS` | Inquiry confirmations and admin alerts |
| `NEXT_PUBLIC_SCHEDULING_URL` | The Cal.com discovery call link |
| `CAL_WEBHOOK_SECRET`, `CAL_API_KEY` | Cal.com webhook signing secret and API key |
| `NEXT_PUBLIC_TIME_ZONE` | Business time zone (IANA name) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limiting on the public endpoint |
| `CRON_SECRET` | Scheduled jobs |
| `ANTHROPIC_API_KEY` | AI features in the engineering workspace |
| Stripe variables | Only if billing goes live (see the platform's `.env.example`) |

### Deployment order
1. Deploy the platform (for example to Vercel) with the variables above.
2. In Cal.com, add a webhook to `https://<platform>/api/webhooks/cal` with the same secret as `CAL_WEBHOOK_SECRET`, for booking created, rescheduled and canceled.
3. Smoke-test the platform on its own (next section) **before** touching the public site.
4. Build the public site with `PUBLIC_CONTACT_ENDPOINT=https://<platform>/api/inquiries` and deploy it (`npm run build && npx firebase-tools deploy --only hosting`). With the endpoint set, the call action reads "Book a discovery call" and the form shows the calendar.

### Smoke tests (use a mailbox you control; never a real customer)
- [ ] `OPTIONS` preflight from the site origin returns the CORS headers. A different origin is refused.
- [ ] Submit "Tell us your idea" from the live site. The lead appears in the engineering workspace, the confirmation email arrives, and the admin alert arrives.
- [ ] Submit the discovery call journey. The calendar appears and a test booking attaches to the lead through the webhook (the lead shows the meeting).
- [ ] Submitting the same form twice does not create a duplicate (the `submissionId` is idempotent).
- [ ] The honeypot and rate limit reject automated submissions.
- [ ] **Delete the test leads and cancel the test booking afterward**, so no test data is left in production.

### Rollback
Rebuild and redeploy the public site **without** `PUBLIC_CONTACT_ENDPOINT`. The form returns to the email draft and "Request a discovery call" at once, whatever state the platform is in. Firebase Hosting can also roll back to the previous release from the console.

---

## 2. The branded domain (praxis-rpt.com)

Today praxis-rpt.com and www resolve to Squarespace (A records 198.185.159.144/145 and 198.49.23.144/145; nameservers at Squarespace). That is why canonical URLs, the sitemap and robots.txt use the Firebase address until the switch.

1. [ ] In the Firebase console (project `praxis-rpt`), go to Hosting, then Add custom domain. Add `praxis-rpt.com`, then `www.praxis-rpt.com` set to redirect to the apex (or the reverse, but choose one).
2. [ ] Firebase shows a **TXT** record for ownership verification and the **A** records (and/or CNAME for www) to use. Copy them exactly from the console; do not reuse addresses from elsewhere.
3. [ ] In Squarespace DNS, add the TXT record. **Remove** the Squarespace A records and the Squarespace `www` CNAME, and add the Firebase records. Leave MX, SPF, DKIM and any Resend records alone, so email keeps working.
4. [ ] Disconnect the "Coming Soon" site from the domain in Squarespace if it keeps re-adding its records.
5. [ ] Wait for Firebase to show the domain as **Connected** and the SSL certificate as issued (minutes to a few hours, occasionally up to 24 hours).
6. [ ] Build with `PUBLIC_SITE_URL=https://praxis-rpt.com` and deploy. Then check that `/robots.txt`, `/sitemap-index.xml`, the canonical tags and `og:image` all use praxis-rpt.com.
7. [ ] Add `https://praxis-rpt.com` and `https://www.praxis-rpt.com` to the platform's `INQUIRY_ALLOWED_ORIGINS`.
8. [ ] In Google Search Console, verify the domain property (DNS TXT) and submit `https://praxis-rpt.com/sitemap-index.xml`. Optionally keep praxis-rpt.web.app as a secondary property to watch the move.
9. [ ] Update links that point at the Firebase address: email signatures, the platform's emails, social profiles.

---

## 3. Analytics (optional)

The site carries a cookie-free, Plausible-compatible integration (`src/lib/analytics.ts`). It is **off** until configured, so no script loads today.

1. [ ] Create the site in Plausible (or a self-hosted instance) under the domain you will measure.
2. [ ] Build with `PUBLIC_ANALYTICS_DOMAIN=<that domain>`, plus `PUBLIC_ANALYTICS_SRC` if you are not using Plausible's hosted script. The privacy policy switches to the analytics wording automatically.
3. [ ] In Plausible, add these goals (custom events): CTA Click, Inquiry Started, Inquiry Submitted, Email Draft Opened, Booking Calendar Shown, Discovery Call Booked, Calculator Used, Demo Opened.

Read them carefully. **Inquiry Submitted** counts only inquiries the platform confirmed it stored. **Email Draft Opened** only means an email draft opened, not that it was sent. **Discovery Call Booked** counts only bookings that Cal.com reported. No names, emails, company names, idea text or booking times are ever sent.

---

## Before you call it launched
- [ ] Owner sign-off on the claims listed in the Stage 8 report (AI provider terms, automated security review, NDA availability and similar).
- [ ] Replace or confirm the contact email address shown site-wide (`src/data/site.ts`).
- [ ] Re-run Lighthouse on the production domain, and watch real-user Core Web Vitals in Search Console once there is traffic.
