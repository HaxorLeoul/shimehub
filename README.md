# Shimehub — Ethiopian Wedding Website Platform

A production-ready, multi-tenant SaaS: couples sign up, subscribe to a plan
(paid via **Chapa**), and get their own bilingual (English / አማርኛ) wedding
website with RSVP, guest book, countdown, gallery and more. A super-admin
panel manages the Chapa secret key, platform stats, users and payments.

This is now a real Node.js/Express backend with a SQLite database — not a
static/localStorage demo. Real signup, real login (hashed passwords +
server-side sessions), and a real Chapa checkout integration.

## Stack

- **Backend:** Node.js, Express, better-sqlite3 (file-based SQL database — no separate DB server to manage), bcryptjs (password hashing), express-session (auth sessions).
- **Payments:** Chapa (`https://api.chapa.co`) — transaction initialize + verify, plus a webhook endpoint.
- **Frontend:** Plain HTML + Tailwind (CDN) + Alpine.js (CDN) — no build step.

## Project layout

```
server.js              Express app entrypoint
db.js                  SQLite schema + connection (creates shimehub.db on first run)
plans.js                Subscription plan definitions (prices, features)
chapa.js                Chapa API helper (initialize / verify transaction)
middleware.js            requireAuth / requireAdmin guards
routes/
  auth.js                 signup / login / logout / me
  subscription.js          plans, initialize checkout, webhook, verify
  site.js                  public site data + RSVP + guest book, owner content APIs
  admin.js                 platform stats, users, payments, Chapa key settings
public/
  index.html               Marketing landing page + live pricing
  signup.html               Real account creation
  login.html                Real login (couples + admin)
  dashboard.html             Couple's control panel: content editor, RSVPs, guest book, subscribe/upgrade
  site.html                  The public wedding site template, rendered per-couple at /w/:slug
  payment-return.html        Chapa checkout return/confirmation page
  admin.html                 Super-admin panel (Chapa secret key, stats, users, payments)
```

## Running it

```bash
npm install
cp .env.example .env     # then edit SESSION_SECRET to a long random string
npm start                # http://localhost:3000
```

The SQLite database file `shimehub.db` is created automatically on first run,
with all tables and a **default admin account**:

- Email: `admin@shimehub.et`
- Password: `shime2026admin`

**Log in at `/admin.html` and change this password immediately** (see
"Changing the admin password" below — there's no self-service UI for it yet
by design, to avoid a second unguarded surface; do it via one command).

## Adding clients from the admin panel

You don't have to wait for a couple to self-sign-up. In `/admin.html` → **Clients**,
click **Add client** to create an account directly: email, an optional temporary
password (auto-generated if left blank), couple names, and optionally activate a
plan immediately for 1 year. The temporary password is shown once — copy and send
it to the client. From the same table you can edit a client's plan/status, extend
their subscription by a year, reset their password, or delete their account.

## Setting up Chapa (real payments)

1. Create a Chapa merchant account at https://dashboard.chapa.co and grab your **Secret Key** (starts with `CHASECK_TEST-` for test mode, or `CHASECK-` for live).
2. Log in to `/admin.html` with the admin account above.
3. Go to **Payment Settings** and paste the secret key in. It's stored server-side in the database (`settings` table) and is never sent to the browser — the dashboard only ever shows a masked preview.
4. In your Chapa dashboard, set your webhook/callback URL to:
   `https://YOUR-DOMAIN/api/subscription/webhook`
5. That's it — the pricing page, signup flow, and dashboard "Subscribe" buttons will now create real Chapa checkout sessions.

Until a key is saved, the app tells the user checkout isn't configured yet
instead of failing silently — no fake/mock payments are ever marked successful.

## Pricing

Defined in `plans.js`, prices in ETB, one-time purchase covering 1 year of
hosting:

| Plan | Price | Highlights |
|---|---|---|
| Essential | 5,000 ETB | Bilingual site, up to 150 guests, RSVP + guest book |
| Premium | 9,000 ETB | + gallery, QR check-in, up to 400 guests, custom colors |
| Deluxe | 15,000 ETB | + unlimited guests, custom domain, registry, onboarding call |

