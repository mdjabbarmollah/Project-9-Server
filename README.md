# MentorLagbe API (server)

## Purpose

Express + MongoDB backend for the MentorLagbe tutoring marketplace. It provides
BetterAuth email/password authentication, JWT exchange, tuition listings with
search/filter/pagination, student applications and bookmarks, tutor and admin
workflows, Stripe Pro-plan checkout, and ImgBB-backed image uploads.

## Repository URLs

- Frontend client: https://github.com/mdjabbarmollah/Project-9-Client
- Backend server: https://github.com/mdjabbarmollah/Project-9-Server

## Getting started

- `npm install`
- Copy `.env.example` to `.env` and supply your own values. Never commit `.env`.
- `npm run seed` — creates/updates the demo users, resets `tuitions`,
  `applications` and demo bookmarks, and adds a sample paid payment record if
  none exists.
- `npm run dev` (nodemon) or `npm start` to run the API.
- `npm run smoke` to run the API smoke checks. Set `SMOKE_BASE_URL` if the API is
  not on `http://localhost:5000`.

Demo accounts are created by the seed script (tutor `rahim@mentorlagbe.com`,
student `sadia@mentorlagbe.com`, admin `admin@mentorlagbe.com`). The shared demo
password for all of them is `Password123` (also printed by `npm run seed`).

Clients sign in via BetterAuth, call `POST /api/jwt` with the session cookie to
receive a JWT, and then send that JWT as `Authorization: Bearer <token>`.

## Endpoints

Roles are enforced by the JWT middleware in `src/middlewares`. "Any" means any
authenticated role; "public" needs no token.

| Method | Path | Required role | Purpose |
| --- | --- | --- | --- |
| POST | `/api/jwt` | BetterAuth session cookie | Exchange a signed-in session for an application JWT |
| GET | `/api/users/me` | Any | Get the signed-in user's own profile |
| PATCH | `/api/users/profile` | Any | Update the signed-in user's name/phone/bio/image |
| GET | `/api/users/bookmarks` | Student | List the student's saved tuitions |
| POST | `/api/users/bookmarks/:tuitionId` | Student | Bookmark a tuition (free plan limited to 5) |
| DELETE | `/api/users/bookmarks/:tuitionId` | Student | Remove a bookmark |
| GET | `/api/tuitions` | Public | List approved, active tuitions with search/filter/pagination |
| GET | `/api/tuitions/featured` | Public | Latest six approved tuitions for the home page |
| GET | `/api/tuitions/mine` | Tutor | List the tutor's own tuitions (all approval states) |
| GET | `/api/tuitions/:id` | Public | Tuition detail including the tutor profile |
| POST | `/api/tuitions` | Tutor | Create a tuition (pending admin approval; free plan limited to 2) |
| PATCH | `/api/tuitions/:id` | Tutor | Edit the tutor's own tuition |
| PATCH | `/api/tuitions/:id/toggle` | Tutor | Toggle a tuition active/closed |
| DELETE | `/api/tuitions/:id` | Tutor | Delete the tutor's own tuition and its applications |
| POST | `/api/applications` | Student | Apply to an approved tuition (one application per tuition) |
| GET | `/api/applications/my` | Student | List the student's own applications |
| DELETE | `/api/applications/:id` | Student | Cancel a pending application |
| GET | `/api/applications/received` | Tutor | List applicants for the tutor's tuitions (optionally `?tuitionId=`) |
| PATCH | `/api/applications/:id/status` | Tutor | Accept or reject a received application |
| GET | `/api/admin/stats` | Admin | Dashboard counts and paid revenue total |
| GET | `/api/admin/users` | Admin | List all users |
| PATCH | `/api/admin/users/:id/role` | Admin | Change a user's role |
| GET | `/api/admin/tuitions` | Admin | List all tuitions (optionally `?status=pending`) |
| PATCH | `/api/admin/tuitions/:id/approval` | Admin | Approve or reject a tuition |
| GET | `/api/admin/transactions` | Admin | List all payment records |
| POST | `/api/upload/image` | Any | Upload an image to ImgBB and return its URL |
| POST | `/api/payments/checkout` | Student or tutor | Create a Stripe Checkout session for a Pro plan |
| POST | `/api/payments/verify` | Student or tutor | Verify a Checkout session by ID and activate the plan |
| POST | `/api/payments/webhook` | Stripe signature (no JWT) | Stripe webhook receiver, registered in `index.js` |

