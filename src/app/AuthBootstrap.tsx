import { useEffect } from 'react'
import { useAppDispatch, useAppSelector } from './hooks'
import { bootstrapAuth } from '../features/auth/authSlice'
import { workspacesLoaded } from '../features/workspace/workspaceSlice'

/**
 * Runs once on load: ask the server for the current session, then keep the
 * selected workspace valid against the workspaces the account can see.
 */
export default function AuthBootstrap() {
  const dispatch = useAppDispatch()
  const status = useAppSelector((state) => state.auth.status)
  const workspaces = useAppSelector((state) => state.auth.workspaces)

  useEffect(() => {
    if (status === 'idle') void dispatch(bootstrapAuth())
  }, [status, dispatch])

  useEffect(() => {
    if (status === 'authenticated') dispatch(workspacesLoaded(workspaces))
  }, [status, workspaces, dispatch])

  return null
}
