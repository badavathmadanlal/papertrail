# PaperTrail Ops

Document-processing operations dashboard, 9 am triage queue, audit-logged workflow transitions, and customer-safe status lookup built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma ORM, and PostgreSQL.

## Quickstart & Tests

Configure `DATABASE_URL` in `.env` (see `.env.example`), then run:

```bash
npm install
npx prisma db push && npm run db:seed
npm run dev
```

To run the unit tests and production checks:

```bash
npm test && npx tsc --noEmit && npm run build
```

## Choices Made Where Rules / Data Were Unclear

- **Pinned simulated "today" (`APP_TODAY`)**: Defaults to `"2027-01-11"` (Monday 11 January 2027) in `src/lib/config.ts` and `.env.example` so SLA calculations, triage scores, and tests stay deterministic regardless of wall-clock date.
- **UTC midnight date parsing**: All `YYYY-MM-DD` strings are parsed as `YYYY-MM-DDT00:00:00.000Z` via `parseUTCDate()` to eliminate local-timezone drift across servers and developer machines.
- **Email normalization**: `prisma/seed.ts` normalizes emails with `trim().toLowerCase()` (fixing trailing spaces/mixed case like `PT-1003`: `"Mei.Tanaka@Example.com "`). `POST /api/status` also performs trimmed, case-insensitive matching.
- **Legacy missing hold reason (`PT-1009`)**: When an `ON_HOLD` order imports with `holdReason: null`, the seed script stores `"Reason not recorded (legacy import)"` (`LEGACY_MISSING_HOLD_REASON`) and logs a note on the `IMPORTED` audit entry rather than silently dropping the state.
- **Duplicate detection (`PT-1007` & `PT-1008`)**: Orders sharing the same normalized `(email, service, receivedOn)` are flagged with `possibleDuplicate: true` on both records so ops staff see a warning banner without auto-deleting potentially valid orders.
- **Working-day SLA counting**: Monday–Friday only (public holidays intentionally ignored). Day 1 is strictly the first working day after `receivedOn`.

## Part 2: 9 am Top 10 Triage

`rankOpenOrders()` excludes `DELIVERED` orders and ranks open work with a transparent additive score:

- **Base urgency**: Late (`+100` plus `+15` per overdue working day), due today (`+80`), or at risk in 1–2 working days (`+50`).
- **Customer deadline**: `neededBy` within 3 working days or past (`+40`).
- **Stage aging**: `daysInStage >= 3` working days (`+20`).
- **Hold adjustment**: `ON_HOLD` gets `-25` so blocked items do not crowd out actionable work—unless the hold reason is missing/legacy or it is overdue > 3 working days, which removes the penalty and tags it **`Unblock / Escalate`**.

**Where it picks badly:** Two genuine duplicates (`PT-1007` and `PT-1008`) both consume Top 10 slots because duplicates are flagged rather than grouped, pushing down a unique order. A quick `ISSUED` handoff also scores the same as a stalled `SUBMITTED` order if aging and due delta match.

**What to ask the ops lead next:** Should `possibleDuplicate` pairs collapse into one review item? Are external-agency waits (`SUBMITTED`) weighted differently from internal steps (`RECEIVED` / `DOCS_CHECKED`)? Should public holidays and business hours factor into SLA deadlines?

## New Tool Learned (Prisma ORM)

I learned Prisma by modeling `Order` and `AuditLog` relations directly in `prisma/schema.prisma`, writing an idempotent `upsert` seed script, and wrapping state transitions inside `prisma.$transaction` with a global-cached `PrismaClient` singleton for Next.js hot reload.

**One thing that confused me:** npm's latest `prisma` package is now v8 (and `@prisma/client` v7), which changed datasource configuration and expects driver adapters rather than `url = env("DATABASE_URL")` directly in `schema.prisma`. Pinning both `prisma` and `@prisma/client` to v6 kept the schema and client clean with zero extra adapter packages. I also clarified the difference between `prisma generate` (regenerates TypeScript client types only, no DB needed) and `prisma db push` (syncs schema to a live Postgres database on deploy).

## How AI Was Used

- **What Antigravity built:** Scaffolded the standalone Next.js project at `C:\Projects\papertrail`, authored `prisma/schema.prisma`, `prisma/seed.ts`, pure domain modules (`dates.ts`, `transitions.ts`, `triage.ts`), the four API routes with Zod validation, all four UI pages with Tailwind CSS/Lucide icons, `render.yaml`, and `tests/rules.test.ts`.
- **What I checked & verified:** Ran `npx prisma validate`, `npx prisma generate`, smoke-tested scoring math against all 12 records in `data/orders.json`, and verified `npx tsc --noEmit`, `npm test`, and `npm run build` pass without a live PostgreSQL connection.
- **What changed during verification:**
  - Pinned Prisma to `^6.19.3` after catching that npm `latest` resolved to Prisma v8/v7.
  - Next.js `16.5.3` enables `cacheComponents: true` by default, which rejected `export const dynamic = "force-dynamic"` and required `<Suspense>` boundaries around `usePathname()` (`Navbar.tsx`) and `useParams()` (`/orders/[reference]/page.tsx`).

## What Is Unfinished, Next Steps & Time Spent

- **Unfinished / not yet wired:**
  - No authentication or role-based access control on internal ops routes (`/`, `/triage`, `/orders/[reference]`, `/api/orders*`).
  - No order creation, editing, cancellation, or duplicate-merge workflow in the UI.
  - Live PostgreSQL seeding and end-to-end API/UI tests against a real database were not run in this environment (Render Blueprint is ready for first deploy).
  - Public holiday calendar is not yet modeled in `src/lib/dates.ts`.
- **Next steps:**
  1. Deploy via `render.yaml` (or local Postgres) and run a smoke pass through `POST /api/orders/[reference]/transition` and `POST /api/status`.
  2. Add authentication (e.g., Auth.js or SSO) and derive the audit `actor` from the signed-in user.
  3. Add Prisma migrations (`prisma migrate dev`) and Playwright E2E coverage.
- **Time spent:** ~1–1.5 hours across scaffolding, domain logic, API routes, UI, tests, and build verification (AI-assisted build with manual review).
