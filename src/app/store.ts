import { configureStore } from '@reduxjs/toolkit'
import tasksReducer from '../features/tasks/tasksSlice'
import syncReducer from '../features/sync/syncSlice'
import authReducer from '../features/auth/authSlice'
import workspaceReducer from '../features/workspace/workspaceSlice'
import localeReducer from '../features/locale/localeSlice'

export const store = configureStore({
  reducer: {
    tasks: tasksReducer,
    sync: syncReducer,
    auth: authReducer,
    workspace: workspaceReducer,
    locale: localeReducer,
  },
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
export type AppThunk = (dispatch: AppDispatch, getState: () => RootState) => Promise<void> | void
