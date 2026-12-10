import { configureStore } from '@reduxjs/toolkit'
import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import tasksReducer, { type TasksState } from '../features/tasks/tasksSlice'
import syncReducer, { type SyncStatusState } from '../features/sync/syncSlice'
import authReducer, { type AuthState } from '../features/auth/authSlice'
import workspaceReducer, { type WorkspaceState } from '../features/workspace/workspaceSlice'
import localeReducer, { type LocaleState } from '../features/locale/localeSlice'

export interface PreloadedState {
  tasks?: Partial<TasksState>
  sync?: Partial<SyncStatusState>
  auth?: Partial<AuthState>
  workspace?: Partial<WorkspaceState>
  locale?: Partial<LocaleState>
}

export function makeStore(preloaded?: PreloadedState) {
  return configureStore({
    reducer: {
      tasks: tasksReducer,
      sync: syncReducer,
      auth: authReducer,
      workspace: workspaceReducer,
      locale: localeReducer,
    },
    preloadedState: {
      tasks: { ...(tasksReducer(undefined, { type: 'init' }) as TasksState), ...preloaded?.tasks },
      sync: { ...(syncReducer(undefined, { type: 'init' }) as SyncStatusState), ...preloaded?.sync },
      auth: {
        ...(authReducer(undefined, { type: 'init' }) as AuthState),
        status: 'authenticated' as const,
        user: { id: 'user-1', email: 'test@example.com', displayName: 'Test' },
        workspaces: [{ id: 'workspace-1', name: 'Test workspace', role: 'owner' as const, memberCount: 1 }],
        ...preloaded?.auth,
      },
      workspace: { currentId: 'workspace-1', ...preloaded?.workspace },
      // Tests run in English unless a test asks for Arabic.
      locale: { ...(localeReducer(undefined, { type: 'init' }) as LocaleState), locale: 'en' as const, ...preloaded?.locale },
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
