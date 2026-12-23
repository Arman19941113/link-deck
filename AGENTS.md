# AGENTS.md

Durable project context for coding agents working on Link Deck. Keep this file limited to project-specific constraints that are hard to infer from code.

## Product

- Link Deck is a local-first browser start page for saving, grouping, searching, and opening frequently used links.
- Keep the default build and GitHub Pages fully local and usable without an account. Only the [private Sites build](README.md#private-sites-build) stores deck data online. Keep `localStorage` preferences and caches on the device in both builds.
- Optimize for quiet, fast daily desktop use. The app intentionally has a `64rem` minimum body width; do not replace this with a broad mobile-first rewrite unless requested.

## Architecture

- Keep dependency direction close to `UI -> app hooks/view models -> domain/services -> repositories`.
- Keep `src/domain` pure: no React state, toasts, DOM access, IndexedDB transactions, or browser APIs.
- Put deck-specific pure rules in `src/domain/deck`; browser-backed adapters and cross-store operations in `src/services`; IndexedDB schema and transactions in `src/repositories`.
- Before changing the main deck flow, inspect `src/app/deck/hooks/use-deck-shell-view-model.ts` and the hooks it composes.

## Persistence

- For IndexedDB schema changes, update `DATABASE_VERSION` and upgrade logic in `src/repositories/schema.ts` for the local build. Sites does not use IndexedDB.
- Preserve `createdAt`, `updatedAt`, and `order` semantics for links, categories, and icons.
- Category deletion, link moves, and reorder operations must keep references valid and avoid orphaned links.
- Import/export changes must account for defaults, existing browser data, stored icon files, and portable backup payloads. Export should exclude transient UI/runtime state.
- For import, reset, and clear, wait for the IndexedDB or D1 transaction to commit before replacing visible data, clearing undo history, or reporting success.

## Private Sites data

- The Worker in `server/` trusts only the identity verified by Sites. Scope TanStack Query keys, D1 rows, and R2 objects to that account. Keep the cached app shell account-neutral.
- Sites requires an online session. Never fall back to a local deck, cache deck data on disk, or replay writes after going offline.
- Show examples only after the server confirms there is no deck. Apply the first edit and seed together. A failed read or an intentionally cleared deck must never trigger seeding.
- Read the full list with a revision check. Submit each edit through its own API, committing related row changes and the new revision in one D1 batch. Merge the response into the confirmed query data and keep pending edits separate. Re-read if a revision is skipped.
- Keep D1 migrations in `drizzle/` schema-only. On the first upgrade from snapshots, pause writes, apply 0001, then run the [backfill](scripts/backfill-sites.sql) once in a single D1 batch. Confirm that `PRAGMA foreign_key_check` and the [migration check](scripts/verify-sites-migration.sql) both return zero rows before resuming writes. Clean up legacy snapshots in a later release.
- D1 stores categories, links, manual order, and icon metadata. Convert inline image URLs to file icons and store bytes in R2. Load files on demand and embed them in portable JSON backups.

## Sites publishing

- Before every Sites release, fetch the latest `main` from GitHub and sync the separate Sites checkout to that revision, including changes to application code, dependencies, build scripts, and migrations.
- Preserve the Sites-specific build configuration and `.openai/hosting.json`, including the project ID, D1 `DB` and R2 `BUCKET` bindings. Verify the synced checkout against the fetched revision before building and publishing from it.

## UI and i18n

- Reuse existing components, Tailwind classes, and CSS variables before adding new abstractions or CSS layer rules.
- Theme tokens live in `src/index.css`; check dark mode when changing colors, surfaces, or theme behavior.
- Prefer `lucide-react` for icon buttons when an icon exists.
- Avoid marketing-page layouts and decorative UI that does not improve repeated use.
- User-visible text belongs in both `src/locales/en.json` and `src/locales/zh.json`; keep key structures aligned and demo/default content equivalent.
- Source identifiers and internal comments stay in English except localization copy.

## Verification

- Use `pnpm` for package operations and project commands.
- Add or update tests only for meaningful behavior changes or regressions, prioritizing domain rules, persistence, and critical user workflows; avoid tests for trivial changes or implementation details.
- Use Vite+ test for domain, hooks, and components. Use Playwright only for browser-backed flows such as IndexedDB workflows, dialogs, and screenshots.
- After edits, run `pnpm check:fix`.
- For behavior changes, also run `pnpm test` or `pnpm test:e2e` when relevant.
- `pnpm test:e2e` excludes Sites. For Sites browser flows, run `pnpm build:sites` followed by `pnpm test:sites`. Tests load the built Worker directly, and both builds replace `dist/`.
