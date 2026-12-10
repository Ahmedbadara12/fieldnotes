import { useAppSelector } from '../app/hooks'

/**
 * Who else has this board open. Driven by the presence heartbeat, so it says
 * "right now", not "at some point today".
 */
export default function Presence() {
  const present = useAppSelector((state) => state.sync.present)
  const me = useAppSelector((state) => state.auth.user)
  const status = useAppSelector((state) => state.auth.status)

  if (status !== 'authenticated') return null

  const others = present.filter((person) => person.userId !== me?.id)
  const label =
    others.length === 0
      ? 'Only you here'
      : `Also here: ${others.map((person) => person.displayName).join(', ')}`

  return (
    <p className="presence" aria-live="polite">
      <span aria-hidden="true">{others.length === 0 ? '· ' : '● '}</span>
      {label}
    </p>
  )
}
