import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { ApiClientError, api, type ApiUser, type ApiWorkspace } from '../../app/apiClient'

export interface AuthState {
  /** idle until the first /api/me round trip finishes. */
  status: 'idle' | 'loading' | 'anonymous' | 'authenticated'
  user: ApiUser | null
  workspaces: ApiWorkspace[]
  error: string | null
  submitting: boolean
}

const initialState: AuthState = {
  status: 'idle',
  user: null,
  workspaces: [],
  error: null,
  submitting: false,
}

function messageFor(error: unknown): string {
  if (error instanceof ApiClientError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong'
}

/** Ask the server who we are. A 401 simply means nobody is signed in yet. */
export const bootstrapAuth = createAsyncThunk('auth/bootstrap', async () => {
  try {
    return await api.me()
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null
    throw error
  }
})

export const loginUser = createAsyncThunk(
  'auth/login',
  async (input: { email: string; password: string }, { rejectWithValue }) => {
    try {
      await api.login(input)
      return await api.me()
    } catch (error) {
      return rejectWithValue(messageFor(error))
    }
  },
)

export const registerUser = createAsyncThunk(
  'auth/register',
  async (input: { email: string; password: string; displayName?: string }, { rejectWithValue }) => {
    try {
      await api.register(input)
      return await api.me()
    } catch (error) {
      return rejectWithValue(messageFor(error))
    }
  },
)

export const logoutUser = createAsyncThunk('auth/logout', async () => {
  await api.logout()
})

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    errorCleared(state) {
      state.error = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapAuth.pending, (state) => {
        state.status = state.status === 'idle' ? 'loading' : state.status
      })
      .addCase(bootstrapAuth.fulfilled, (state, action) => {
        state.user = action.payload?.user ?? null
        state.workspaces = action.payload?.workspaces ?? []
        state.status = action.payload ? 'authenticated' : 'anonymous'
      })
      .addCase(bootstrapAuth.rejected, (state, action) => {
        // A network failure is not proof of being signed out, but the board
        // still needs a decision: show the sign-in screen and the reason.
        state.status = 'anonymous'
        state.error = messageFor(action.error)
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null
        state.workspaces = []
        state.status = 'anonymous'
      })
      .addCase(loginUser.pending, (state) => {
        state.submitting = true
        state.error = null
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.submitting = false
        state.user = action.payload.user
        state.workspaces = action.payload.workspaces
        state.status = 'authenticated'
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.submitting = false
        state.error = (action.payload as string) ?? 'Could not sign in'
      })
      .addCase(registerUser.pending, (state) => {
        state.submitting = true
        state.error = null
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.submitting = false
        state.user = action.payload.user
        state.workspaces = action.payload.workspaces
        state.status = 'authenticated'
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.submitting = false
        state.error = (action.payload as string) ?? 'Could not create the account'
      })
  },
})

export const { errorCleared } = authSlice.actions
export default authSlice.reducer
