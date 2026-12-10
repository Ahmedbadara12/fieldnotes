import { configureStore } from '@reduxjs/toolkit'
import tasksReducer from '../features/tasks/tasksSlice'
import syncReducer from '../features/sync/syncSlice'

export const store = configureStore({
  reducer: { tasks: tasksReducer, sync: syncReducer },
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
export type AppThunk = (dispatch: AppDispatch, getState: () => RootState) => Promise<void> | void