BetterAuth itself exposes the usual `/api/auth/*` endpoints, notably
`POST /api/auth/sign-up/email` and `POST /api/auth/sign-in/email`.

## Environment variables

Only names and purposes are listed here; see `.env.example` for the placeholder
template.

| Variable | Purpose |
| --- | --- |
| `PORT` | Port the Express app listens on (defaults to 5000) |
| `MONGODB_URI` | MongoDB connection string used by `connectDB()` |
| `DB_NAME` | MongoDB database name used by the app |
| `BETTER_AUTH_SECRET` | Secret for BetterAuth session signing/encryption |
| `BETTER_AUTH_URL` | Public API origin used by BetterAuth for cookies/redirects |
| `CLIENT_URL` | Primary frontend origin allowed by CORS and trusted by BetterAuth |
| `CLIENT_URLS` | Additional allowed frontend origins for multi-client deployments |
| `JWT_SECRET` | Secret used to sign application JWTs issued by `/api/jwt` |
| `STRIPE_SECRET_KEY` | Stripe secret API key for Checkout/retrieval calls |
| `STRIPE_WEBHOOK_SECRET` | Signing secret used to verify Stripe webhook events |
| `IMGBB_API_KEY` | ImgBB API key used by the image upload endpoint |
| `NODE_ENV` | Runtime mode (`development` or `production`) |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth client ID; enables social login with the secret below |
| `GOOGLE_CLIENT_SECRET` | Optional Google OAuth client secret; both Google keys are required |
| `SMOKE_BASE_URL` | Optional base URL override for `npm run smoke` (test only) |

## Packages used

| Package | Purpose |
| --- | --- |
| `better-auth` | Email/password + optional Google sign-in, MongoDB adapter and sessions |
| `cors` | Allow-list CORS for the frontend origins |
| `dotenv` | Load secrets from the untracked `.env` file |
| `express` | HTTP API server and route mounting |
| `jsonwebtoken` | Sign/verify the application JWTs issued by `/api/jwt` |
| `mongodb` | Native driver for the four application collections |
| `multer` | In-memory image upload handling before ImgBB upload |
| `stripe` | Checkout Sessions, retrieval and webhook signature verification |
| `nodemon` | Dev-only auto-restart while editing source files |

## Database collections

The four application collections are:

- `users` — BetterAuth user records plus app fields (`role`, `plan`, `phone`,
  `bio`, `bookmarks`)
- `tuitions` — tuition posts with approval status and active flag
- `applications` — student applications and their status
- `payments` — Stripe Pro-plan payment records

BetterAuth's MongoDB adapter may also create `session`, `account`, and
`verification` collections. These are managed by BetterAuth, not by the app.

Run `npm run seed` to populate demo data. It resets `tuitions`,
`applications` and the demo users' bookmarks, but leaves existing `payments`
untouched.

## Payment flow

- `POST /api/payments/checkout` creates a **subscription-mode** Stripe Checkout
  session. The client sends no amount: the server reads the signed-in user's
  role from the database and uses 1500 cents for a tutor and 1000 cents for a
  student, both USD per month.
- `POST /api/payments/verify` is called by the success page with the Checkout
  session id. It checks the session belongs to the signed-in user and calls the
  same fulfillment function as the webhook.
- Fulfillment inserts exactly one `payments` document per session using
  `$setOnInsert` on `stripeSessionId`, then sets `users.plan` to `pro`. Repeating
  the verify call does not create a second record.
