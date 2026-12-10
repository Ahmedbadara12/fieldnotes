# Fieldnotes — study guide

Everything here is true of the code in this repository. If you change the code, change this file.

## The 60-second pitch

"Fieldnotes is an offline-first task board. IndexedDB is the source of truth on the device and the
network is an optional side channel: every write goes into a persistent outbox and is pushed to a
remote store when the connection allows, with exponential backoff and a retry ceiling. When a pull
finds a newer server copy of a task this device has also edited, the app does not silently
last-write-wins — it asks which version to keep. It is React and TypeScript, Redux Toolkit holds the
board and the outbox, a Workbox service worker precaches the shell so it opens offline, and two tabs
stay in step over a BroadcastChannel. 46 tests, including the sync engine against a fake IndexedDB
and the HTTP boundary with MSW."

## The architecture in one picture

```
        user action
             │
             ▼
   Redux reducers  ──► tasksSlice: items, outbox, conflicts   (pure, fully tested)
             │
             ├──► IndexedDB (idb)  tasks + outbox + meta      ← the device's truth
             │
             └──► SyncProvider
                     ├─ flushOutbox()  → syncEngine.processOutbox() → RemoteApi (HTTP)
                     ├─ pullRemote()   → syncEngine.mergeRemote()   → adopt or conflict
                     ├─ online/offline + 15s timer + visibilitychange
                     └─ BroadcastChannel ──► other tabs
```

Three rules make it work:

1. **Local first.** Nothing waits for the network to render. A write is committed to Redux and
   IndexedDB before any HTTP happens.
2. **The outbox is durable.** It lives in IndexedDB, so closing the tab mid-sync loses nothing.
3. **Sync logic is pure and injected.** `processOutbox(entries, tasks, ctx)` takes the repo, the
   remote and a clock, so it can be tested without a browser, a server or a timer.

## Why each dependency is in package.json

- **@reduxjs/toolkit** — one store for tasks, outbox and conflicts. The sync rules live in reducers
  (`queueEntry`, `conflictResolved`) where they are cheap to test, instead of being spread across
  components.
- **react-redux** — typed `useAppDispatch` / `useAppSelector` via `withTypes`.
- **idb** — IndexedDB's native API is event-based; `idb` gives promises and typed stores
  (`DBSchema`), so `db.ts` stays readable and the schema is checked by TypeScript.
- **vite-plugin-pwa (Workbox)** — generates the service worker, precaches the built shell, and keeps
  the API out of the cache (`NetworkOnly`) so sync always sees the real server.
- **react-router-dom** — board, task detail, explainer, 404, with lazy routes.
- **react-hook-form + Zod** — one schema for create and edit; RHF keeps the form uncontrolled.
- **Vitest + RTL + fake-indexeddb + MSW** — `fake-indexeddb` gives a real IndexedDB implementation in
  Node, so the repository tests are not mocks; MSW intercepts `restful-api.dev` at the network
  boundary so the sync engine is exercised end to end.

## Three problems worth talking about

### 1. A lost response must not strand a task

If a `create` reaches the server but the response never arrives, the client has no remote id. Retrying
the create would duplicate the task; skipping it would lose the task forever.

Fix: `processOutbox()` treats the operation as a *desired end state*, not a command. If the task has no
`remoteId`, it creates; if it has one, it updates. A queued `update` for a task with no remote id
therefore becomes a create, and a `create` for a task that already has an id becomes an update. The
outbox also collapses per task — a create followed by five edits is one entry — so retries cannot pile
up duplicate work.

### 2. Detecting a conflict without server-side versioning

The demo backend has no ETags and no version column, so "someone else changed this" has to be derived
client-side. The task carries `updatedAt` and a local `version`; the outbox tells you which tasks have
unsent work.

`mergeRemote(local, remote, pendingIds)` compares timestamps: a newer remote copy with **no** pending
local work is simply adopted; a newer remote copy **with** pending local work is a conflict and both
versions are kept until the user chooses. That is a deliberate trade: `updatedAt` depends on device
clocks, so two devices with badly skewed clocks can disagree about which copy is newer. A real backend
would return a monotonically increasing version or an ETag and the comparison would be exact. I would
say exactly that in an interview rather than claiming this is a solved distributed-systems problem.

