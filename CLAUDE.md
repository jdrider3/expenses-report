# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

"Finanzas": monthly income/expense tracker replacing an Excel sheet. Go + SQLite backend, React + TypeScript + Vite frontend. UI text and domain terms are in Spanish. Accounts: username/password login (Google login is planned), each user's financial data is private, and the server binds to localhost only for now (cloud-ready guardrails are planned, see Auth below).

## Commands

Task runner: `Taskfile.yml` in the root wraps the commands below for Windows, where Make isn't available (install Task with `winget install Task.Task`). `task be-dev` / `task fe-dev` run the apps (`task dev` runs both with hot reload; `task deploy` builds both and runs the built backend binary and the production frontend locally, at http://localhost:4173, without deploying anything anywhere), `task test`, `task lint` and `task check` (lint + build + tests with coverage, i.e. what CI runs) cover both sides; `task --list` shows the rest (`be-test`, `fe-lint`, ...). **Run `task check` (or at least `task lint` and `task test`) after every code change and before committing.**

Backend (run from `backend/`, Go module name `finanzas`):
- Run: `go run ./cmd/server` (flags: `-addr 127.0.0.1:8080`, `-db data/finanzas.db`). The first run on an empty or pre-accounts database needs `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `OWNER_USERNAME`, `OWNER_PASSWORD` (and optionally `OWNER_EMAIL`) in the environment; passwords need 12+ characters and both accounts must change them at first login. `BASE_URL` starting with `https://` makes the session cookie `Secure`. For local runs copy `backend/.env.example` to `backend/.env` (git-ignored); `task be-dev` loads it. The server itself only reads real environment variables, so deployments set them directly (never ship a `.env`).
- Test all: `go test ./...`; single test: `go test ./internal/store -run TestName`
- Coverage (what CI enforces, minimum 80% total): `go test ./internal/... -coverprofile=coverage.out && go tool cover -func=coverage.out | tail -1`
- Lint: `gofmt -l .` must print nothing, and `golangci-lint run ./...` (config in `backend/.golangci.yml`; install with `go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0`)

