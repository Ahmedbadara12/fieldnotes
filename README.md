# Fieldnotes — an offline-first task board for small teams

A three-column task board that keeps working with no connection, backed by a real API: accounts,
workspaces, server-side authorisation and versioned tasks. Every edit lands in IndexedDB first, queues
in an outbox, and pushes to the server when the network allows it.

**Live:** https://fieldnotes-ahmedbadara12s-projects.vercel.app
**Repo:** https://github.com/Ahmedbadara12/fieldnotes
**Study guide:** [docs/STUDY_GUIDE.md](docs/STUDY_GUIDE.md) — architecture, every dependency justified, the hard problems, interview questions and honest weaknesses.

## Try it

| Account | Password | Role |
| --- | --- | --- |
| `owner@demo.fieldnotes.dev` | `demo-password-2026` | owner of the demo board |
| `member@demo.fieldnotes.dev` | `demo-password-2026` | member of the same board |

These two accounts are flagged `is_demo` in the database. The API refuses to let them create another
workspace or invite anyone, so a visitor using them can only ever reach the demo board. To put the demo
back to a clean state after people have moved cards around:

```bash
npm run seed:demo     # needs DATABASE_URL; wipes the demo board and re-creates its six tasks
```

Registering a normal account gives you your own board immediately, and you can invite existing accounts
by email from there.

## What it does

- **Accounts** (`/login`, `/register`) — email + password, an HttpOnly session cookie, server-side
  validation, and a redirect back to wherever you were headed.
- **Board** (`/`) — Backlog / Today / Done columns, drag and drop between columns, plus arrow buttons
  on every card so the board is usable with a keyboard. Search and a priority filter.
- **Task detail** (`/task/:id`) — edit title, notes, column and priority, delete the task, and read or
  post comments.
- **Workspaces** — every account starts with one; owners invite teammates by email; members can work
  in the board but cannot invite. The header shows the board name, member count and your role, and a
  switcher appears once you belong to more than one.
- **Server-side authorisation** — every API route re-checks the session and the membership. A
  signed-in outsider asking for someone else's board gets a 404, not an empty board.
- **Offline** — the app shell is precached by a service worker and the board opens with no network.
  Writes still land, and the outbox drains when the connection returns.
- **Sync status** — online/offline, how many changes are queued, when the last successful sync was,
  and a manual "Sync now".
- **Conflict handling** — each push carries the task version the server last confirmed. If someone
  else saved first, the server answers `409` with their version and the app asks which one to keep
  instead of silently overwriting.
- **Activity feed** — the server records created / updated / moved / commented events per workspace,
  with who did it and when.
- **Live board** — while the board is open, a long poll on the activity feed (the server holds the
  request for up to 20 seconds) pulls a teammate's change in without a reload, and a presence
  heartbeat every 15 seconds shows who else is on the board.
- **Multi-tab** — two open tabs stay in step through a `BroadcastChannel`.
- **Accessibility** — skip link, labels on every control, keyboard buttons for moving cards (drag and
  drop is never the only way), polite live regions for sync state, presence and card moves, focus moved
  to the main landmark on every route change, and interactive controls at 3:1 contrast or better.

## Stack and why

| Piece | Why it is here |
| --- | --- |
| React 18 + TypeScript (strict) | UI plus a typed data model that survives the round trip through IndexedDB and HTTP |
| Vite + vite-plugin-pwa | Dev server and a Workbox-generated service worker with an app-shell precache |
| Redux Toolkit | Auth, workspace, tasks, the outbox and conflicts in one store; reducers hold the sync rules that are tested |
| idb | A promise wrapper over IndexedDB, one database per workspace, so two boards never mix on a device |
| React Router 6 | Board, task detail, sign in, register, "How it works", 404 |
| react-hook-form + Zod | Validation shared by the task form, the sign-in and the register form |
| Vercel Functions (`api/index.ts`) | One serverless entry point for the whole API, behind a `vercel.json` rewrite |
| Postgres (Neon, free tier) | Real persistence: users, sessions, workspaces, memberships, tasks, comments, task events |
| `pg` | Plain SQL, no ORM. Every query is visible in the file that uses it |
| Node `scrypt` | Memory-hard password hashing with no native build step in a serverless runtime |
| Vitest + RTL + fake-indexeddb + MSW + PGlite | Unit tests for the sync engine, real IndexedDB in tests, HTTP at the boundary, and the API tested against an in-process Postgres |
| ESLint + GitHub Actions | Lint, typecheck, test, build on every push |

