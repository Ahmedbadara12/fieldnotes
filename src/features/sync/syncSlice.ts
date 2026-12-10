import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { RootState } from '../../app/store'

export interface SyncStatusState {
  online: boolean
  syncing: boolean
  lastSyncedAt: string | null
  lastError: string | null
}

const initialState: SyncStatusState = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
}

const syncSlice = createSlice({
  name: 'sync',
  initialState,
  reducers: {
    onlineChanged(state, action: PayloadAction<boolean>) {
      state.online = action.payload
    },
    syncStarted(state) {
      state.syncing = true
      state.lastError = null
    },
    syncFinished(state, action: PayloadAction<{ at: string }>) {
      state.syncing = false
      state.lastSyncedAt = action.payload.at
    },
    syncFailed(state, action: PayloadAction<string>) {
      state.syncing = false
      state.lastError = action.payload
    },
  },
})

export const { onlineChanged, syncStarted, syncFinished, syncFailed } = syncSlice.actions

export const selectSync = (state: RootState) => state.sync

export default syncSlice.reducer
