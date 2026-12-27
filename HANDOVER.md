# PaLoNex HQ account handover

Development is transferring between two separate ChatGPT Plus accounts. The receiving account cannot automatically inherit this account's conversation, Cloud workspace, local files, credentials, or uncommitted changes. Transfer repository access and a verified copy of the workspace separately. Do not include account personal data or secrets in the transfer.

## Repository and preserved state

- GitHub repository: `PalonexSolutions/palonex-hq`. The receiving account needs authorized GitHub access and a Cloud Codex workspace connected to that repository. Verify access before any Git operation.
- Required branch: `main` only; do not create or switch branches. Recorded HEAD: `68a972fa8bda03d1e5b69102f344cd822e90b013`.
- At this handover, Sprint 1 is **uncommitted**: 18 modified tracked files and five untracked files, with nothing staged. All 23 were hash checked before and after documentation work. A fresh GitHub checkout of the recorded HEAD will **not** contain Sprint 1. Preserve and transfer the workspace or restore from an owner-verified backup before considering a commit.
- Earlier pre-registration-fix backup: `/workspace/shared/downloads/sprint-1-backup-68a972f/sprint-1-working-tree.tar.gz`; previously recorded SHA-256 `371f8ae7fcb8673f4fa6b0e456f2b26d6b53561cdf9170353c181cf0952cfd9`. This backup predates the change in `tests/unit/registration.test.ts` and these handover documents. Reverify its existence and hash before relying on it. It is not a complete snapshot of the current handover state.
- This document and `ARCHITECTURE.md` and `ROADMAP.md` are additional local documentation changes. Recount status rather than assuming the earlier 18+5 count still describes the final tree.

## Sprint 1 state and evidence

Sprint 1 refines the corporate homepage, About, Contact, PaLoLabs (`/labs` with `/palolabs` redirect), Opportunities, public navigation, product discovery, metadata, and enquiry interaction. The seven catalog entries remain concepts: FoodSnap, Rentify, MediAssist, SkillEdge, VisionCare, EventEase, and TalkSign. Product pages use the existing published PostgreSQL catalog. See `SPRINT_1.md` for implementation and earlier full-suite evidence; its old branch and test summary describe the pre-handover run.

Latest verified local results reported for this workspace: ESLint passed; generated route types and TypeScript passed; production build passed; unit tests 30/30 passed after the registration test environment isolation correction; Contact Playwright tests 6/6 passed on configured desktop/mobile projects; selected desktop public-site tests 7/7 passed. The Contact tests used an in-memory catalog fixture and intercepted enquiry responses, without persistent writes. Playwright 1.65.1 used system `/usr/bin/chromium` via the supported process-only `PLAYWRIGHT_CHROMIUM_EXECUTABLE` setting. A matching Chromium download returned HTTP 403 in this Cloud environment. Earlier broader Sprint 1 local runs are recorded in `SPRINT_1.md`; they do not replace current-workspace validation.

The destination-validation integration test is blocked before assertions because `tests/integration/products.test.ts` requires `TEST_DATABASE_URL` with host `localhost` or `127.0.0.1`; it is unset here. No verified dedicated local test database was available. Catalog-backed public-site checks and database-writing integration/browser suites were not rerun in the final environment. Manual sampled keyboard, focus, responsive and zoom checks were previously reported; screen-reader testing remains unavailable. No Sprint 1 deployment or Production change has been made.

## Set up a receiving Cloud environment safely

1. Obtain authorized access to `PalonexSolutions/palonex-hq`, then connect a Cloud Codex workspace. Confirm checkout path, `main`, HEAD, and Git status. Before edits, verify that the uncommitted Sprint 1 files and current documentation are present; otherwise arrange a verified workspace transfer. Never assume GitHub contains them.
2. Use Node 24 (`.nvmrc`), then run `npm ci` from the repository root if dependencies are absent. `ENVIRONMENT_SETUP.md` documents a writable npm cache option. Do not install packages merely to inspect the workspace.
3. Inspect `.env.example`, `ENVIRONMENT_SETUP.md`, `BACKEND_SETUP.md`, `TESTING_GUIDE.md`, and `PRODUCTION_ENVIRONMENT_MATRIX.md`. Supply only required values through the receiving environment's protected configuration or an ignored local `.env.local`; never copy credentials into documentation, Git, chats, or logs. `DATABASE_URL` is runtime access; `DATABASE_URL_UNPOOLED` is for operator tasks; `TEST_DATABASE_URL` is for a separate disposable localhost test database. `APP_ORIGIN` must match the local browser origin for relevant flows. Do not substitute a hosted database for the test fixture.
4. Run non-writing checks first: `npm run lint`, `npm run typecheck`, `npm run test:unit`, and `npm run build`. `npm test` uses the production build and Chromium on port 3100. The full browser and integration suites require a separately migrated local fixture and can write data; follow `TESTING_GUIDE.md` only after validating isolation. Keep workers disabled for ordinary local checks.

**Exact first task for the receiving account:** inspect `git branch --show-current`, `git rev-parse HEAD`, `git status --short`, and the existence and hashes of all transferred Sprint 1 and handover files. Compare against the owner's verified transfer manifest. Report any missing or changed files, confirm nothing is staged, and stop before modifying, committing, pushing, or deploying anything.

After that read-only gate, review `AGENTS.md`, `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `SPRINT_1.md`, and the Production runbooks. Obtain separate owner approval for release actions. No Production credentials or deployment authorization are conveyed by this document.
