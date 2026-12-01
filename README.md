# Amanpulo backend — Supabase client edition

This backend talks to Supabase through `@supabase/supabase-js` and Supabase's HTTPS Data API/RPC. It no longer uses a direct database connection string, the `pg` driver, SQLite, or `better-sqlite3`. Supabase stores the data in PostgreSQL underneath, but you configure a Supabase project URL and API key rather than a PostgreSQL URI.

## Install and run

Use Node.js 20 or newer. Copy `.env.example` to `.env`, fill `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then run:

```sh
npm install
npm run check
npm test
npm start
```

The API listens on the `PORT` supplied by Render (4000 locally).

## Supabase setup

1. In Supabase, open **Project Settings → Data API** (or API settings) and copy the **Project URL** into `SUPABASE_URL`.
2. In **Project Settings → API Keys**, copy the **secret key** (new `sb_secret_...` format) or legacy `service_role` key to `SUPABASE_SERVICE_ROLE_KEY`. Do **not** use the publishable/anon key for this backend. Keep this privileged key only in Render's backend environment; never put it in the frontend or commit it.
3. In Supabase SQL Editor, run the complete `db/postgres.sql` file. It creates the tables and the two RPC functions the backend uses for reservation counts and atomic room-capacity holds.
4. Supabase RLS policies are not a substitute for protecting the backend key. The server client uses its privileged secret/service-role key; keep that value private and restrict access to the Render service.

## Render environment

In the Render backend service's **Environment** settings, set:

- `NODE_ENV=production`
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as above
- `FRONTEND_ORIGIN` to the exact Vercel frontend origin, e.g. `https://your-site.vercel.app`
- `ROOM_UNITS_PER_TYPE=2`
- `BOOKING_PROVIDER=mock`
- Correct `BANK_TRANSFER_*` settings
- A long random `INVENTORY_ADMIN_TOKEN`
- Optional email settings (`RESEND_API_KEY`, `RESEND_FROM`, `CONTACT_NOTIFICATION_EMAIL`)

Do not set `DB_DRIVER`, `DATABASE_URL`, or `SQLITE_PATH`; this build has no such database modes. Let Render supply `PORT`.

## Inventory and payments

The system tracks two website-managed units per room type and atomically prevents overlapping website reservations beyond that capacity. Bookings made outside this website are not synced, so reconcile them separately. `BOOKING_PROVIDER=mock` supplies the 12-room catalog and website-managed inventory; it does not connect to a PMS/CRS. Guests can submit a request and transfer reference, and optionally upload receipt proof. Transfers are manual: the resort must verify payment and reservation availability before confirmation. The account number alone does not process or automatically verify payments.

## Frontend connection

Set the Vercel frontend's `public/amanpulo-api-config.js` to the Render service origin, without `/api` or a trailing slash. Set `FRONTEND_ORIGIN` above to the exact frontend domain. Confirm the Render health route `/api/health`, then test availability, contact, booking hold, and receipt upload.
