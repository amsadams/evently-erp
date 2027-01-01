# Evently ERP

@AGENTS.md

Event-management ERP for Indian event companies. The **frontend** (this folder) is built and runs on browser storage. The **backend** (`backend/`) has its foundation (Phase 2): sign-in, companies, staff, roles and shared services. It runs locally, has not run on Supabase, and no screen uses it yet. Docs index: `docs/README.md`.

## Commands

```bash
npm run dev          # http://localhost:3000, service worker off
npm run typecheck
npm run lint
npm test             # Vitest
npm run test:e2e     # Playwright: builds, then serves on port 3100
npm run build:next   # plain Next.js build, for npm run start
npm run build        # Cloudflare (OpenNext) build
```

Before calling a change done, run typecheck, lint, unit tests and the affected Playwright specs. Report what you ran and the result.

## Architecture

- Screens read with `useDB()` (`src/stores/db.ts`) and write **only** through `src/services/*`. Never call `mutate` or write `localStorage` from a component.
- A staff write in a service starts with `authorize(code)`, then `mutate`, `logAudit`, and `notify` where useful. It returns `Result` (`ok` or `fail`).
- Pure rules live in `src/lib/calculations` with unit tests. No React, store or dates-from-now hidden inside screens.
- Documents are data snapshots (`src/lib/documents/builders.ts`) turned into PDFs. Issued ones are never edited.
- Anything decoded from a URL is untrusted: validate with the schemas in `src/lib/share.ts`.

## Conventions

- Money is **integer paise**. Use `src/lib/calculations/money.ts`. Never use floats.
- TypeScript strict, no unexplained `any`. Types in `src/types/index.ts`, Zod schemas in `src/lib/validation`.
- Reuse `src/components/ui`, `DataTable` and `FormDialog` before writing new UI.
- CSS Modules produce empty class names here, because all CSS goes through the Tailwind loader. Use Tailwind or prefixed plain classes.
- PDFs print `Rs.`, because the built-in fonts have no rupee sign.
- Must work on phones: no sideways scrolling, and a non-drag alternative for dragging.
- New signed-in route: add it to `ROUTE_PERMISSIONS` and `NAV`.
- New stored collection: add it to `DB_KEYS` and `extendSeed`, so older saves upgrade.

## Rules

- Don't redesign screens or remove features.
- Never describe something simulated as working. Payments, messages and vendor replies are simulated.
- No secrets in the frontend; `NEXT_PUBLIC_` values are public.
- No tax rate, threshold or section in code. They are dated rules; see `docs/COMPLIANCE_RESEARCH.md`.
- Known defects are listed as F1–F25 in `docs/PROJECT_AUDIT.md` (F1, F2, F3 and F15 are fixed). Don't copy those rules into the backend.
- Update the matching document and `docs/DEVELOPMENT_LOG.md` with the change.

## Backend

Read `backend/CLAUDE.md` before working in `backend/`. It is a separate project with its own packages and commands; the root type check, lint and tests leave it out.
