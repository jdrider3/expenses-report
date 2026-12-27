# End-to-end tests (Playwright)

Vitest tests the React code with `api.ts` mocked, and Go tests the server with no browser. The end-to-end tests cover
what is left: a real browser, the real server and a real SQLite database working together. They live in
`frontend/e2e/` and run with Chromium only.

## Running them

```bash
task e2e-install   # once: downloads Chromium
task e2e           # type-checks e2e/ and runs the specs
```

Or from `frontend/`: `npm run e2e`, `npm run e2e:ui` (Playwright's interactive runner), and
`npx playwright show-report` to open the last HTML report. `task check` does not include them.

Stop `task deploy` first: the tests use port 4173 (the preview server) and 8090 (their own backend). They fail on
purpose, rather than reuse a server that is already running, so they can never touch your real data.

## How a run works

`playwright.config.ts` starts two servers and then runs `e2e/global-setup.ts`:

1. **Backend** (`e2e/start-backend.mjs`): deletes `backend/data/e2e.db`, builds the server and starts it on
   `127.0.0.1:8090` with the admin and owner accounts of `e2e/accounts.ts`. No Google or Microsoft settings are passed,
   so everyone signs in with a username and password.
2. **Frontend**: `npm run build` and `vite preview` on `127.0.0.1:4173` (an origin the API already accepts). Its `/api`
   proxy points at the test backend through the `API_URL` variable (`vite.config.ts`). Testing the built site also
   catches problems that only appear in a production build.
3. **Global setup**: through the API it changes the starting passwords (the server demands it), has the admin create
   `bob`, marks the first-run guide as done (otherwise its overlay swallows every click), and saves each account's
   session in `e2e/.auth/*.json` (git-ignored).

A spec chooses who it is with `test.use({ storageState: stateFile('bob') })`, so it starts signed in. Anything it needs
as the other person is arranged through the API with `request.newContext({ storageState })`.

## Writing a spec

- Create `e2e/<feature>.spec.ts`. Tests run in order, one worker, against one database that is shared by the whole run,
  so every test creates its own data with a unique name and asserts on that, never on global counts.
- Query like the Vitest tests do: `getByRole`, `getByLabel`, accessible names. No CSS selectors.
- Arrange through the API, act and assert through the UI. The UI is what the test is about.
- Never `waitForTimeout`. Wait for what you expect: `expect(...)`, or `expect(async () => {...}).toPass()` when the
  server needs a moment (the notification generator reacts to a share in about a second, the bell polls every 60 s).
- Time-dependent behaviour (a payment due tomorrow) stays in the Go tests, which have an injected clock; the browser
  has no way to move the server's "today".
- Only fake values go in `accounts.ts`: the repository is public.

## Debugging

- `npx playwright test --ui` or `--headed` to watch, `--debug` to step.
- A failure keeps a trace: `npx playwright show-trace test-results/<test>/trace.zip`. In CI both the report and the
  traces are uploaded as the `playwright-report` artifact.

## When they run in CI

They are not part of the pull request checks. `.github/workflows/e2e.yml` (job **End-to-end (Playwright)**) runs:

- after every push to `main`, so a merge that broke a flow is noticed (GitHub emails the failed run to the person who
  pushed), and
- on demand: Actions, End-to-end, Run workflow, on any branch. Do this before merging a change to a flow they cover, or
  run `task e2e` locally.

This is a safety net, not a gate: it cannot stop a merge. GitHub's merge queue, which would run them right before the
merge, is only available on organization-owned repositories. If the repository moves to one, add `merge_group:` to the
`on:` of `e2e.yml` and enable the queue with this job as a required check.

On a failure the HTML report and the traces are uploaded as the `playwright-report` artifact.

## What is covered

| Spec | Covers |
|---|---|
| `notifications.spec.ts` | a shared board reaches the bell with an unread badge, the notice opens the board and is marked read, a view-only share, dismissing, and the owner not getting a notice for their own share |
| `debts.spec.ts` | debts and gastos fijos staying in step: the cuota appearing in the month and Plan Mensual, paying and undoing from either side, cuotas paid in order, the first payment next month, edits, abonos and deletion, a closed month, the guide's note, and the phone's sheet; it saves screenshots of those screens to `test-results/` and the report |
| `categories.spec.ts` | the category of a plantilla picked from the list (Mercado included), a typed one after "Otra…", and the add dialog's list |
| `mobile.spec.ts` | on a phone-sized screen: a board opening on the current month, the list of months, the month's tabs, marking and undoing a status, adding, editing and deleting from the sheets, the savings goal, closing and reopening, a debt's cuotas, payments, abonos and undo, adding, editing and deleting a debt, creating a month, a payment notice, a view-only board, the recurring tabs, the boards panel and sharing, the first-run guide, Plan Mensual, Deudas, a debt, the inbox, the board selector, and signing in and out; no page scrolls sideways and the bottom bar stays in place |
