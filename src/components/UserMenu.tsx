import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import { logoutUser } from '../features/auth/authSlice'
import { workspaceSelected } from '../features/workspace/workspaceSlice'

export default function UserMenu() {
  const t = useT()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const workspaces = useAppSelector((state) => state.auth.workspaces)
  const currentId = useAppSelector((state) => state.workspace.currentId)

  if (!user) return null

  return (
    <div className="user-menu">
      {workspaces.length > 1 ? (
        <div className="field field--inline">
          <label className="sr-only" htmlFor="workspace-switcher">
            {t('auth.workspace')}
          </label>
          <select
            id="workspace-switcher"
            className="select"
            value={currentId ?? ''}
            onChange={(event) => dispatch(workspaceSelected(event.target.value))}
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <span className="muted">{workspaces[0]?.name}</span>
      )}
      <span className="user-menu__name" title={user.email}>
        {user.displayName}
      </span>
      <button type="button" className="btn btn--ghost" onClick={() => void dispatch(logoutUser())}>
        {t('common.signOut')}
      </button>
    </div>
  )
}