### 3. Testing offline behaviour without a browser or a clock

The sync engine is the risky part, and it is the easiest to get wrong with "works on my machine"
testing. Two choices make it testable:

- **Inject the clock.** `processOutbox` takes `ctx.now`. Retry timing is asserted as arithmetic
  (`attempt 1 → next attempt in 500 ms`) instead of a real `setTimeout`.
- **Inject the edges.** `ctx.repo` is the four IndexedDB methods it needs and `ctx.remote` is the
  `RemoteApi` interface, so tests use small fakes and can make the network fail on demand
  (`create: vi.fn(async () => { throw new Error('offline') })`).

The repository itself is tested against `fake-indexeddb`, not a mock, so the schema and the key paths
are real.

## Questions an interviewer will ask, with honest answers

**Why IndexedDB and not localStorage?**
localStorage is synchronous, string-only and blocks the main thread; it is fine for a token, wrong for
a list of tasks that grows. IndexedDB is asynchronous, stores structured objects, and can be queried
by key. The outbox in particular needs to survive a crash mid-write, which IndexedDB gives us.

**Why not use a library like Redux Offline or TanStack Query's persistence?**
For this size, the engine is about 120 lines of pure logic that I can explain line by line, and the
whole point of the project was to show that logic rather than hide it behind a plugin. A library would
be a reasonable call on a bigger app with more entities.

**What happens if the user closes the tab while a sync is in flight?**
Nothing is lost. The task and its outbox entry were written to IndexedDB before the request started.
On the next load, `hydrateBoard()` reads both and `flushOutbox()` retries anything still queued.

**Why not just retry forever?**
Because a permanently failing write would block the queue and hide a real bug. After five attempts the
task is marked `error`, the entry is dropped, and the card shows "Not synced" so the user knows. The
queue keeps moving for everything else.

**How do two tabs stay in sync?**
`BroadcastChannel`. When a tab writes, it posts the saved task; other tabs adopt it into their store.
That is instant and local, and it is separate from the server sync — the server is still the long-term
copy, the channel just stops two tabs from disagreeing on screen.

**What is the biggest weakness of the design?**
Clock-based conflict detection, and the fact that a task's identity is a client-generated id. A real
product would use server-assigned versions and probably a CRDT or field-level merge. I would also move
the demo remote behind a real API with auth before calling it multi-device.

**How would you add authentication and per-user boards?**
The `RemoteApi` interface is the seam: add an `Authorization` header, replace the per-browser board id
with the user's id, and add a 401 path that pauses the outbox instead of retrying. Nothing in the
reducers or components would change.

**How do you test the service worker?**
I do not, in unit tests — it is generated by Workbox and only exists in a production build. The
offline behaviour is verified by running `npm run build && npm run preview`, going offline in
DevTools, and reloading: the shell loads from cache and writes still land in IndexedDB. That is a
manual check, and it is the honest answer.

**What is the accessibility story?**
The board is not drag-only: every card has arrow buttons with accessible names ("Move Check the fence
to Today"), columns are labelled regions, the sync status is a live region, form errors are
`role="alert"` and tied to their inputs, and the whole board is reachable by keyboard. Not verified
with a screen reader by hand — I would say so.

**What would you do with another week?**
Background Sync so the outbox drains with no tab open, an undo for deletes instead of hard deletes, a
proper pull-merge on `visibilitychange` with a version column on the server, and Playwright for one
offline end-to-end path.

## Where to look for what

| Concept | File |
| --- | --- |
| Task and outbox types | `src/data/types.ts` |
| IndexedDB schema and repository | `src/data/db.ts` |
| Remote adapter (the seam) | `src/data/remote.ts` |
| Backoff, push, merge rules | `src/data/syncEngine.ts` |
| Reducers and outbox collapsing | `src/features/tasks/tasksSlice.ts` |
| Persist / flush / pull / resolve | `src/features/tasks/thunks.ts` |
| Hydration, timers, online state, tabs | `src/features/sync/SyncProvider.tsx`, `broadcast.ts` |
| Conflict UI | `src/features/sync/ConflictPanel.tsx` |
| Service worker config | `vite.config.ts` (`VitePWA`) |
| Test harness | `src/test/setup.ts`, `src/test/server.ts`, `src/test/utils.tsx` |
