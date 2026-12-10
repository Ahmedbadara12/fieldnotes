# Fieldnotes — study guide

This is the document to read before an interview about this project, and to read again the night
before. It explains what the code does, why each piece is there, what was rejected, and where the
sharp edges are. If you can explain the five hard problems in section 5 without notes, you can defend
the whole thing.

Live: https://fieldnotes-ahmedbadara12s-projects.vercel.app
Demo: `owner@demo.fieldnotes.dev` / `demo-password-2026` (and `member@…` for the same board)

---

## 1. What it is, in one paragraph

Fieldnotes is a task board for a small team that keeps working when the network does not. You sign in,
you belong to one or more workspaces, and each workspace has a board of tasks with comments and an
activity feed. Edits are written to IndexedDB on the device first, queued in an outbox, and pushed to
a Postgres-backed API. The server versions every task, so two people editing the same card cannot
silently overwrite each other: the loser gets a `409` with the current row, and the app shows both
versions and asks which to keep. While the board is open, a long poll on the activity feed pulls in
teammates' changes and a presence heartbeat shows who else is looking at it.

## 2. The 90-second pitch

> "It's an offline-first task board with a real backend. The interesting part is that the device is the
> source of truth for editing and the server is the source of truth for sharing, and those two claims
> fight. I handle it with an outbox and optimistic concurrency: every local edit is queued and pushed,
> every push carries the version the server last confirmed, and a stale push is rejected with a 409
> that carries the current row. The UI then shows both versions and lets the person decide, because
> last-write-wins is fine for a demo and wrong for someone's work. The backend is a single Vercel
> function over Postgres with session auth, workspace membership checked on every route, and an
> append-only event log that also powers the live board through long polling."

## 3. Architecture

```
Browser
  React + Redux Toolkit
    auth slice        session user, workspaces, role
    workspace slice   which board is open (persisted in localStorage)
    tasks slice       tasks, outbox, conflicts, filters
    sync slice        online, last sync, presence, event cursor
  IndexedDB (idb)     one database per workspace: tasks + outbox
  Service worker      app shell precache, network-first navigations
        │
        │  fetch /api/*  (session cookie, same-origin)
        ▼
Vercel Function  api/index.ts  →  server/app.ts (router)
  server/http.ts    Request/Response helpers, same-origin guard, field parsing
  server/auth.ts    scrypt hashing, session tokens (hash stored), cookie helpers
  server/db.ts      pg Pool + withTransaction, behind a tiny Queryable seam
        │
        ▼
Postgres (Neon, free tier)
  users, sessions, workspaces, memberships,
  tasks, task_events, comments, presence, login_attempts
```

Request lifecycle for one edit:

1. `TaskForm` validates with Zod, dispatches `saveTask`.
2. `tasksSlice.taskSaved` updates state immediately and appends or collapses an outbox entry.
3. `thunks.saveTask` writes the task and the entry to IndexedDB, then calls `flushOutbox`.
4. `processOutbox` pushes due entries oldest-first through `apiRemote` (`POST` or `PATCH` with
   `serverVersion`).
5. Success stores the returned version and marks the task `synced`. `409` parks it as a conflict.
   A network failure increments `attempts` and schedules a retry with exponential backoff.
6. The server writes the row, bumps `version`, and appends a `task_events` row in the same transaction.

## 4. Every dependency, and why