Edit `plans.js` to change prices, names, or features — the landing page,
signup flow and dashboard all read from this one file.

## How the money flow works

1. A logged-in couple clicks a plan → `POST /api/subscription/initialize`.
2. The server calls Chapa's `/transaction/initialize` with the amount, the couple's email, and a unique `tx_ref`, and stores a `pending` row in the `payments` table.
3. The couple is redirected to Chapa's hosted checkout (`checkout_url`).
4. After paying, Chapa redirects back to `/payment-return.html`, which calls `GET /api/subscription/verify/:tx_ref`. The server verifies the transaction directly with Chapa's `/transaction/verify` endpoint (never trusts the redirect alone) before activating the plan.
5. Chapa also calls `POST /api/subscription/webhook` server-to-server as a backup confirmation path, in case the couple closes the tab before returning.
6. On a verified success, the plan is marked `active` on the user and expires in 1 year; their site at `/w/:slug` goes live.

## Multi-tenant wedding sites

Every couple gets a unique slug (from their couple names, de-duplicated) and
their site is served at `/w/their-slug`. The site only renders once their
plan is `active` — otherwise visitors see a friendly "not available" message
instead of a broken page.

Every new couple — whether they sign up themselves or are created from the
admin panel — starts with a **full sample site already filled in**: family
line, welcome message, a 3-entry Our Story timeline, a 4-event schedule
(Melse, Serege Gebeya, Church Ceremony, Reception), a registry with 3 funds,
wedding colors, and a starter photo gallery. Couples edit or replace every
piece of this from `/dashboard.html`:

- **Basics** — names, family line, date, venue, welcome message, RSVP deadline, colors
- **Our Story** — add/remove timeline moments (year, title, text)
- **Schedule** — add/remove events (day, time, title, description, location)
- **Registry & Dress** — wedding colors (color picker) and registry funds (bank + account)
- **Gallery** — photo URLs with categories, filterable by guests on the public site
- **RSVPs** and **Guest Book** — same as before (approve, check in, delete, moderate)

All of this content lives in the `site_content` table as a mix of plain
columns and JSON columns (`story_items`, `schedule_items`, `registry_items`,
`dress_colors`, `gallery_images`), served to the public site via
`GET /api/site/public/:slug` and edited via `GET`/`PUT /api/site/content`.
`db.js` migrates existing databases automatically on startup — no manual
`ALTER TABLE` needed when you deploy this update over an older database.

## Production-readiness notes

- Sessions are httpOnly cookies; the app already sets `secure` when
  `NODE_ENV=production`, so make sure you're behind HTTPS.
- Add rate limiting (`express-rate-limit`) on `/api/auth/login`,
  `/api/auth/signup`, and `POST /api/site/public/:slug/rsvp` /
  `/guestbook` before taking public traffic — these are unauthenticated
  write endpoints.
- Consider basic input length limits / sanitization on the free-text RSVP,
  guest book, and content-editor fields if you expect adversarial input.
