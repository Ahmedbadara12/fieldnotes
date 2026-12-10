import { Link } from 'react-router-dom'

export default function AboutPage() {
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>How this board works</h1>
          <p className="muted">
            Fieldnotes is offline-first: the device is the source of truth and the network is an
            optional side channel.
          </p>
        </div>
      </div>

      <section className="card stack">
        <h2>Write path</h2>
        <ol>
          <li>The action updates Redux, so the screen changes immediately.</li>
          <li>The task is written to IndexedDB, which survives reloads and lost connections.</li>
          <li>A matching entry lands in the outbox: create, update or delete, with a timestamp.</li>
          <li>The outbox flushes to the remote store when the network allows it.</li>
        </ol>
      </section>

      <section className="card stack">
        <h2>Failure and conflict rules</h2>
        <ul>
          <li>Every failed push increments an attempt counter and schedules the next try with exponential backoff (500 ms, 1 s, 2 s … capped at 30 s).</li>
          <li>After five failed attempts the task is marked <strong>Not synced</strong> instead of retrying forever.</li>
          <li>A queued create is never lost: if the record already exists remotely the push becomes an update, and an update without a remote id becomes a create.</li>
          <li>Each push carries the version the server last confirmed. If someone else saved first, the server answers 409 with their version and the app asks which one to keep instead of overwriting silently.</li>
          <li>Two open tabs stay in step through a BroadcastChannel, with no server round trip.</li>
        </ul>
      </section>

      <section className="card stack">
        <h2>What is stored where</h2>
        <p className="muted">
          Tasks and the outbox live in IndexedDB on this device, in a database per workspace. The
          server is the Fieldnotes API: Postgres behind session auth, with every request scoped to
          a workspace you are a member of. The service worker caches the app shell, so the board
          opens with no connection at all, and queued edits push when the network comes back.
        </p>
        <p>
          <Link to="/">Back to the board</Link>
        </p>
      </section>
    </div>
  )
}
