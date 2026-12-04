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
| `plans.ts` | The four engagements: positioning, prices, inclusions, capacity, how partnership capacity works. Prices must match the platform's `src/config/pricing.ts` |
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
company optional) and a **discovery call** (`/contact?intent=call`). Both post
JSON to the platform's public endpoint, `POST /api/inquiries` in the
Rapid-Prototype-App, which stores them as ordinary leads in the engineering
workspace (marked as an idea or a call request), sends the existing emails and
returns the Cal.com booking link for the call journey. There is no separate
inquiry store in this repo.

Copy `.env.example` to `.env` and set `PUBLIC_CONTACT_ENDPOINT` to that
endpoint; on the platform, add this site's origin to `INQUIRY_ALLOWED_ORIGINS`.
Without the endpoint the form prepares an email to `contact@praxis-rpt.com`
instead, and every call CTA reads "Request a discovery call" rather than
"Book". Values are baked in at build time, so rebuild after changing them.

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

## Client login

Not linked from the site yet (by design, until the portal is built). `/portal`
exists as a placeholder page (marked `noindex`) for when it is. The future portal/team app can replace that route or
live on its own subdomain; `robots.txt` already excludes `/portal`, `/team`
and `/p/`.
