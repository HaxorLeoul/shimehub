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
instead of a broken page. Couples edit their content (names, date, venue,
welcome message, colors), manage RSVPs (approve, check in, delete) and
moderate the guest book from `/dashboard.html`.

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
