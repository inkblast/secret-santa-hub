# Secret Santa Hub

A small, mobile-first site for a company Secret Santa: join, get drawn, unwrap your giftee privately, vote on the party, RSVP. Built for 20 to 200 people, used for about a month, then archived.

Stack: Next.js 15 (App Router, TypeScript strict), PostgreSQL + Prisma, sign-in with organizer-issued one-time codes (database sessions in an httpOnly cookie), Tailwind CSS, zod, vitest, Playwright.

## Privacy: read this first

- The draw runs **on the server**. Each person's giftee is returned only to that signed-in person (`POST /api/me/giftee`, rate limited, `no-store`). No endpoint, admin or not, returns the assignment list, and the organizer UI never shows who has whom.
- Assignments are written once (draw), deleted once (reset) and read only by `giverParticipantId = current participant`. Prisma logging is off, request bodies and giftee lookups are never logged, and giftee ids never appear in URLs.
- **Limitation:** in the default mode the draw is server-side, so **anyone with direct database access (or the hosting account) could read the `Assignment` table.** Turn on the optional end-to-end encrypted draw (see below) to remove this.
- Draft form text is kept in component state only: never in URLs or local storage.

## Local setup

```bash
npm install
cp .env.example .env            # then edit; see the table below
createdb secret_santa_dev       # or point DATABASE_URL at any Postgres
npx prisma migrate deploy
npm run db:seed                 # creates the event row and two default options
npm run dev
```

Sign in at `/login` with the organizer code from `ORGANIZER_CODES` (the default in `.env` is `dev-organizer-code`). Then open the **Organizer** tab, paste names into **Invite people**, and use the personal codes it shows.

## How sign-in works

- **Organizer:** signs in with a code from the `ORGANIZER_CODES` environment variable (`Name=code`, comma-separated, each at least 8 characters). Organizer codes are reusable. Removing an entry revokes that organizer on the next request.
- **Everyone else:** the organizer pastes names into **Invite people** and gets one personal code per person (like `K7M2P-9XQ4T`). Send each person only their own code in chat. The code works **once**: signing in uses it up and starts a 30-day session.
- **Another device:** a signed-in person can make their own one-time code under "Sign in on another device". The organizer never sees it.
- **Lost access:** the organizer can issue a **new code**. That replaces the old code and signs the person out on every device.
- Codes are stored only as SHA-256 hashes and are shown once. Sessions are random tokens in an httpOnly, SameSite cookie (`__Host-` prefixed and Secure in production), stored hashed. Failed sign-ins are limited to 20 per 15 minutes per IP.
- **Privacy caveat:** whoever creates or reissues a code could use it to sign in as that person and unwrap their giftee. Reissuing signs the real person out, so it is noticeable, but not impossible. If that matters for your group, turn on the encrypted draw: the giftee then also needs the person's passphrase.

### Environment variables

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `ORGANIZER_CODES` | Organizer sign-in codes, `Name=code,Name2=code2`. Use long random codes. |
| `NEXT_PUBLIC_SITE_URL` | Public site URL, no trailing slash (used in the announcement text and origin checks) |
| `NEXT_PUBLIC_E2E_DRAW` | Optional. `true` turns on the end-to-end encrypted draw (below). Default `false`. |

`.env.example` holds placeholders only. Never commit `.env`.

## Deploy to Vercel

1. Create a Postgres database (Neon or Supabase free tier) and copy its connection string.
2. Push this folder to a Git repository and import it in Vercel.
3. Add the environment variables above for the Production environment.
4. Set the **Build Command** to `npm run vercel-build` (runs `prisma generate`, `prisma migrate deploy`, `next build`).
5. Deploy, then seed once from your machine against the production database:
   `DATABASE_URL="<production url>" npm run db:seed`
   (If you skip this, the app creates the event row and default options on first use.)
6. Sign in with your organizer code, open the **Organizer** tab, set the title, date, time, budget and message, invite people, and send each person their code with the announcement.

## Tests

```bash
npm test            # vitest: draw, dates, authorisation, privacy, validation, rate limits (uses DB secret_santa_test)
npm run test:e2e    # Playwright: 4 users sign in, join, vote, draw, unwrap, reset; run twice, server draw (:3100) and encrypted draw (:3101), DB secret_santa_test
npm run build
```