| Dependency | Why it is here | What I rejected, and why |
| --- | --- | --- |
| React 18 | Component model the roles ask for; the app is one long-lived screen with local state | Angular (what I know best, but the market here asks for React), Svelte (smaller hiring pool) |
| TypeScript strict | The data crosses IndexedDB, HTTP and Redux; the compiler is the only thing keeping the three shapes honest | Plain JS: the conflict payload alone would be a runtime bug waiting to happen |
| Vite | Fast dev server, and `tsc -b && vite build` fails the build on type errors | CRA (unmaintained), Next.js (no SSR need; the board is behind auth and lives on the client) |
| Redux Toolkit | The outbox, conflicts and sync status are cross-cutting state read by several components; reducers are pure and directly unit-tested | Zustand (fine, but the sync rules want a reducer with tests), React Query (would own server state but not the offline outbox), Context (re-renders the whole board on every keystroke) |
| idb | A 1 kB promise wrapper over IndexedDB; transactions and indexes without the callback pyramid | localStorage (synchronous, 5 MB, no structured clone), Dexie (more features than needed) |
| React Router 6 | Real URLs for board, task, sign in, register, about | Hand-rolled routing (no reason to) |
| react-hook-form + Zod | Validation on the client without re-rendering per keystroke; the same Zod schema is unit-tested | Controlled forms (verbose), Yup (Zod's types are better) |
| vite-plugin-pwa | Generates the Workbox service worker and the manifest at build time | Hand-written service worker (cache invalidation by hand is a bug farm) |
| pg | Plain SQL; every query is visible where it runs | Prisma (generated client, migrations, heavier cold start), Drizzle (nice, but the schema is small) |
| Vercel Functions | One function serves the whole API; the same repo deploys the client | Express on a VPS (a second thing to keep alive), Supabase client-side SDK (authorisation would live in the client) |
| Node `scrypt` | Memory-hard password hashing with no native build step in a serverless runtime | bcrypt (native build), argon2 (native build); both are fine on a server, awkward on Vercel |
| Vitest + RTL | Fast, Vite-native, and RTL tests behaviour rather than internals | Jest (slower with Vite, extra config) |
| MSW | Intercepts HTTP at the boundary, so the sync engine is tested against realistic responses | Mocking `fetch` by hand (leaks implementation details) |
| PGlite | Real Postgres in-process for API tests, no Docker, no network | Mocking the database (then the SQL is untested, which is where the bugs are) |
| fake-indexeddb | The real IndexedDB API in Node | Mocking the repo (then the schema is untested) |

## 5. The hard problems

### 5.1 Two people editing one task (optimistic concurrency)

**The problem.** Both laptops have the task at version 3. A saves first; B saves two seconds later.
With a plain `UPDATE`, B wins and A's work disappears with no trace.

**The naive fix and why it fails.** Last-write-wins by `updatedAt` is what most demos do. It is
invisible data loss: nobody gets an error, and the person whose text vanished cannot even prove it
existed.

**What the code does.** Every task row has a `version` integer. A `PATCH` must send the version the
client last saw:

```sql
UPDATE tasks
   SET title = COALESCE($3, title), ..., version = version + 1, updated_at = now()
 WHERE id = $1 AND workspace_id = $2 AND version = $4
RETURNING ...
```

If no row comes back, the server re-reads the current row and answers `409 version_conflict` with it
attached. The client turns that into a `ConflictError` carrying the server's task, parks the local copy
as `conflict`, and the panel shows both versions. Choosing "keep mine" adopts the server's version
number and re-queues the edit, so the retry is allowed to overwrite; choosing "take theirs" replaces
the local copy and drops the queued edit.

**The trade-off.** A `428` when the version is missing (rather than defaulting to "force") makes the
contract explicit; an old client cannot silently overwrite. The cost is that every update needs a read
first, which is one extra round trip on a conflict and none in the happy path.

### 5.2 The outbox (offline writes without duplicates)

**The problem.** The user edits while offline. The edit must survive a reload, must eventually reach
the server, and must not be applied twice if a response is lost.

**What the code does.** One outbox entry per task, not per keystroke: `queueEntry` collapses. A create
followed by three edits is still one create; a delete supersedes everything queued before it. Entries
carry `attempts` and `nextAttemptAt`; failures back off 500 ms → 1 s → 2 s … capped at 30 s, and after
five attempts the task is marked `error` and the entry is dropped rather than spinning forever.

**Why not Background Sync.** The Background Sync API would drain the outbox with the tab closed, but it
is Chromium-only and the failure modes are hard to observe. The outbox drains on the interval, on
`online`, on tab focus, and after every write — which covers the realistic cases and stays debuggable.

**The trade-off.** An entry that exhausts its attempts leaves a task marked "Not synced" that the user
must retry manually (editing it re-queues). That is deliberate: silent retries forever hide a real
problem.

### 5.3 Conflicts found on pull, not only on push

**The problem.** A push conflict is easy: the server says no. But a device that has queued edits can
also *pull* a newer server copy of the same task, and silently adopting it would throw away the queued
edit.

**What the code does.** `mergeRemote` compares the server's `version` with the local `serverVersion`:

| Local state | Server copy | Result |
| --- | --- | --- |
| No local task | Any | Adopt |
| Local, nothing queued, server newer | `version > serverVersion` | Adopt |
| Local, edit queued, server newer | `version > serverVersion` | **Conflict** |
| Local, server not newer | Same or older | Keep local, outbox pushes it |

**A bug worth telling in an interview.** The first version keyed conflicts by the *server's* task id
while the board is keyed by the *local* id. For a task created on this device those differ, so the
conflict was recorded where the panel could not find it and "keep mine" had nothing to re-queue. The
fix was to key conflicts by the local id and to adopt the server's version number when keeping the
local edit. It is the kind of bug unit tests only catch if they exercise the local-id/server-id split,
which the `ConflictPanel` test now does.

### 5.4 Live updates without a websocket server

**The problem.** Two people on the same board should see each other's changes while both are looking
at it. A websocket needs a stateful server; the API is a serverless function that dies after each
request.

**What the code does.** The activity log (`task_events`) is already append-only with a monotonic id.
`GET /api/workspaces/:id/events?since=N&wait=20` holds the request open for up to 20 seconds, checking
once a second, and returns as soon as a row appears with a cursor. The client keeps that poll open in a
loop; when events arrive it re-reads the board (`pullRemote`) rather than trusting event payloads, so
the task list stays the single source of truth. Presence is a separate 15-second heartbeat and a
45-second window.

**The trade-off.** Each open board holds a function invocation for up to 20 seconds. On a small team
that is nothing; at a thousand concurrent boards it is expensive and a websocket or SSE service
(Ably, Pusher, or a small Node process) is the right answer. Saying that out loud is better than
pretending long polling scales.

**Why not SSE.** Vercel's Node functions can stream, but the request still has a maximum duration and
the client would need reconnect logic anyway. Long polling gives the same latency for this workload
with less machinery, and the cursor design means switching to SSE later is a server change, not a
client rewrite.

### 5.5 Workspace isolation and authorisation

**The problem.** Multi-tenant data with a session cookie is one forgotten `WHERE` away from leaking
another team's board.

**What the code does.** Every workspace route calls `requireMembership(db, userId, workspaceId)`
before touching data, and every query also filters on `workspace_id`. Outsiders get `404`, not `403`,
so the API does not confirm that a board exists. Invites are owner-only (`403 owner_required`).
Owners and members are the two roles; the role is read from `memberships`, never from the client.

**Tested, not assumed.** The API suite signs up two accounts and checks that the outsider gets `404`
on list, create, patch and comments, that a member can work in the board after an invite, and that a
member cannot invite.

**The demo exception.** Shared demo accounts are flagged `is_demo`; the API refuses to let them create
workspaces or invite anyone, and refuses to let them be invited into a real board. A public password is
acceptable only if the account cannot reach anything but the demo board.

### 5.6 Sessions without a native dependency

`scrypt` from the Node standard library: 16-byte salt, 64-byte key, stored as `scrypt$salt$hash`. The
session token is 32 random bytes; only its SHA-256 hash is stored, so a database dump does not hand out
live sessions. Cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production. Writes also check the
`Origin` header against the host. Registration is limited to 5 per IP per hour and login to 10 failures
per email per 15 minutes, counted in `login_attempts`.

## 6. Data model decisions

- **Soft delete on tasks** (`deleted_at`) so an activity feed entry never points at a row that vanished.
- **`task_events` is append-only** and doubles as the live-board cursor. Payload is JSON so the shape
  can grow without a migration.
- **`presence` is heartbeats, not sessions**: a row is meaningful only while `last_seen` is recent.
  Deleting is unnecessary; the query filters by window.
- **`memberships` is the only place a role lives**, with `(workspace_id, user_id)` as the primary key,
  so "is this person in this board" is one index lookup.
- **Ids are uuid v4 from Postgres** (`gen_random_uuid()`), not sequential integers, so an id in a URL
  says nothing about how many boards exist.

## 7. Testing strategy

| Layer | Tool | What it proves |
| --- | --- | --- |
| Sync engine (pure) | Vitest | Backoff curve, queue ordering and collapsing, create/update/delete, merge and conflict branches |
| API | Vitest + PGlite | Real SQL against real Postgres: auth, isolation, owner-only invites, 409 payload, feed ordering, presence, long-poll cursor, demo restrictions, cross-origin rejection |
| Local storage | Vitest + fake-indexeddb | The repository round-trips tasks, outbox and meta |
| HTTP boundary | MSW | The API adapter sends the version it saw and maps 409 into a ConflictError |
| Components | RTL | Forms validate, the board filters and moves, the conflict panel shows both versions, sign-in shows server errors |

Deliberately not tested: pixel-level layout (no screenshot tests yet), and the service worker (it is
generated by Workbox; testing generated code has poor value per hour).

## 8. Accessibility and internationalisation — honest status

Done: English and Arabic with RTL (see below); a skip link; a label on every control (some visually hidden); `aria-live` regions for sync state,
presence and card moves, so a move is announced even though drag and drop is silent to a screen
reader; keyboard buttons on every card for moving between columns, so drag and drop is never the only
way; focus moved to the `main` landmark on every route change with a per-route document title
(`RouteAnnouncer`); `role="alert"` on form errors; semantic landmarks (`header`, `main`, `nav`, and a
`region` per column); and interactive control borders at 3:1 against their surface (measured against
the palette, not eyeballed — the decorative card border stays quieter on purpose).

### Internationalisation, and why it was not a checkbox

The board runs in English and Arabic. The interesting parts, and the ones worth being able to defend:

- **One dictionary, one hook.** `src/lib/i18n.ts` holds both locales as flat key maps, typed so a
  missing key fails the build rather than rendering `undefined` at runtime. `useT()` reads the locale
  from Redux and returns a bound translator; every visible string goes through it, including
  `aria-label`s and live-region announcements.
- **Direction is a document property, not a stylesheet.** Switching sets `dir` on `<html>`
  (`LocaleSync`), and the CSS uses logical properties. The alternative — a second RTL stylesheet, or
  `[dir='rtl']` overrides for each rule — doubles the surface that can drift.
- **Validation text is per locale.** Zod messages are captured when the schema is built, so the schema
  is a factory (`makeTaskFormSchema(t)`) memoised on the translator. A module-scope schema would have
  frozen English into every form.
- **Digits.** Arabic-Indic numerals in dates next to Latin counts in the same sentence look like a
  bug, so dates format with `ar-EG-u-nu-latn`.
- **Arrows follow the reading direction.** The move buttons swap `←`/`→` per locale, because a
  right-pointing arrow means "next" in LTR and "back" in RTL.
- **Tests.** `features/locale/locale.test.tsx` asserts the flip of `lang`/`dir`, persistence, restore
  on load, and translated chrome, so RTL cannot silently regress.

Still honest gaps: no native-speaker review of the Arabic copy beyond the project's own user; the
locale is per device, not stored on the account; no automated visual RTL check in CI (the layout was
inspected in a browser by hand); and the about page's long-form copy is translated but not
professionally edited.

## 9. Interview questions, with answers

**Why not React Query?** It would own server state well, but the interesting state here is the outbox
and the conflicts, which are local-first and not a cache. Mixing both models would leave two owners of
"the task". RTK keeps one store with pure reducers I can test directly.

**Why not Next.js?** Everything meaningful is behind auth and lives on the client; server rendering a
board that does not exist until the session is known buys nothing. The API is a Vercel function either
way.

**How does the app behave with two tabs open?** Both tabs share IndexedDB, so a `BroadcastChannel`
message tells the other tab what changed, and the outbox is collapsed per task so the two tabs cannot
double-push the same create.

**What happens if the database is down?** Reads fail, the board keeps working from IndexedDB, writes
queue, and the badge says the sync failed. Nothing is lost; it drains when the database returns.

**What breaks first at scale?** Long polling: each open board holds a function for up to 20 seconds.
After that, the `task_events` table grows without bound and the feed query would need partitioning or
a retention window.

**How would you add a read-only role?** `memberships.role` already has a check constraint; add
`'viewer'`, extend `requireMembership` to return the role, and gate the mutating routes on
`role !== 'viewer'`. The client hides the buttons, but the server is the authority either way.

**Why is the version on the client at all?** Because the client is the one that knows what it edited.
The server cannot tell "stale write" from "deliberate overwrite" without being told what the writer
believed it was editing.

**Why store a hash of the session token?** A leaked database then gives an attacker nothing usable, the
same reason passwords are hashed. The cost is that a session cannot be looked up by token, only by
hash — which is exactly what the query does.

**What would you do differently?** Put the conflict identity (local id vs server id) in one place from
the start; it cost a bug. And add Playwright on day one, because the two-user flow is the product and
it was only verified by hand.

**How do you know the demo cannot reach real data?** Three layers: `is_demo` blocks creating
workspaces and inviting, the invite route refuses demo invitees, and the seed script deletes any other
workspace the demo accounts own. The API tests cover the first two; the third is a script.

### 5.7 Deploy skew: the tab that was open during a deploy

Lazy routes mean the browser asks for a chunk file by a name that contains a content hash. A deploy
publishes new hashes and drops the old files, so a tab opened before the deploy requests a file that
now 404s and the route never mounts — the error boundary shows "This board hit an error" while
nothing is actually wrong with the data. `loadWithRetry` (in `src/lib/chunkReload.ts`) catches the
failed dynamic import, reloads once so the tab picks up the new `index.html`, and stamps a guard in
`sessionStorage`. A second failure inside ten seconds means the reload did not help, so it rethrows
and the boundary owns it. The guard window is the interesting part: without it, a genuinely broken
chunk would reload forever.

### 5.8 What the end-to-end pass found

The Playwright suite drives the deployed app rather than a mock, and the first thing it caught was a
real defect: create a task and reload the page quickly, and the same task can appear twice. The
mechanism is worth understanding, because it is the classic distributed-systems trap in a small
costume. The client generates a local id; the server generates the id that matters. The outbox sends
the create, the server commits it, and the response is lost in the reload. The outbox, still holding
a pending create, retries and the server happily inserts a second row. Meanwhile a pull has brought
the first row down, so the board shows both.

The fix is to make the create idempotent. The client sends the id it generated, `tasks.client_id` is
unique per workspace (`UNIQUE (workspace_id, client_id) WHERE client_id IS NOT NULL`), and the insert
is `ON CONFLICT ... DO UPDATE` returning the existing row, with `xmax = 0` telling the server whether
it actually inserted so the audit event is not written twice. A retry then converges on one row. The
client sends the key only when its local id is a real uuid, because the fallback id generator is not
one. The Playwright test that found the bug is now a regression test for the fix.

## 10. Weaknesses, stated plainly

1. Real-time is long polling, not a socket. Fine for a team, not for a thousand boards.
2. Conflicts are resolved per task, not merged field by field. No CRDT, no operational transform.
3. The outbox drains only while a tab is open and online.
4. No Arabic locale or RTL layout yet; no axe in CI; the drag-and-drop has no screen-reader
   announcement.
5. Soft-deleted tasks are never purged; the table grows.
6. One Neon free-tier database holds both the demo and real accounts, separated by the `is_demo` rule
   rather than by infrastructure.
7. No rate limit on general API traffic (only on register and login).

## 11. How to demo it in three minutes

1. Open the board as `owner@demo.fieldnotes.dev`. Point at the presence line: "Only you here".
2. Sign in as `member@…` in a second browser. The owner's tab now says "Also here: Demo Member" without
   a reload.
3. Move a card in the member's window. It appears in the owner's window within a second or two.
4. Open DevTools → Network → Offline. Add a task. It shows "Queued". Go back online: it flips to
   "Synced", and the activity feed records it.
5. In the task page, post a comment; it shows the author and time from the server.
6. Explain the 409 path from the conflict panel: it is the reason two people cannot silently overwrite
   each other.

## 12. Coming from Angular — the concept map

| Angular | Here |
| --- | --- |
| Module / standalone component | Component file, no module system |
| Service with `providedIn: 'root'` | Redux slice + thunks (state), or a plain module (logic) |
| `HttpClient` + interceptors | `apiClient.ts` (`fetch` wrapper) + thunks |
| RxJS `BehaviorSubject` | Redux state + `useSelector` |
| `*ngIf` / `*ngFor` | `{condition && …}` / `.map()` |
| Reactive forms | react-hook-form + Zod |
| Route guards (`CanActivate`) | `RequireAuth` component wrapper; the server still enforces |
| `OnPush` change detection | React re-renders on state change; `useMemo`/`useCallback` for expensive work |
| DI container | Module imports; `useAppDispatch`/`useAppSelector` for store access |
