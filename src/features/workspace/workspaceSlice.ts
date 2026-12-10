import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { ApiWorkspace } from '../../app/apiClient'

const STORAGE_KEY = 'fieldnotes:workspace-id'

export interface WorkspaceState {
  currentId: string | null
}

function readStored(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(STORAGE_KEY)
}

function persist(id: string | null): void {
  if (typeof window === 'undefined') return
  if (id) window.localStorage.setItem(STORAGE_KEY, id)
  else window.localStorage.removeItem(STORAGE_KEY)
}

const workspaceSlice = createSlice({
  name: 'workspace',
  initialState: { currentId: readStored() } as WorkspaceState,
  reducers: {
    /** Keep the stored choice when it is still valid, otherwise fall back to the first board. */
    workspacesLoaded(state, action: PayloadAction<ApiWorkspace[]>) {
      const available = action.payload
      const stillValid = state.currentId && available.some((workspace) => workspace.id === state.currentId)
      if (stillValid) return
      const next = available[0]?.id ?? null
      state.currentId = next
      persist(next)
    },
    workspaceSelected(state, action: PayloadAction<string>) {
      state.currentId = action.payload
      persist(action.payload)
    },
  },
})

export const { workspacesLoaded, workspaceSelected } = workspaceSlice.actions
export default workspaceSlice.reducer