## Run it

```bash
npm install
cp .env.example .env.local      # DATABASE_URL only; never commit it
npm run migrate                 # creates the schema
npm run seed:demo               # optional: the demo board above
npm run dev                     # http://localhost:5173 (Vite; the API needs `vercel dev` or a deploy)
npm test                        # 78 tests
npm run lint
npm run typecheck               # client and server
npm run build
```

## Structure

```
src/
  app/            apiClient.ts (typed API client + error envelope), store, hooks, AuthBootstrap
  data/           types.ts, db.ts (IndexedDB per workspace), remote.ts (API adapter for the sync
                  engine), syncEngine.ts (backoff, queue, push, merge), board.ts
  features/
    auth/         authSlice.ts (session thunks), RequireAuth
    workspace/    workspaceSlice.ts (selected board, persisted)
    tasks/        tasksSlice.ts, thunks.ts, schema.ts, TaskForm, TaskCard, TaskColumn
    sync/         syncSlice.ts, SyncProvider.tsx, SyncBadge, ConflictPanel, broadcast.ts
  pages/          BoardPage, TaskPage, LoginPage, RegisterPage, AboutPage, NotFoundPage
  components/     Layout, UserMenu, ErrorBoundary
server/
  schema.sql      tables, indexes, constraints
  auth.ts         scrypt hashing, sessions, cookie helpers
  http.ts         router, JSON helpers, same-origin guard, field parsing
  db.ts           pg pool + transaction helper, with a minimal Queryable seam for PGlite in tests
  app.ts          every route
  __tests__/      API tests against PGlite
api/index.ts      Vercel entry point: one function, path taken from the rewrite
scripts/          migrate.mjs, seed-demo.mjs
```

## API

All routes are JSON, session cookie, same-origin checked on writes.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | anyone | Create an account and its first workspace |
| POST | `/api/auth/login` | anyone | Sign in |
| POST | `/api/auth/logout` | signed in | End the session |
| GET | `/api/me` | signed in | Current user + workspaces with role and member count |
| POST | `/api/workspaces` | signed in | Create another workspace |
| GET | `/api/workspaces/:id/members` | member | Members of the board |
| POST | `/api/workspaces/:id/members` | owner | Invite an existing account by email |
| DELETE | `/api/workspaces/:id/members/:userId` | owner | Remove a member |
| GET | `/api/workspaces/:id/tasks` | member | The board |
| POST | `/api/workspaces/:id/tasks` | member | Create a task |
| PATCH | `/api/workspaces/:id/tasks/:taskId` | member | Edit, with `version` required (`428` if missing, `409` on a stale one) |
| DELETE | `/api/workspaces/:id/tasks/:taskId` | member | Soft delete |
| GET/POST | `/api/workspaces/:id/tasks/:taskId/comments` | member | Read / add a comment |
| GET | `/api/workspaces/:id/events?since=N&wait=S` | member | Activity feed from a cursor; `wait` long-polls for up to 20s |
| POST | `/api/workspaces/:id/presence` | member | Heartbeat; returns who else is on the board |

## The write path, in order

1. The user saves or moves a task.
2. The reducer updates state immediately and appends or collapses an outbox entry
   (`create`, `update` or `delete`) for that task.
3. The thunk writes the task and the outbox entry to that workspace's IndexedDB database.
4. `flushOutbox()` pushes every entry that is due, oldest first, sending `serverVersion` on updates.
5. Success stores the new server version and marks the task `synced`. Failure increments `attempts`
   and sets `nextAttemptAt` with exponential backoff (500 ms, 1 s, 2 s … capped at 30 s). After five
   attempts the task is marked `error` and the entry is dropped, so a broken network cannot spin
   forever. A `409` is not a failure: the task is parked as a conflict instead.

The same task edited twice while offline produces **one** queued entry, not three: `queueEntry()`
collapses per task, and a `delete` always supersedes anything queued before it.

