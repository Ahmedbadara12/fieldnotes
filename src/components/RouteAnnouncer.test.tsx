import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import RouteAnnouncer from './RouteAnnouncer'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RouteAnnouncer />
      <main id="main">content</main>
    </MemoryRouter>,
  )
}

describe('RouteAnnouncer', () => {
  it('sets the document title per route', async () => {
    renderAt('/login')
    await waitFor(() => expect(document.title).toBe('Sign in · Fieldnotes'))
  })

  it('moves focus to the main landmark so keyboard users are not left behind', async () => {
    renderAt('/')
    const main = screen.getByRole('main')
    await waitFor(() => expect(document.activeElement).toBe(main))
    expect(main).toHaveAttribute('tabindex', '-1')
  })

  it('titles a task page without needing to know the task', async () => {
    renderAt('/task/abc')
    await waitFor(() => expect(document.title).toBe('Task · Fieldnotes'))
  })
})