- Prices are fixed in `src/routes/paymentRoutes.js` and must not be changed by
  the client.

## Stripe webhook notes

- The endpoint is `POST /api/payments/webhook`.
- It must receive the **raw request body**, so `index.js` mounts
  `express.raw({ type: 'application/json' })` on this route before
  `express.json()`.
- The handler verifies the `stripe-signature` header with
  `STRIPE_WEBHOOK_SECRET` via `stripe.webhooks.constructEvent()`; invalid
  signatures return HTTP 400.
- The handled event is `checkout.session.completed`, which calls the same
  fulfillment path as `/api/payments/verify`: it records the payment and sets
  the user's plan to `pro`. Replayed sessions are ignored via `$setOnInsert`.
- For local development, forward webhooks from Stripe CLI to this endpoint and
  use that endpoint's signing secret. The CLI secret is temporary; production
  must use the signing secret of the real endpoint registered in Stripe.
- Example: `stripe listen --events checkout.session.completed --forward-to localhost:5000/api/payments/webhook`,
  then `stripe trigger checkout.session.completed`. A valid signature returns
  HTTP 200.

## Cover upload workflow

- `src/seed/covers.json` maps lowercase subject keys (`math`, `physics`,
  `chemistry`, `biology`, `programming`, `ielts`, `english`) to direct image
  links. Empty values mean the tuition uses the client-side designed fallback.
- **ImgBB must return a direct image link** on `https://i.ibb.co/` or
  `https://i.ibb.co.com/`, ending in `.jpg`, `.jpeg`, `.png` or `.webp`. A page
  link such as `https://ibb.co/xxxx` is not an image and is ignored by the seed.
- An optional `byTitle` object maps an exact tuition title to a direct link.
  It overrides the subject link for that card only; other tuitions of the same
  subject keep the subject-level cover (or the designed fallback).
- You can edit `covers.json` by hand with direct links, or place files named
  `math.jpg`, `physics.jpg`, etc. in `seed-assets/` and run
  `npm run upload-covers`. Each file is uploaded with `IMGBB_API_KEY` and the
  returned direct URL is written to `covers.json`.
- Existing valid links are skipped; pass `-- --force` to re-upload. Image files
  in `seed-assets/` are git-ignored and must never be committed.
- `npm run sync-covers` copies the current `byTitle` links into the existing
  tuition documents without resetting tuitions, applications or payments. Use
  it after editing `covers.json` when you do not want a full `npm run seed`.
- After changing covers, restart the API and client and hard-refresh the browser.

## Deployment notes

- Run on a Node host with `npm ci` and `npm start` (or a process manager such as
  pm2/systemd). Expose `PORT` or keep the default 5000.
- Set all required variables from the table above before starting. In
  particular: `MONGODB_URI`, `DB_NAME`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`,
  `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `IMGBB_API_KEY`
  if image uploads are used.
- Set `CLIENT_URL` to the exact frontend origin (scheme + host + port) and list
  any additional origins in `CLIENT_URLS`. Set `BETTER_AUTH_URL` to the public
  origin of this API so BetterAuth cookies and redirects resolve correctly.
- Set `NODE_ENV=production`.
- For Google login, set both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and
  register `<BETTER_AUTH_URL>/api/auth/callback/google` as an authorized redirect
  URI in Google Cloud. The Google button is always visible on the auth pages;
  the client detects these keys through `/api/auth/google-status` and starts the
  real OAuth flow automatically once they are present. No frontend flag is needed.
- Register `https://<your-api-host>/api/payments/webhook` in the Stripe
  dashboard and configure `STRIPE_WEBHOOK_SECRET` for that endpoint. Keep the
  raw-body middleware order intact behind any proxy or CDN.
- If deployed behind a reverse proxy or load balancer, enable trust proxy in
  `index.js` (for example `app.set('trust proxy', 1)`) so secure cookies and
  client IPs are determined correctly.
- Keep `.env` out of version control; use the host's secret manager or
  environment configuration instead.