- Back up `shimehub.db` regularly (it's a single file — `cp shimehub.db
  shimehub.db.bak` is enough for a small deployment; WAL mode means also
  copying the `-wal`/`-shm` files or running `PRAGMA wal_checkpoint` first).
- The default admin password (`shime2026admin`) must be changed before
  going live — see "Changing the admin password" below.

## Security notes for going further

- Sessions are httpOnly cookies; set `NODE_ENV=production` behind HTTPS so the `secure` cookie flag applies.
- Add rate limiting (e.g. `express-rate-limit`) on `/api/auth/login` and `/api/auth/signup` before taking real public traffic.
- Consider email verification and a "forgot password" flow — not included yet to keep the first production cut lean; happy to add next.
- The default admin password must be changed. Quickest way: stop the server, then run
  `node -e "require('better-sqlite3')('shimehub.db').prepare(\"UPDATE users SET password_hash=? WHERE role='admin'\").run(require('bcryptjs').hashSync('YOUR-NEW-PASSWORD',10))"`

## Deploying

Any Node-capable host works (Render, Railway, Fly.io, a VPS with PM2 +
Nginx, etc.) — this needs a real Node process, not a static host, because
the Chapa secret key and RSVP/guest-book data live server-side. Point the
platform's start command at `npm start` and set the environment variables
from `.env.example`.

## Keeping data on Render free (no disk)

Render's free plan wipes the disk on every deploy and restart. Shimehub therefore
backs up `shimehub.db` to S3-compatible storage (Cloudflare R2, Backblaze B2, AWS S3...):

- On boot, if there is no local database, the latest backup is downloaded first.
  If a backup exists but can't be read, the server refuses to start rather than
  begin empty and overwrite good data.
- About 8 seconds after any change (signup, RSVP, guest book, payment...) a
  consistent snapshot is uploaded. A 5-minute timer retries failures and the
  app also uploads on shutdown.
- Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` in Render → Environment.
- Logged-in sessions are kept in memory, so everyone has to sign in again after a restart. Data is not affected.

## v2 updates
- Wedding page is fully bilingual: every text a couple writes (names, welcome, venue, story, schedule, hotels, registry, colours) has an Amharic field in the dashboard (dashed box). Guests switching to አማርኛ see the Amharic text, falling back to English where a field is empty. Stored in the new `translations` column (auto-migrated) and in the item JSON.
- New glass UI layer on the wedding page, dashboard and admin: OKLCH colour tokens derived from each couple's own colours, frosted glass cards and header, 44–48px touch targets, focus rings, reduced-motion support.

## v3 updates
- Admin overview: 6-month revenue chart, new couples (30 days), guests attending/declined, guest book total, pending payments, and a list of subscriptions expiring within 14 days with one-tap renewal email.
- Admin clients: live search (name, email, site), status filter, CSV export. Payments: CSV export.
- Landing, login, signup and payment-return pages share the glass + OKLCH layer (public/glass.css).

## v4 updates
- Admin > Clients > "Edit details": the admin fills in or edits a couple's full wedding content (every tab, English + Amharic) without needing their password.
- Admin > Clients > "Details link": creates a private link like https://your-domain/details/Xk3...; the couple fills in their details with no login.
  Links last 7–60 days, only the newest link per client works, and the page is marked noindex with no referrer. Share by Copy, WhatsApp, Telegram or Email with a ready-written message.
- Set PUBLIC_URL (e.g. https://shimehub.et) in .env so links always use your real domain.

## v5 updates
- Page builder tab (dashboard, admin edit mode and client link): show/hide and reorder the 9 wedding-page sections with a live preview; saved to the new `layout` column (auto-migrated).
- Where to stay: pick from a list of Addis Ababa hotels to fill name/address/map, or type any map address; live Google map preview under each hotel.
- Venue: "Use the venue name", "I'm at the venue: use my location" (GPS), and a live map preview.
- Full admin control: admin edit mode now includes the couple's RSVPs (check-in, delete) and guest book (delete), plus a View site link.

## v6 updates
- Admin overview rebuilt (fixes charts squeezed inside the stat cards): quick actions, 4 KPI cards with sub-stats,
  revenue chart, subscription-status donut, new-couples chart, at-a-glance list (incl. Chapa connection),
  recent activity feed, top wedding sites by RSVPs, and subscriptions expiring in 14 days.

## Automatic English ⇄ Amharic translation

When a client (or you, from the admin) presses **Save**, anything written in only one language is translated into the other with Google Translate:
names, venue, welcome message, RSVP deadline, story, schedule, hotels (name, address, price, description), registry, wedding colours and gallery categories.
Amharic typed into an English box is detected and moved across. Amharic you edit by hand is never overwritten; auto-generated Amharic is refreshed when the English changes.
Older sites are filled in the first time a guest opens them.

Set `GOOGLE_TRANSLATE_API_KEY` (Google Cloud → Cloud Translation API) for the official, reliable service. Without it the app uses the free public endpoint, which works but can be rate-limited.
