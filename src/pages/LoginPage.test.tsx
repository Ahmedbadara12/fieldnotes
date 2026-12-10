import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import LoginPage from './LoginPage'
import { renderWithProviders } from '../test/utils'
import { server } from '../test/server'

const anonymous = { auth: { status: 'anonymous' as const, user: null, workspaces: [] } }

describe('LoginPage', () => {
  it('blocks an invalid email before it reaches the server', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LoginPage />, { route: '/login', preloaded: anonymous })

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
  })

  it('signs in and stores the session user', async () => {
    const user = userEvent.setup()
    const { store } = renderWithProviders(<LoginPage />, { route: '/login', preloaded: anonymous })

    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(store.getState().auth.status).toBe('authenticated'))
    expect(store.getState().auth.workspaces[0]).toMatchObject({ name: 'Test workspace' })
  })

  it('shows the server message when the credentials are wrong', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ error: { code: 'invalid_credentials', message: 'Email or password is incorrect' } }, { status: 401 }),
      ),
    )
    const user = userEvent.setup()
    const { store } = renderWithProviders(<LoginPage />, { route: '/login', preloaded: anonymous })

    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect')
    expect(store.getState().auth.status).toBe('anonymous')
  })
})
