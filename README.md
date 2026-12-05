# Praxis RPT — public website

Static marketing site for [praxis-rpt.com](https://praxis-rpt.com), built with
[Astro](https://astro.build) + Tailwind CSS, with React islands for the pricing
calculator and the contact form, and a Three.js particle scene on the home page.
Deploys to Firebase Hosting.

## Develop

```bash
nvm use            # Node 24 (see .nvmrc)
npm install
npm run dev        # http://localhost:4321
```

```bash
npm run build      # outputs ./dist
npm run preview    # serve ./dist locally
npm run check      # type-check .astro/.tsx
```

### Home page 3D scene

The particle cloud on the home page (`src/lib/cloud-scene.ts`, used by
`src/components/HomeScene.astro`) runs when WebGL is available and the visitor
has not asked for reduced motion or Save-Data; otherwise a static glow is shown.
Append `?scene=3d` or `?scene=still` to the home URL to force either while
testing. The logo form is sampled from `public/brand/mark.png`; the screenshots
it resolves into are in `public/3d/`.

## Content

All copy that is likely to change lives in `src/data/`:

| File | What it holds |
| --- | --- |
| `site.ts` | Name, tagline, contact email, nav and footer links |
| `plans.ts` | The four engagements: positioning, prices, inclusions, capacity, how partnership capacity works. Prices also feed the pricing calculator and the structured data |
| `showcase.ts` | The eight showcase projects (images in `src/assets/showcase/`) |
| `faq.ts` | The FAQ page's questions, grouped |
| `process.ts` | How It Works: the four steps, Sprint deliverables, client workspace, focused FAQ |
| `methodology.ts` | Methodology topics |
| `company.ts` | About page: narrative, principles, how we differ, customer practices |
| `team.ts` | The people behind Praxis (empty until real, approved profiles are added; the section stays hidden while empty) |
| `useCases.ts` | The Use Cases page's five customer segments |

Pages are in `src/pages/`; shared blocks in `src/components/`.

The social share image is `public/og.png` (1200×630); icons and the manifest
are in `public/` too.

## Contact page and inquiries

`/contact` offers two ways in: **Tell us your idea** (name, email, the idea;
company optional) and a **discovery call** (`/contact?intent=call`).

- Both are sent to `/api/inquiry` (`PUBLIC_INQUIRY_ENDPOINT`), a Cloud Function
  in `functions/` that validates the inquiry, stores it in Firestore and emails
  a confirmation to the visitor and an alert to admins (through Resend).
- The call journey then shows the Cal.com calendar (`PUBLIC_CAL_LINK`, the
  public booking link) with the visitor's details and inquiry id prefilled.
  Cal.com's webhook (`/api/cal-webhook`) attaches each booking, reschedule and
  cancellation to its inquiry.
- Without an endpoint, or if sending fails, the visitor can send the same thing
  as an email draft to `contact@praxis-rpt.com`. Without a Cal.com link, call
  CTAs read "Request a discovery call".

Values are baked in at build time, so rebuild after changing them. Only public
values belong in `.env`; secrets (the Resend API key, the Cal.com webhook
secret) live in Google Secret Manager and are read by the functions.

## Inquiries admin

`/admin` (not linked, noindex, out of the sitemap) is a small CRM. It has three
views over one live feed of inquiries; clicking anything opens that person's
client page:

- **Clients** (the home): everyone who sent an idea or booked a call, grouped by
  email, marked Client once any of their requests is Won (otherwise Lead), with
  filters (Needs attention, Leads, Clients, Closed). Each person has one page
  with three tabs, and a switcher when they have sent more than one request:
  - **Overview**: a clickable stage bar; Next up (an upcoming call, new
    requests, due follow-ups, answers that came in, questions to send); what
    they asked for and where it came from; notes and recent activity; the
    discovery call (join, reschedule, cancel through Cal.com), follow-up date,
    discovery progress and key dates. At the bottom, permanent deletion of the
    person or, when they sent several, of one request (`deleteInquiry`, which
    first cancels an upcoming Cal.com call).
  - **Discovery**: Claude acts as the Praxis RPT Discovery Analyst
    (`functions/src/discovery.ts`, Claude Opus 5.5, `ANTHROPIC_API_KEY`):
    project understanding (confirmed facts only), a readiness status (Needs
    discovery / Needs minor clarification / Ready for scoping), recommended
    assumptions, scope considerations, and questions grouped by category,
    each with a priority (critical / important / optional) and a rationale
    for the team, plus optional "Ideas to make it stronger" for the call.
    It runs when an inquiry arrives (`draftDiscovery`), reassesses on its own
    when the client sends answers (`reassessOnAnswers`), and on "Reassess"
    (`regenerateDiscovery`); a reassessment sees the notes, emails, questions
    and answers so far and builds on them. You can tick off and answer
    questions, and edit, add or remove them; answers, your questions and your
    edits survive a reassessment. Nothing is sent to the client automatically.
  - **Plan**: two steps.
    1. **Statement of work** (`functions/src/plan.ts`): Claude drafts it from
       the client's original idea and their answered questions, written for
       the client: an overview, what the prototype will help them do, who
       can use it, how it works step by step, what's in it (each page and
       what they can do there), the information it will show, look and feel,
       what's included (the standard Sprint deliverables), what's not
       included, a few plain assumptions, and how to sign off. Open questions and build notes sit in a separate "For
       the team" section that is never sent. It drafts on its own when
       discovery reaches "Ready for scoping" (`planWhenReady`), or on
       request with instructions (`draftPlan`). "Send for sign-off" opens
       the email panel with it as editable text; the client replies to
       sign off.
    2. **Build plan** (`functions/src/build.ts`): "Mark signed off" has
       Claude turn the signed-off statement of work into the detailed build
       plan: approach, data model, seed data written as the demo script,
       screens with "done when" checks, build order with hours, what to
       simulate, what not to build, the demo script, an acceptance checklist
       and risks (`buildWhenApproved`, or `draftBuild` on request). Internal
       only; copy or download as Markdown. Revising the statement of work
       clears its sign-off.
    - **Questions link**: "Email them to …" sends an "Answer the questions"
      button to a private page, `/q/<token>` (`src/pages/questionnaire.astro`,
      served by the `questionnaire` function). It shows only the open pre-call
      questions; answers land on the tab and alert `ALERT_EMAILS`. A link works
      for 30 days after it was last sent or copied (`LINK_DAYS`); "Copy link"
      (`questionnaireLink`) reopens it. Tokens live in the server-only
      `questionnaires` collection.
    - **Paste their email reply**: Claude matches a pasted reply to the
      questions (`extractAnswers`, saves nothing); you check and save.
  - **Notes & history**: private notes (as cards; you can edit or delete
    your own) and a day-by-day history with filters (Notes, Emails, Calls,
    Updates). Every email sent shows the buttons it carried and the message;
    stage and follow-up changes are slim one-line entries.
  - **Writing an email**: "Email [name]" (and the quick actions on Overview
    and Discovery) opens a panel over the page, full screen on phones. It
    sends in the branded template (`sendLeadEmail`, from `EMAIL_FROM`,
    replies and a copy to `CONTACT_EMAIL`, optional "Book a call" and
    "Answer the questions" buttons). Quick starts fill it in; admins can
    save their own (`emailTemplates` collection). Closing keeps the draft.
  - **Open in Gmail**: their replies, in contact@'s Gmail searched for their
    address.
- **Pipeline**: the four working stages as columns, with Won and Lost as a slim
  Closed lane; drag cards between them.
- **Calendar**: a month view of when people reached out, discovery calls and
  follow-ups, with a day agenda and the next two weeks.

The `followUpDigest` function emails the alert addresses at 8 AM Eastern on
weekdays when follow-ups are due (nothing is sent otherwise). Each admin's
email sign-off name is `displayName` on their `admins` document, editable from
the composer. Sign-in is with Google; an account is an admin when a
document `admins/{email}` (lowercase email) exists in Firestore. New-inquiry
alerts go to `ALERT_EMAILS` in `functions/.env.praxis-rpt` (contact@praxis-rpt.com),
plus any admin with `notify: true` on their document (the "Also email me new
inquiries" checkbox in the admin header). `firestore.rules` is the real access control:
visitors cannot read or write the database at all.

### Test locally with the emulators

```bash
PUBLIC_INQUIRY_ENDPOINT=/api/inquiry PUBLIC_FIREBASE_EMULATORS=true npm run build
(cd functions && npm install && npm run build && npm test)
npx firebase-tools emulators:start --project demo-praxis-rpt
```

The site is then at http://localhost:5050 and the emulator UI at
http://localhost:4000. The `demo-` project never touches the real one; emails
are logged, not sent (`functions/.secret.local` holds `RESEND_API_KEY=unset`).
Add an admin in the emulator UI (collection `admins`, document id
`admin@example.test`), then use the emulator-only sign-in on `/admin`.

## Site address

`PUBLIC_SITE_URL` (in `.env`) sets the address used by canonical URLs, the
sitemap, `robots.txt` (generated by `src/pages/robots.txt.ts`), social previews
and structured data. It defaults to `https://praxis-rpt.com`, which serves this
site through Firebase Hosting (www redirects to it). `https://praxis-rpt.web.app`
still works but its pages point search engines at praxis-rpt.com.

## Analytics

Cookie-free, Plausible-compatible analytics live in `src/lib/analytics.ts`.
They are off, and no script loads, unless `PUBLIC_ANALYTICS_DOMAIN` is set.
The events are CTA Click, Inquiry Started, Email Draft Opened, Booking Calendar Shown,
Discovery Call Booked (only when Cal.com reports a booking), Calculator Used
and Demo Opened. Never add personal data (names, emails, company names, idea
text) to an event.

Launch steps for the inquiry backend, the branded domain and analytics are in
[LAUNCH.md](LAUNCH.md).

## Deploy to Firebase Hosting

One-time setup:

```bash
firebase login
firebase use --add        # pick (or create) the Firebase project
```

Then on every release:

```bash
npm run build
firebase deploy --only hosting                       # site only
firebase deploy --only hosting,functions,firestore   # when functions/ or the rules change
```

`firebase.json` serves `dist/` with clean URLs (`/services`, not
`/services.html`), long-lived caching for hashed assets and basic security
headers. Astro's `404.html` is picked up automatically.

## Client login

Not linked from the site yet (by design, until the portal is built). `/portal`
exists as a placeholder page (marked `noindex`) for when it is. The future portal/team app can replace that route or
live on its own subdomain; `robots.txt` already excludes `/portal`, `/team`
and `/p/`.