## Conflict rules

`mergeRemote()` runs on every pull and compares the server's `version` with the version this device
last confirmed:

| Local state | Server copy | Result |
| --- | --- | --- |
| No local task | Any | Adopt the server task |
| Local, nothing queued, server version newer | `version > serverVersion` | Adopt the server task |
| Local, change queued, server version newer | `version > serverVersion` | **Conflict** — the user picks |
| Local, server not newer | Same or older | Keep local, the outbox will push it |

A push that loses the race gets `409` with the current task attached, and the same conflict panel
opens. Last-write-wins is fine for a demo but wrong for a person's work, so the app surfaces both
versions instead of guessing.

## Security decisions

- Passwords are hashed with scrypt (16-byte salt, 64-byte key). Sessions are random 32-byte tokens;
  only their SHA-256 hash is stored, so a database leak does not hand out live sessions.
- The cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production, 30 days.
- Every state-changing route checks the `Origin` header against the host as a second line of defence
  next to `SameSite`.
- Registration is limited to 5 per IP per hour; login allows 10 failures per email per 15 minutes.
- Membership is checked on every workspace route, and outsiders get `404` so the API does not even
  confirm that a board exists.
- Demo accounts are confined: `is_demo` users cannot create workspaces or invite, and cannot be
  invited into a real board.
- The database connection string lives only in Vercel environment variables (and a local `.env.local`
  that is gitignored). It is never in the repo, the README or a screenshot.

## Languages

The interface ships in English and Arabic. The switch sits in the header and the choice is saved in
`localStorage`; with no saved choice the browser's language decides, so an Arabic browser opens in
Arabic. Switching sets `lang` and `dir` on `<html>`, which is what actually mirrors the layout, and
the stylesheet uses logical properties (`inset-inline-start`, `margin-inline-start`,
`border-inline-start`) so the mirroring needs no separate RTL stylesheet. Dates format through
`Intl` per locale, and keep Latin digits in Arabic on purpose: Arabic-Indic numerals next to Latin
counts and ids in the same sentence read as two numbering systems.

Validation messages come from the same dictionary, so the Zod schemas are built per locale rather
than holding English strings at module scope.

## Tests

91 tests across 14 files:

- `server/__tests__/api.test.ts` — the API against an in-process Postgres: register/login/logout,
  weak passwords, duplicate emails, workspace isolation for reads, writes and comments, owner-only
  invites, the `409` conflict path and its payload, soft delete, feed ordering, empty comments,
  cross-origin rejection and the demo-account restrictions.
- `data/db.test.ts` — the IndexedDB repository against `fake-indexeddb`.
- `data/syncEngine.test.ts` — backoff curve and cap, due/sort rules, create, update-instead-of-create,
  delete, retry scheduling, the attempt ceiling, and every branch of `mergeRemote`.
- `data/remote.test.ts` — the API adapter: sends the version it last saw, turns `409` into a
  `ConflictError` carrying the server's task, maps server fields both ways, treats a 404 delete as done.
- `features/tasks/tasksSlice.test.ts` — versioning, outbox collapsing, delete queuing, conflicts.
- `features/tasks/schema.test.ts` — Zod rules and the form <-> input conversions.
- `features/tasks/TaskForm.test.tsx` — validation messages, valid submit, prefill, cancel.
- `pages/LoginPage.test.tsx` — client-side validation, successful sign-in, server error message.
- `features/sync/ConflictPanel.test.tsx` — both versions shown, taking the server version, keeping the
  local one and re-queuing it with the version it lost to.
- `components/Presence.test.tsx` — alone vs. teammates named.
- `components/RouteAnnouncer.test.tsx` — per-route document title and focus moved to `main`.
- `pages/BoardPage.test.tsx` — columns, counts, search, priority filter, moving a card, adding a task.
- `lib/chunkReload.test.ts` — reload once on a missing chunk, rethrow inside the window, clear the guard on success.
- `features/locale/locale.test.tsx` — switching language flips `lang`/`dir`, persists the choice, restores it on load, and translates the chrome.

## Known limits, stated plainly

