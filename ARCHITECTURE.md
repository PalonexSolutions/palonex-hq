# PaLoNex HQ architecture

This is the implemented structure observed in the current checkout. `PROJECT_ARCHITECTURE.md` holds additional design history and proposed integration ideas; proposals there are not evidence of deployed services.

## Application and presentation

- Next.js 16 App Router, React 19 and TypeScript (`package.json`). `app/layout.tsx` supplies the site header, skip link, main landmark, footer, metadata base, and theme initialization. `app/design-tokens.css`, `app/globals.css`, `app/home.css`, and shared styles define the public visual system. `components/site.tsx` contains shared shell and page-introduction components; `components/navigation-link.tsx` handles active public navigation.
- Public company routes include `/`, `/about`, `/contact`, `/labs`, `/opportunities`, `/products`, and `/products/[slug]`. `next.config.ts` redirects `/palolabs` to `/labs`. `app/insights/`, `app/tools/`, `app/internhub/`, and `app/connect/` contain additional public and account-related routes. Admin pages live in `app/admin/`.
- `features/` groups product schemas and views, enquiries, Insights, InternHub, Connect, identity, admin UI, and browser-local tools. Interactive forms and tools use client components; database-backed pages obtain data on the server. `public/brand/` contains the existing brand assets.
- `app/robots.ts` and `app/sitemap.ts` generate crawler instructions and sitemap entries. `lib/public-metadata.ts` builds shared public metadata. Product metadata and detail rendering consult the published catalog, including lifecycle and publication state.

## Server and data

- Node route handlers are under `app/api/`. They cover enquiries, public identity, account notifications, InternHub, Connect, admin resources, internal mail workers, and health checks. `lib/server/http.ts` centralizes HTTP handling; feature schemas use Zod for validation.
- Server-only services live under `lib/server/`. `database.ts` creates a reusable `pg` pool for runtime queries and a separate operator pool. `deployment.ts` validates origin, runtime versus operator URLs, stage, Neon host pinning, pooled connection use, and TLS parameters. Authenticated mutations retain server-side permission and ownership checks.
- The catalog is PostgreSQL-backed through `lib/server/products.ts`, with `features/products/schema.ts` defining statuses and input validation. The homepage, `/products`, product detail pages, and sitemap consume public catalog reads. Publication is separate from lifecycle; existing seven seed products are concepts. Admin product routes and services retain editing and destination-approval controls.
- `features/enquiries/form.tsx` and `app/api/enquiries/route.ts` share the public form pipeline. The API issues a signed submission token, checks origin and validation, and calls `lib/server/enquiries.ts` for persistence and rate limits. Admin enquiry APIs require staff authorization. Mail jobs and worker services are separate from public reads.
- Better Auth powers separate public and staff realms in `lib/server/identity-auth.ts` and `lib/server/admin-auth.ts`. Protected `/account`, `/admin`, InternHub and Connect surfaces use server-side session, capability, and resource checks. Public identity never grants staff rights.
- Numbered SQL files `db/migrations/001_*.sql` through `015_*.sql` are the checked-in schema history. `db/migrate.ts` verifies names and SHA-256 checksums, applies pending migrations under an advisory lock, and supports `status` and transactional `dry-run`. `db/ops/grants.sql` and `verify-grants.sql` manage and verify privilege separation. Migrations are operator commands, not build steps.

## Operations and validation

- Node 24, npm lockfile, and scripts are defined in `package.json`; `.nvmrc` records the local version. `playwright.config.ts` starts a local production server on port 3100 and defines desktop Chrome and Pixel 7 Chromium projects. `tests/unit/`, `tests/integration/`, and `tests/*.spec.ts` cover unit, PostgreSQL integration, and browser paths. The full integration and browser suites can write to their dedicated local fixture.
- `.github/workflows/quality.yml` installs dependencies, runs lint/typecheck/unit/build, provisions PostgreSQL 17 test fixtures and migrations, then runs integration, registration endpoint, and browser suites with generated test secrets. Local checks must establish equivalent isolation before database-writing tests.
- Vercel is the documented hosting target. Production uses the GitHub `main` release flow, a restricted pooled Neon runtime endpoint, and a separate direct operator connection for approved migrations. `PRODUCTION_DEPLOYMENT_GUIDE.md`, `PRODUCTION_OPERATIONS_RUNBOOK.md`, and `PRODUCTION_SECURITY_CHECKLIST.md` describe the operator process. No Sprint 1 release is implied by this architecture.
