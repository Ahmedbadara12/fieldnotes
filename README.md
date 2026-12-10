# Fieldnotes — offline-first task board

A three-column task board that keeps working with no connection. Every change is written to
IndexedDB first, queued in an outbox, and pushed to a remote store when the network allows it.

**Live:** https://fieldnotes-ahmedbadara12s-projects.vercel.app
**Repo:** https://github.com/Ahmedbadara12/fieldnotes

## What it does

- **Board** (`/`) — Backlog / Today / Done columns, drag and drop between columns, plus arrow buttons
  on every card so the board is usable with a keyboard.
- **Task detail** (`/task/:id`) — edit title, notes, column and priority, or delete the task.
- **Filters** — free-text search and a priority filter, applied to all three columns.
- **Offline** — the app shell is precached by a service worker and the board opens with no network.
  Writes still land, and the outbox drains when the connection returns.
- **Sync status** — online/offline, how many changes are queued, when the last successful sync was,
  and a manual "Sync now".
- **Conflict handling** — when the server has a newer copy of a task this device has also edited, the
  app asks which version to keep instead of silently overwriting one.
- **Multi-tab** — two open tabs stay in step through a `BroadcastChannel`.

## Stack and why

| Piece | Why it is here |
| --- | --- |
| React 18 + TypeScript (strict) | UI plus a typed data model that survives the round trip through IndexedDB and HTTP |
| Vite + vite-plugin-pwa | Dev server and a Workbox-generated service worker with an app-shell precache |
| Redux Toolkit | Tasks, the outbox and conflicts are one store; reducers are where the sync rules live and where they are tested |
| idb | A promise wrapper over IndexedDB; the store is the device's source of truth |
| React Router 6 | Board, task detail, "How it works", 404 |
| react-hook-form + Zod | Task validation shared by the create and edit forms |
| restful-api.dev | A public REST sandbox used as the sync target: real verbs, real latency, real failures, no auth |
| Vitest + RTL + fake-indexeddb + MSW | Unit tests for the sync engine, real IndexedDB in tests, HTTP at the boundary |
| ESLint + GitHub Actions | Lint, typecheck, test, build on every push |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 46 tests
npm run lint
npm run typecheck
npm run build      # typecheck + production build + service worker
npm run preview    # serve the built app locally (service worker active)
```

## Structure

```
src/
  data/
    types.ts       Task, OutboxEntry, statuses, priority labels
    db.ts          IndexedDB schema + LocalRepo (load/save/remove tasks and outbox entries)
    remote.ts      RemoteApi adapter over restful-api.dev, namespaced per board
    syncEngine.ts  Pure sync logic: backoff, queue ordering, push, merge/conflict detection
    board.ts       Per-browser board id, id generation
  features/
    tasks/         tasksSlice.ts (state + reducers), thunks.ts (persist, flush, pull), schema.ts,
                   TaskForm, TaskCard, TaskColumn
    sync/          syncSlice.ts, SyncProvider.tsx (hydration, online/offline, timer, BroadcastChannel),
                   SyncBadge.tsx, ConflictPanel.tsx, broadcast.ts
  pages/           BoardPage, TaskPage, AboutPage, NotFoundPage
  components/      Layout, ErrorBoundary
  test/            MSW handlers, fake-indexeddb setup, render helpers
```

## The write path, in order

1. The user saves or moves a task.
2. The reducer updates state immediately and appends or collapses an outbox entry
   (`create`, `update` or `delete`) for that task.
3. The thunk writes the task and the outbox entry to IndexedDB.
4. `flushOutbox()` pushes every entry that is due to the remote, oldest first.
5. Success marks the task `synced` and removes the entry. Failure increments `attempts` and sets
   `nextAttemptAt` using exponential backoff (500 ms, 1 s, 2 s … capped at 30 s). After five attempts
   the task is marked `error` and the entry is dropped, so a broken network cannot spin forever.

The same task edited twice while offline produces **one** queued entry, not three: `queueEntry()`
collapses per task, and a `delete` always supersedes anything queued before it.

## Conflict rules

`mergeRemote()` runs on every pull:

| Local state | Remote copy | Result |
| --- | --- | --- |
| No local task | Any | Adopt the remote task |
| Local, nothing queued, remote newer | Newer `updatedAt` | Adopt the remote task |
| Local, change queued, remote newer | Newer `updatedAt` | **Conflict** — the user picks |
| Local, remote older | Older `updatedAt` | Keep local, the outbox will push it |

The choice is deliberate: last-write-wins is fine for a demo but wrong for a person's work, so the app
surfaces both versions.

## Tests

46 tests across 6 files:

- `data/db.test.ts` — the IndexedDB repository against `fake-indexeddb`: save, overwrite by id, delete,
  outbox round trip, meta, clear.
- `data/syncEngine.test.ts` — backoff curve and cap, due/sort rules, create, update-instead-of-create,
  delete, retry scheduling, the attempt ceiling, and every branch of `mergeRemote`.
- `features/tasks/tasksSlice.test.ts` — versioning, outbox collapsing, delete queuing, conflict
  recording and both conflict resolutions, filters.
- `features/tasks/schema.test.ts` — Zod rules and the form <-> input conversions.
- `features/tasks/TaskForm.test.tsx` — validation messages, valid submit, prefill, cancel.
- `pages/BoardPage.test.tsx` — columns, counts, search, priority filter, moving a card, adding a task.

## Known limits, stated plainly

- The sync backend is a **public sandbox** (`restful-api.dev`). Data is namespaced by a random
  per-browser board id, but it is not private storage and anyone could list it. Do not put real work
  in it. The `RemoteApi` interface is the seam where a real backend would plug in.
- No authentication and no multi-user sharing; "sync" means one person's devices.
- Conflicts are resolved per task by the user, not merged field by field. No CRDT.
- Background Sync is not used, so the outbox drains when a tab is open and the app is online.
- Deletes are hard deletes; there is no undo.

## Deploy

Vercel, connected to `main`. `vercel.json` sets the Vite preset and rewrites every path to
`index.html` so `/task/:id` survives a hard refresh. The service worker is generated at build time by
`vite-plugin-pwa`.
