<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# PaLoNex HQ working rules

- Work on the existing `main` branch only. Never create or switch branches. Check `git branch --show-current`, `git rev-parse HEAD`, and `git status` before editing. Preserve all uncommitted work; do not reset, clean, or discard it.
- This is an existing Next.js App Router application. Extend its routes, server services, shared components, PostgreSQL catalog, and Better Auth realms. Read the relevant installed Next.js docs as instructed above before changing Next.js code.
- Keep public and staff authentication separate. Keep authorization, product publication controls, server-side validation, rate limits, origin checks, and enquiry handling in their current server boundaries. Do not create a parallel product catalog or content system.
- Never commit secrets, credentials, connection strings, or personal data. Use ignored local environment files or the approved secret store. `.env.example` contains names and safe placeholders only.
- Do not change Production, database schemas or data, credentials, grants, email worker settings, or Vercel configuration without explicit owner approval. Migrations and database-writing tests require an isolated disposable local database. Do not point tests at development or Production data.
- Require owner review before staging or committing, pushing, merging, or deploying. A passing local build is not release approval.
- Before handing off code, run applicable checks and report commands and exact results. The repository scripts in `package.json` are `npm run lint`, `npm run typecheck` (Next route type generation and TypeScript), `npm run test:unit`, `npm run test:integration`, `npm run build`, and `npm test` (Playwright). `npm run test:integration` and the full browser suite include database writes; run them only with a verified dedicated local fixture. See `TESTING_GUIDE.md` and `.github/workflows/quality.yml`.
- Use Node 24 as declared in `package.json` and `.nvmrc`; install locked dependencies with `npm ci` in a fresh environment. Playwright uses `playwright.config.ts` with desktop and mobile Chromium projects and a local production server on port 3100. If the matching browser cannot be downloaded but system Chromium exists, the config supports a process-only `PLAYWRIGHT_CHROMIUM_EXECUTABLE` override.
- Keep routes under `app/`, shared UI under `components/`, feature code under `features/`, server-only services under `lib/server/`, and numbered SQL migrations under `db/migrations/`. Follow the existing TypeScript, Zod, `pg`, and App Router patterns. Verify claims against source; some older documentation records earlier milestones.