- **Real-time is long polling, not a socket.** The feed is held open for up to 20 seconds per request,
  so a teammate's change lands within a second or two of the request being open, and presence is a
  15-second heartbeat. That is enough for a small board and costs nothing to run; a websocket or SSE
  service would be the next step for larger teams.
- Conflicts are resolved per task by the user, not merged field by field. No CRDT.
- Background Sync is not used, so the outbox drains when a tab is open and the app is online.
- Deletes are soft in the database but there is no undo in the UI.
- The demo password is public by design. Everything else is a real account with a real password.
- The free Neon plan suspends an idle database; the first request after a quiet spell can take a
  second or two.
- Service worker: navigations are network-first with a cached fallback, so a deploy reaches a
  returning visitor on their next load. Before that change a stale shell could survive one extra load.

## End-to-end tests

`npm run test:e2e` drives the deployed app with Playwright: it signs in as the demo owner, creates a
task, moves it between columns, deletes it, opens a task page with its comments, switches the board
to Arabic and back (including after a reload), and checks that a signed-out visitor lands on the
login page. It runs against `E2E_BASE_URL`, which defaults to the deployed URL, because the parts
worth testing end to end are the real session cookie, the real Postgres API and the service worker.
CI runs it on pushes to `main`, after Vercel has built that commit.

Two consequences worth knowing: the suite writes to the demo workspace (each test cleans up after
itself, and `npm run seed:demo` restores it), and it needs the demo accounts to exist.

One of those tests is a regression test for a bug the suite found: reload the board while a create is
still in flight and the same task used to appear twice. Creates are now idempotent. The client sends
the id it generated, `tasks.client_id` is unique per workspace, and the insert is an upsert, so a
retry after a lost response returns the existing row instead of adding a second one.

## Accessibility

`e2e/a11y.spec.ts` runs axe-core with the WCAG 2.0/2.1 A/AA rules against five states of the deployed
app: the login page, the board with real cards on it, the new-task form including its validation
error, the board in Arabic (which flips the document to RTL), and a task page with its comments. All
five come back with zero violations. axe is injected into the page at test time from a pinned
jsDelivr build rather than added as a dependency, because it is a tool that runs inside the browser,
not something the app ships.

The suite earned its place on the first run: it found a WCAG 2.5.3 (Label in Name) violation on the
card delete buttons, whose accessible name was "Delete <task>" while the visible text read "Delete
this task". The visible text is now just "Delete", which is part of the accessible name, and the
label still names the task for a screen reader. axe only covers the machine-checkable half of
accessibility; focus order, whether the alt text is meaningful, and whether the Arabic layout reads
well still need a person.

## Performance

Measured on 10 December 2026 against the deployed app, Lighthouse 13.8.0 in its default mobile
emulation, on the public entry page (the login screen):

| Category | Score |
| --- | --- |
| Performance | 99 |
| Accessibility | 100 |
| Best practices | 96 |
| SEO | 54 |

First contentful paint 0.9 s, largest contentful paint 0.9 s, total blocking time 90 ms, cumulative
layout shift 0. That is the login screen, not the board: the board needs a session, so measuring it
means signing in first. SEO scores low because this is a private board with no meta description,
which is not worth fixing for what the app is.

Re-run it before quoting any of this:

    npx lighthouse https://fieldnotes-ahmedbadara12s-projects.vercel.app/ \
      --only-categories=performance,accessibility,best-practices,seo --chrome-flags="--headless=new"

The numbers move with cold starts, so treat them as a snapshot, not a promise.

## Deploys and stale tabs

Every deploy replaces the hashed route chunks. A tab that was open before the deploy can ask for a
file the new deploy no longer has, which shows up as a route that never loads. `src/lib/chunkReload.ts`
wraps each lazy route: on a failed import it reloads the page once to pick up the new chunk names, and
if the same failure happens again inside ten seconds it lets the error boundary show it instead of
looping. The guard lives in `sessionStorage`, so it survives the reload but not the tab.

## Deploy

Vercel, connected to `main`. `vercel.json` rewrites `/api/:path*` to the single function in
`api/index.ts` (with the path in `__apiPath`) and everything else to `index.html`, so `/task/:id`
survives a hard refresh. `DATABASE_URL` is set in the project's environment variables. The service
worker is generated at build time by `vite-plugin-pwa`.