Frontend (run from `frontend/`):
- `npm install`, then `npm run dev` (http://localhost:5173, proxies `/api` to the backend)
- `npm test` (Vitest, single run) or `npm run test:watch`; one file: `npx vitest run src/ui/useConfirm.test.tsx`
- `npm run test:coverage` (what CI runs; fails below 80% statements, branches, functions or lines, configured in `vite.config.ts`)
- `npm run lint` (Biome, config in `biome.json`; typescript-eslint doesn't support TypeScript 7 yet, so ESLint isn't used)
- `npm run build` (runs `tsc --noEmit`, which also type-checks the tests, then `vite build`)

## Architecture

Backend layers (`backend/internal/`):
- `db`: opens SQLite (pure-Go `modernc.org/sqlite`, no CGO) and applies `schema.sql`. `Bootstrap` (`bootstrap.go`) creates the admin and the owner account on first run and, for a database from before accounts existed, rebuilds the tables that gained `user_id` and assigns all existing data to the owner. `seed.go` provides the initial templates for a new user (generic examples, or the git-ignored `seed.json` next to the database for the owner; never commit real financial data).
- `auth`: credential primitives with no storage or HTTP: password policy (12-128 characters) and argon2id hashing, session tokens (random, stored as SHA-256) and the in-memory login `Limiter`.
- `store`: all SQL and validation (`ErrInvalid` etc.). `api` maps these errors to HTTP statuses via `fail`. Financial data is only reachable through `Store.As(userID)`, which returns a `Scope`; every Scope query filters by that user, and a row of another user is `ErrNotFound` (never 403), so isolation cannot be forgotten by omission. New financial methods belong on `Scope` and need a cross-user test in `isolation_test.go`. Accounts and sessions (`users.go`) live on `Store`; the last active admin cannot be deactivated, demoted or deleted.
- `summary`: pure function `Calculate` for month totals, deliberately independent of the storage layer. Items with status `N/A` are ignored. Saldo del mes = expected income − fixed expenses − Otros gastos actually spent (the fund contributions are an informational budget and do not enter the Saldo).
- `api`: sessions are an `HttpOnly`, `SameSite=Lax` cookie holding a random token (7 days idle, 30 days absolute, revoked on logout, deactivation and password change). `requireRole` (in `auth.go`) wraps every route except `/api/auth/login`, `logout` and `config`: financial routes need role `user`, `/api/admin/*` needs role `admin`, and the admin never touches financial data (403); an account that still has to change its password (admin included) only reaches `me` and `password` until it does. Login failures are indistinguishable (same 401, dummy hash work). Every password check, including the "current password" of a password change, counts an attempt per IP and per username before it runs (atomic, so parallel bursts cannot outrun the limit) and goes through a small concurrency gate (each argon2 check allocates 64 MiB; excess is refused with 503). Credential endpoints use `decodeStrict` (unknown fields rejected); every endpoint rejects trailing data and answers 413 for bodies over 1 MiB. `guard` (in `guard.go`) rejects non-loopback hosts, unknown origins and non-JSON writes. Go 1.22+ `ServeMux` patterns (`"GET /api/months/{id}"`). Entity endpoints (fixed-expenses, incomes, variable-expenses, templates) are registered through the generic `crud` helper in `api.go`; add new simple entities there.

Data model: **templates** (`fixed_templates`, `income_templates`) are the editable recurring definitions. Creating a month (`Store.CreateMonth`) copies the active templates into per-month rows (`fixed_expenses`, `incomes`), optionally copying amounts from the previous month. The budget for Otros gastos (Fondo común) has a plantilla, each user's `fund_settings` row (created on first save; frequency Quincenal or Mensual plus default aportes, `GET/PUT /api/templates/fund`). Creating a month takes the frequency and aportes (`CreateMonth(..., FundSettings)`, `POST /api/months` fields `frequency`, `aporte1`, `aporte2`; the form prefills them from the plantilla) and stores one (Mensual) or two (Quincenal) `fund_contributions` that are never edited afterwards, so the card is read-only. Each month also has `variable_expenses` drawn against that fund. Ahorro: each user's `savings_settings` row (created on first save) (default starting amount and goal, `GET/PUT /api/templates/savings`) and `months.savings_base`, the month's starting Ahorro, set only at creation (`POST /api/months` field `savingsBase`). Savings never enter the Saldo. Closing a month (`Store.CloseMonth`, `POST /api/months/{id}/close` with `destination` `Ahorro` or `Siguiente`) is blocked while any fixed expense is Pendiente, stores a JSON report (`months.close_snapshot`) and makes the month read-only (writes return `ErrConflict`, HTTP 409). `Siguiente` creates the income "Saldo del mes anterior" (Recibido, `incomes.carry_from_month_id`) in the following month, or when that month is created later. `POST /api/months/{id}/reopen` undoes it unless the carried income was edited or the next month is closed. Columns added to existing tables go through `db/migrate.go`. Amounts are integers. Statuses are CHECK-constrained in the schema (`Pendiente/Pagado/N/A` for expenses, `Pendiente/Recibido/N/A` for incomes), so changes need to be made in the schema, the store validation, and the frontend.

Frontend (`frontend/src/`): `api.ts` is the single typed fetch client (errors are `ApiError` with `status` and `code`; `api.onSessionEvent` tells the app when any request finds the session gone or the password still to be changed); `auth.tsx` holds who is signed in (`AuthProvider`, `useAuth`) and `App.tsx` decides what to show: loading, `LoginPage`, the forced `ChangePasswordPage`, or the routes for the role (a regular user gets Meses and Plantillas, the admin only `UsersPage`; the server enforces the same split with 403). The session is an `HttpOnly` cookie, so the page never sees a token. Pages (`MonthsPage`, `MonthPage`, `TemplatesPage`) are routed with react-router, and `components/` holds the per-section tables, summary box and app bar. `ui/` has the shared design primitives: `styles.ts` (class sets), `Section`, `StatusSelect`, `useConfirm` (Material delete dialog), `useBusy`, `icons.tsx` (inline SVG icons and `IconButton`), `category.tsx` (category icon/color badges) and `MoneyInput`.

Styling: Tailwind CSS v4 only (via `@tailwindcss/vite`, no config file, no component library), Roboto from `@fontsource`, light theme only. Design tokens (`primary`, `primary-container`, `ok`, `warn`, `neg`, `page`, ...) live in the `@theme` block of `src/index.css`; use them instead of hard-coded hex values. The look is Material "tonal rows": a tonal page, white translucent rounded cards, pill-shaped rows and a gradient Saldo banner. Reuse `ui/styles.ts` for new tables and forms so pages stay consistent. Tailwind's reset removes native control styling, so every `input`/`select`/`button` needs classes. Prototype variants that were not chosen live on the `prototype/month-page-styles` and `prototype/category-icons` branches.

Add dialogs: the "Agregar gasto/ingreso" buttons open `ui/EntryDialog` (native `<dialog>`, header says the kind of entry, date picker, `MoneyInput`, category select from `ui/categories.ts` plus an "Otra…" free-text escape) instead of inline forms, so the tables' layout isn't affected. The Plantillas page still uses inline forms.

Categories: a category is free text in storage. `ui/category.tsx` derives its icon and color from the name (keyword rules, accent and case insensitive; unknown names get a generic tag icon and a stable color), so nothing is stored. To support a new category, add a rule there with literal Tailwind class names. Category lives inside the Concepto cell of Gastos fijos (not its own column) to keep that table from scrolling horizontally.

Money: the app targets Colombia. Read-only amounts use `formatCOP` (`$ 3.573.400`, dot thousands, no decimals) and editable amounts use `MoneyInput`, which shows that format when idle and plain digits while focused. Don't use `type="number"` for pesos. In tests, use `test/format.ts` (`money` for text queries, `moneyValue` for input values) because the formatted text contains a non-breaking space.

## Testing policy

Every change must ship with unit tests, in both the backend and the frontend. A change is not done until its tests are written and passing, and CI (`.github/workflows/ci.yml`) must be green before merge. CI runs lint (golangci-lint and Biome), type-check/build and tests, and fails when coverage drops below **80%** on either side. Don't lower the thresholds or exclude files from coverage to get under the bar; write the tests.

- **Backend:** any new or changed behavior in `store`, `summary` or `api` gets a Go test in the same package, run with `go test ./...`. Bug fixes start with a test that fails before the fix.
- **Frontend:** any new or changed component, hook or helper gets a test with Vitest and React Testing Library, next to the file as `*.test.ts(x)`. Test behavior the user sees (rendered text, interactions, calls to `api.ts`, which is mocked), not implementation details. Setup lives in `vite.config.ts` (jsdom) and `src/test/` (`setup.ts` polyfills `<dialog>`, `fixtures.ts` builds API objects, `format.ts` normalizes the non-breaking space in currency text). Mock `../api` with `vi.mock` and use `screen.getByRole`/`within(row)` queries.
- **A change touching both sides** needs tests on both sides. If one side has nothing testable (for example a Tailwind class tweak), say so explicitly in the PR description instead of silently skipping.
- Don't delete or weaken an existing test to make a change pass; fix the code or update the test with a stated reason.

## Standards and best practices

### Go (backend)
- Keep the layering strict: SQL only in `store`, HTTP concerns only in `api`, and business calculations in pure functions like `summary.Calculate`. `api` must not touch `*sql.DB`.
- Always run `gofmt`/`go vet ./...` before finishing; keep imports grouped (stdlib, then third-party, then `finanzas/...`).
- Errors: return them, never panic in request paths. Wrap with context (`fmt.Errorf("create month: %w", err)`) and compare with `errors.Is`/`errors.As`. Use sentinel errors (`store.ErrInvalid`, etc.) for caller-visible cases and map them to HTTP statuses in one place (`fail`). Don't leak raw SQL errors to clients.
- Use parameterized queries only (`?` placeholders); never build SQL by string concatenation with user input.
- Multi-statement writes (e.g. `CreateMonth`) must run in a transaction (`BeginTx`, `defer tx.Rollback()`, then `Commit`). Always `defer rows.Close()` and check `rows.Err()`.
- Validate input in `store` (ranges, allowed statuses) in addition to the schema CHECK constraints, and return `ErrInvalid`. Limit and decode request bodies strictly in `api` (`http.MaxBytesReader`, reject unknown fields where practical).
- Money is stored as `int` (whole currency units). Don't introduce floats for amounts.
- Pass `context.Context` as the first parameter for new store/DB methods and use the `...Context` database calls, so requests can be cancelled.
- Tests: table-driven, with `t.Run` subtests and `t.Helper()` in helpers. Store tests use a real temporary SQLite database, not mocks. Any new calculation in `summary` needs a test, including `N/A` handling.
- Keep dependencies minimal (standard library `net/http` routing, no web framework). Don't add a dependency for something small.
- Schema changes go in `schema.sql` as idempotent statements (`IF NOT EXISTS`). Existing user databases are not recreated, so a change to an existing table needs an explicit migration path.

### React / TypeScript (frontend)
- Function components and hooks only. Follow the Rules of Hooks, and keep effect dependency arrays complete (no `eslint-disable` workarounds). Prefer deriving values during render over syncing state with `useEffect`.
- TypeScript: no `any`; type API payloads in `api.ts` and mirror the backend JSON field names exactly (e.g. `ingresosEsperados`). Use string-literal union types for statuses instead of plain `string`. `npm run build` must pass with no type errors.
- All network access goes through `api.ts`; components never call `fetch` directly. Handle loading and error states for every request, and surface failures to the user instead of swallowing them.
- Keep components small and presentational; lift state to the nearest common parent (`MonthPage`) and pass handlers down. Put pure helpers (formatting, date logic) in `util.ts`.
- Don't mutate state or props; use immutable updates. Use stable keys (entity `id`), never the array index, for lists that can change.
- Don't recompute totals in the UI: the summary comes from the backend `Summary`, so the calculation lives in one place.
- Forms: use controlled inputs, parse numbers explicitly (amounts are integers), and validate before sending. Disable submit buttons while a request is in flight to avoid duplicate writes.
- Accessibility: use semantic elements (`button`, `label` tied to inputs, `table` with headers); never a clickable `div`. Interactive controls must be keyboard reachable.
- UI strings are in Spanish and use the existing locale-aware formatting helpers for currency and dates. Don't hard-code formatted amounts.

## Open question

In the original Excel, personal contributions appear in both fixed expenses and the common fund. Since the fund budget no longer enters the month balance, a double count is only possible if a contribution is also entered as an Otros gasto; this is unconfirmed.
