# Sprint 1 · Public experience

## Baseline and plan

Clean local branch `work`, 68a972fa8bda03d1e5b69102f344cd822e90b013. Node 24.22.3. The current application already serves a published PostgreSQL catalog and working InternHub, Connect and Insights routes. Older milestone counts and descriptions in PROJECT_STATUS.md predate these changes.

1. Share responsive PageIntro spacing and control states in app/globals.css and components/company-story.css. Preserve the original PNGs, theme tokens, skip link and reduced motion.
2. Edit app/page.tsx and app/home.css, then app/{about,labs,opportunities,contact}/page.tsx. Reuse StorySection and EnquiryForm. Add a permanent /palolabs alias to /labs in next.config.ts. Keep one canonical URL.
3. Refine app/products/page.tsx, app/products/[slug]/page.tsx and components/products.tsx. Use only publicProduct(s) for discovery and enquiry context. Keep features/products/detail.tsx ordering and gated destinations. Pass an editable prompt through features/enquiries/form.tsx. Avoid leaking drafts or sending personal information in URLs.
4. Update components/site.tsx and app/layout.tsx. Limit pathname handling to a small navigation component. Preserve public and staff boundaries.
5. Compare builds, browser checks and local PostgreSQL tests with the baseline. Extend tests/public-site.spec.ts. Check mobile overflow, keyboard use, themes, metadata, public links and synthetic enquiries. No release operations.

## Implementation review

| Area | Files | Outcome |
| --- | --- | --- |
| Public shell | `app/layout.tsx`, `app/globals.css`, `components/site.tsx`, `components/navigation-link.tsx`, `components/company-story.css` | Shared PageIntro sizing, visible control boundaries, responsive actions, active page and section links, direct footer paths to InternHub and Connect. Only NavigationLink needs new client behavior. |
| Corporate pages | `app/page.tsx`, `app/home.css`, `app/about/page.tsx`, `app/labs/page.tsx`, `app/opportunities/page.tsx`, `app/contact/page.tsx`, `next.config.ts` | Connect practical browser tools, the planned AI platform, research questions, Insights, recruitment and collaboration to real routes. Keep both opportunity anchors. Redirect /palolabs to /labs. |
| Discovery | `app/products/page.tsx`, `components/products.tsx`, `features/enquiries/form.tsx` | Audience appears in directory cards and search. Show match counts and avoid a redundant empty section. Product actions lead to a server-resolved, editable product subject and category. Missing or unpublished slugs leave the subject empty. |
| Metadata | `lib/public-metadata.ts`, `app/products/[slug]/page.tsx` and corporate routes above | Share canonicals and Open Graph fields with the original wordmark. Retain publisher SEO overrides and the existing published-only sitemap. Keep the existing error boundary and HTTP 404 behavior. |
| Tests | `tests/public-site.spec.ts`, `tests/enquiries.spec.ts` | Check all seven enquiry targets, section indication, keyboard focus, reduced motion, alias, fallback and persisted FoodSnap subject. |

No edits to product records, lifecycle, destination approval, database definitions, authentication, mail, authorization, server validation or deployment settings. Existing migrations and grant verification ran solely on disposable local PostgreSQL 17 with synthetic data. Workers were disabled and registration tests used the repository’s test doubles.

## Local evidence

| Check | Baseline | Sprint 1 |
| --- | --- | --- |
| ESLint, generated route types, TypeScript, production build | Passed | Passed |
| Unit | 30 passed | 30 passed |
| Integration | 21 passed | 21 passed |
| Registration endpoint | 7 passed | 7 passed |
| Playwright desktop and mobile Chromium | 102 passed | 106 passed |

No failing baseline checks or final suite failures. FoodSnap, Rentify, MediAssist, SkillEdge, VisionCare, EventEase and TalkSign remained concepts. Browser checks exercised catalog links, detail sections, SEO, next-product navigation, unknown slugs, publishing boundaries and form persistence. Extra local checks covered audience search, clearing an empty result, and in-page anchors.

### Responsive and accessibility review

Checked home, About, Contact, Opportunities, Labs, the directory and all seven detail pages in both themes at 320, 390, 768 and 1280 CSS pixels. No horizontal overflow, missing canonical or social image, or incorrect H1 count was detected. Checked the 32 distinct link targets gathered from these pages, with no HTTP errors on local paths. Reflow also passed at 640 × 450 on the five corporate routes, directory and FoodSnap, approximating a 1280 × 900 viewport at 200% zoom.

Axe-core scans at desktop width in both themes found no violations under WCAG 2.0/2.1 A and AA and 2.2 AA tags. Playwright exercised the skip link, focus, keyboard activation, theme persistence, reduced motion, field errors and submission feedback. This covers automated checks and selected keyboard paths. Manual screen reader testing, actual browser zoom, Safari and Firefox remain unverified.

The local visual review file `Sprint-1-visual-review.html` includes baseline and updated desktop views of home, the directory and FoodSnap plus 320px views in both themes including Contact. It contains public content only.

### Performance

Two local production builds served the same disposable catalog on loopback. After one warm-up per route and build, five fresh Chromium contexts per route and build alternated order, at 1366 × 850. Medians below use navigation loadEventEnd and resource transferSize for JavaScript files observed 500 ms after load. Median cumulative layout shift was zero throughout.

| Page | Baseline ms | Sprint 1 ms | Baseline JS bytes | Sprint 1 JS bytes |
| --- | ---: | ---: | ---: | ---: |
| Home | 461 | 583 | 154902 | 155077 |
| Directory | 496 | 691 | 151869 | 152022 |
| FoodSnap | 437 | 519 | 151869 | 152022 |

The first single samples under concurrent tests were also slower. Local median load increased 82–195 ms despite little change in JS transfer. The measurements cannot isolate the cause or predict hosted performance. Profile the directory first before release. No new dependency or font was added. Original PNGs retain their prescribed dimensions and loading behavior. Main content remains server-rendered.

### Release decision

Ready for owner review with the timing and manual accessibility limitations above. Keep the current lifecycle labels and approved brand assets. Owner approval is required for any new availability, product destinations, research results or vacancies, and separately for push, merge and deployment. No branch switch, commit, push, merge, deployment or Production access occurred.
