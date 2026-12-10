import { configureStore } from '@reduxjs/toolkit'
import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import tasksReducer, { type TasksState } from '../features/tasks/tasksSlice'
import syncReducer, { type SyncStatusState } from '../features/sync/syncSlice'

export function makeStore(preloaded?: { tasks?: Partial<TasksState>; sync?: Partial<SyncStatusState> }) {
  return configureStore({
    reducer: { tasks: tasksReducer, sync: syncReducer },
    preloadedState: {
      tasks: { ...(tasksReducer(undefined, { type: 'init' }) as TasksState), ...preloaded?.tasks },
      sync: { ...(syncReducer(undefined, { type: 'init' }) as SyncStatusState), ...preloaded?.sync },
    },
  })
}

export function renderWithProviders(
  ui: ReactElement,
  options: { route?: string; preloaded?: Parameters<typeof makeStore>[0] } = {},
) {
  const store = makeStore(options.preloaded)
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Provider store={store}>
        <MemoryRouter initialEntries={[options.route ?? '/']}>{children}</MemoryRouter>
      </Provider>
    )
  }
  return { store, ...render(ui, { wrapper: Wrapper }) }
}
