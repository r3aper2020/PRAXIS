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
| `plans.ts` | The four offerings, prices, inclusions, partnership terms |
| `showcase.ts` | The eight showcase projects (images in `src/assets/showcase/`) |
| `faq.ts` | The 21 FAQ questions, grouped |
| `steps.ts` | How It Works steps, portal statuses |
| `methodology.ts`, `about.ts` | Methodology topics and About principles |

Pages are in `src/pages/`; shared blocks in `src/components/`.

The social share image is `public/og.png` (1200×630); icons and the manifest
are in `public/` too.

## Environment

Copy `.env.example` to `.env`:

- `PUBLIC_CONTACT_ENDPOINT` — URL the contact form POSTs JSON to. Leave empty and
  the form falls back to opening a pre-filled email to `contact@praxis-rpt.com`.
- `PUBLIC_BOOKING_URL` — Cal.com / Calendly embed URL shown after an idea is
  sent. Leave empty to hide the calendar.

Values are baked in at build time, so rebuild after changing them.

## Deploy to Firebase Hosting

One-time setup:

```bash
firebase login
firebase use --add        # pick (or create) the Firebase project
```

Then on every release:

```bash
npm run build
firebase deploy --only hosting
```

`firebase.json` serves `dist/` with clean URLs (`/services`, not
`/services.html`), long-lived caching for hashed assets and basic security
headers. Astro's `404.html` is picked up automatically.

### Optional: contact form backend (Cloud Function)

`functions/` contains a small HTTPS function that stores inquiries in Firestore
(`leads`), rate-limits by IP, drops honeypot submissions, and queues a
confirmation email for the Firebase "Trigger Email" extension. It needs the
Blaze plan.

1. `cd functions && npm install`
2. Add the rewrite to `firebase.json` under `hosting`:
   ```json
   "rewrites": [{ "source": "/api/contact", "function": { "functionId": "contact", "region": "us-central1" } }]
   ```
3. Set `PUBLIC_CONTACT_ENDPOINT=/api/contact` in `.env`, rebuild.
4. `firebase deploy --only functions,firestore:rules,hosting`

## Client login

Not linked from the site yet (by design, until the portal is built). `/portal`
exists as a placeholder page (marked `noindex`) for when it is. The future portal/team app can replace that route or
live on its own subdomain; `robots.txt` already excludes `/portal`, `/team`
and `/p/`.