Create the test database once (`createdb secret_santa_test`, then `DATABASE_URL=... npx prisma migrate deploy`); set `TEST_DATABASE_URL` to use another one. Tests truncate that database.

## Design decisions

- **Draw algorithm:** secure Fisher-Yates (`crypto.randomInt`), then a ring: each person gives to the next, the last to the first. With constraints (excluded pairs, avoid same team) it re-shuffles up to 1000 times until every edge of the ring is allowed, so the result is **still a single cycle**. That is stricter than a plain derangement, so rarely a feasible rule set can fail; the message tells the organizer to loosen the rules. Excluded pairs apply in both directions. People with an empty team are never treated as same-team.
- The draw runs in one transaction that locks the event row (`SELECT ... FOR UPDATE`), so two organizers drawing at once end with one success and one clean "already happened".
- **Progress strip:** open is step 1, drawn is step 3, and on or after the exchange date is step 4 (the day itself counts as Party day).
- **Roles:** organizer status is re-checked against `ORGANIZER_CODES` on every request.
- **Admin data:** food needs and draw rules reach the browser only inside `admin` in `/api/state`, and only for organizers. `GET /api/calendar` serves the `.ics` file.
- **Deviations from the spec:** a `RateLimit` table (fixed-window counters in Postgres, since in-memory limits do not work across serverless instances); string columns plus `CHECK` constraints instead of Prisma enums; Postgres is used locally too (no SQLite); email magic links were replaced by organizer-issued one-time codes with small custom cookie sessions (Auth.js removed); default budget text is `LKR 3,000` (editable); calendar events last 2 hours.
- **CSRF:** SameSite cookies plus an Origin / Fetch-Metadata check on every mutating route, in addition to the framework's server-action origin check.

## Optional: end-to-end encrypted draw

Set `NEXT_PUBLIC_E2E_DRAW="true"` (and rebuild, since it is a public variable) **before anyone joins**.

- **Joining:** the browser creates an RSA-OAEP 2048 / SHA-256 key pair. The public key (JWK) is stored on the participant row. The private key is encrypted in the browser with AES-GCM under a key derived from the person's passphrase (PBKDF2-SHA-256, 600,000 iterations) and the blob is stored, so it works on any device. The server never sees the passphrase or the private key.
- **Draw:** the organizer's browser computes the ring (same algorithm and rules as above), encrypts each receiver's participant id with the giver's public key, and uploads only the ciphertexts to `POST /api/admin/draw/e2e`. The `Assignment` table then holds a ciphertext and a **null** receiver, so the database cannot say who has whom. The plain server draw is refused in this mode.
- **Unwrap:** the participant enters their passphrase, the browser decrypts the private key, then the ciphertext, then asks `POST /api/me/giftee/card` for that person's gift fields.

Trade-offs, plainly:
- **Forgotten passphrase:** it cannot be recovered. The organizer resets the draw, the person sets a new passphrase ("Set my passphrase" on My Santa, available only while sign-up is open), and the organizer draws again.
- **Organizer's browser:** it knows the pairing in memory while the draw runs. It is never shown or stored, but the organizer could in principle inspect their own browser.
- **Gift fields:** the server cannot tell whether the id sent to the card endpoint is really the caller's giftee, so in this mode any signed-in participant who knows a participant id could read that person's wishlist fields. It still reveals nothing about assignments. Food needs are never returned.
- **Server operator:** with logging off, the database holds no pairings, but someone who instruments live traffic could still see which card a person requests. The mode defends the stored data, not a hostile operator watching requests.
- **The draw is not validated server-side:** the server checks that every participant is covered exactly once but cannot check the ring, because it cannot read the ciphertexts.
- People who joined before the mode was turned on have no keys; the draw button stays disabled and lists them until they set a passphrase.

## Archiving after the event

1. Export anything you want to keep, such as the vote tallies. Do **not** export the `Assignment` table.
2. Delete personal data: `TRUNCATE "Assignment","Vote","Participant","Session","User","RateLimit" CASCADE;`
3. Either delete the Vercel project and the database, or keep the site up as is.
4. Remove `ORGANIZER_CODES` so nobody can sign in.
