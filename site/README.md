# brickmycat.com

Landing page for Brick My Cat: a static site (HTML, CSS, JS, no build step) set up as a
**fake-door demand test**. Every button is live and tracked; actions that aren't built yet
(upload, checkout, gift cards, login) open an early-access sign-up so you can measure interest
without taking money.

```
index.html              the page (metadata, Open Graph and Twitter tags included)
assets/css/site.css     styles; colours and type follow the Brick My Cat design system
assets/js/site.js       analytics, early-access dialog, upload preview, before/after slider
assets/img/             renders, logo, landmark image
shop/                   kit shop: config.json (prices, shipping), shop.js, shop.css
project/                customer project page
admin/                  dashboard: projects work queue, shop tally and funnel
demo/                   the 3D viewer (Demo House): index.html, house.json (model), lego.json (brick build)
assets/fonts/           Bricolage Grotesque, Figtree, JetBrains Mono (self-hosted, OFL)
favicon.*, icon-*.png, apple-touch-icon.png, site.webmanifest, og-image.png, twitter-card.png
TRACKING.md             every analytics event and what it tells you
```

## Caching (important when you change CSS or JS)

CSS and JS links carry a version stamp (`site.js?v=3dccd272`). After editing any CSS or JS, run
`python3 scripts/version-assets.py` before committing, otherwise visitors may keep the old file for up to an hour.
Images and video are cached for a week: give a changed image or video a new file name.

## Deploy (Cloudflare Pages via GitHub Actions)

`.github/workflows/deploy-site.yml` publishes this folder to the Cloudflare Pages project
**brickmycat** on every push to `main`; pull requests get their own preview URL.

One-time setup:
1. **Cloudflare → Workers & Pages → Create → Pages → Upload assets**, name the project `brickmycat`
   (or let the first workflow run create it).
2. **Cloudflare → My Profile → API Tokens → Create token → Custom token** with
   *Account → Cloudflare Pages → Edit*. Copy the token.
3. Copy your **Account ID** (Workers & Pages overview, right-hand side).
4. **GitHub → repo → Settings → Secrets and variables → Actions → New repository secret**:
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
5. **Actions → Deploy site to Cloudflare Pages → Run workflow** (or push to `main`).
6. **Pages project → Custom domains → Set up a domain** → `brickmycat.com`, then `www.brickmycat.com`.
   If the domain's nameservers point at Cloudflare, the DNS records are added for you; otherwise add the
   `CNAME` it shows at your registrar.

`_headers` sets caching and security headers. Add `www.brickmycat.com` as a second custom domain (or a Cloudflare redirect rule from www to the bare domain).

## Analytics

Google Analytics 4 is installed in `index.html` (Measurement ID `G-RSCH9P73X0`),
served first-party through Google tag gateway on Cloudflare. Every click and form submission is sent as
an event; see `TRACKING.md` for the event list and the GA4 admin setup. `site.js` also forwards events to
Plausible or PostHog if you add either. Add `?debug=analytics` to the URL to see events in the console.

## Contact form

The Contact section posts to **contact@brickmycat.com** through FormSubmit (formsubmit.co, free, no account).
The first message sent from the live site triggers an "Activate form" email to that inbox: click the
link once and every later message is delivered (subject "Website enquiry: <topic> (<name>)", Reply-To
set to the sender). After activating, you can swap the address in `CONTACT_ENDPOINT` (site.js) for the
random alias FormSubmit gives you, so the address isn't in the page source. A hidden honeypot field
filters simple bots. If sending fails, the form tells visitors to email the address directly.

## Shop

`/shop/` sells the Demo House as a Complete kit or a Parts pack: editable priced parts list, cart,
Australia Post shipping and checkout. Settings are in `shop/config.json`:
- **Part prices** are estimates from a per-stud formula (not live BrickLink data). Replace them before taking payment.
- **Kit fees** (`kits.*.fee`, `books`), spares %, packaging weight.
- **Shipping**: Australia Post flat rates from 1 July 2026, up to 5 kg per parcel; heavier orders split into parcels.

Payments aren't live. "Pay" saves the attempted purchase to the site's database, then offers to
reserve the order. To go live, replace `startPayment()` in `shop/shop.js` with a Stripe Checkout
session created by a Pages Function.

## Backend (/api) and admin dashboard (/admin/)

`functions/` (repo root) holds Cloudflare Pages Functions, deployed with the site by the same workflow.
Storage: D1 database bound as `DB` (tables are created automatically) and an R2 bucket bound as `UPLOADS`.

**Concierge projects** (see `CONCIERGE.md` for the day-to-day runbook):

| Endpoint | Does |
| --- | --- |
| `POST /api/projects` | customer details + file list → project id and private key |
| `PUT /api/projects/:id/upload?n=&k=` | one uploaded file (≤ 50 MB; ≤ 25 files, 300 MB per project) → R2 |
| `POST /api/projects/:id/submit` | marks the project received; emails the customer their link and you an alert (if Resend is set up) |
| `GET /api/projects/:id?k=` | the customer's project page data |
| `GET /api/projects/:id/files/:name?k=` | our outputs (lego.json, previews, PDFs) for the customer page and 3D viewer |
| `POST /api/projects/:id/order` | "Order my kit" → attempted purchase; "Reserve" → reserved |
| `GET /api/admin/projects`, `GET/PATCH/DELETE /api/admin/projects/:id`, `PUT/DELETE /api/admin/projects/:id/output`, `GET /api/admin/file` | admin work queue (Bearer ADMIN_TOKEN) |

Pages: `/project/?id=&k=` (customer status page), `/model/?id=&k=` (brick-only 3D viewer, served by the
demo viewer via `_redirects`), `/admin/` (Projects tab + Shop and funnel tab).

**Shop and analytics**: `POST /api/attempt`, `POST /api/reserve`, `POST /api/e`, `GET /api/admin/stats`, `GET /api/health`.

**Settings in the Pages project** (Settings → Variables and secrets / Bindings):
| Name | Type | Needed for |
| --- | --- | --- |
| `DB` | D1 binding | everything |
| `UPLOADS` | R2 binding | uploads and outputs |
| `ADMIN_TOKEN` | secret | /admin/ |
| `RESEND_API_KEY` | secret | emails (optional; without it the site falls back to a FormSubmit alert to contact@ and you send customer links yourself) |
| `MAIL_FROM` | variable | e.g. `Brick My Cat <hello@brickmycat.com>` |
| `NOTIFY_EMAIL` | variable | where new-project alerts go (default contact@brickmycat.com) |

Local testing from the repo root:
`npx wrangler pages dev site --d1 DB=local --r2 UPLOADS=local --binding ADMIN_TOKEN=test`

## Collect the sign-ups

The early-access form calls `submitWaitlist()` in `assets/js/site.js`, which currently does nothing with the
email. Point it at a form service or table (Formspree, a Supabase table, Mailchimp/ConvertKit) before you
drive traffic to the page.

## Still to fill in
- Prices: every `$[PRICE]` in the pricing section, and the ABN in the footer.
- Legal pages are at `/privacy/` and `/terms/`. Replace `[ABN]` there too, name your payment provider in the privacy policy before sales open, and have a lawyer review both.
- Social handles in the footer, once registered.
