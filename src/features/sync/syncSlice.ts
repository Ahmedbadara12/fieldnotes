import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { RootState } from '../../app/store'

export interface PresentPerson {
  userId: string
  displayName: string
}

export interface SyncStatusState {
  online: boolean
  syncing: boolean
  lastSyncedAt: string | null
  lastError: string | null
  /** Teammates with this board open, refreshed by the presence heartbeat. */
  present: PresentPerson[]
  /** Highest activity-feed id this tab has seen. */
  cursor: number
}

const initialState: SyncStatusState = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
  present: [],
  cursor: 0,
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
    presenceUpdated(state, action: PayloadAction<PresentPerson[]>) {
      state.present = action.payload
    },
    cursorAdvanced(state, action: PayloadAction<number>) {
      state.cursor = action.payload
    },
    liveCleared(state) {
      state.present = []
      state.cursor = 0
    },
  },
})

export const { onlineChanged, syncStarted, syncFinished, syncFailed, presenceUpdated, cursorAdvanced, liveCleared } =
  syncSlice.actions

export const selectSync = (state: RootState) => state.sync

export default syncSlice.reducer
