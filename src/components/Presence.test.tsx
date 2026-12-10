import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Presence from './Presence'
import { renderWithProviders } from '../test/utils'

describe('Presence', () => {
  it('says when you are alone on the board', () => {
    renderWithProviders(<Presence />, {
      preloaded: { sync: { present: [{ userId: 'user-1', displayName: 'Test' }] } },
    })
    expect(screen.getByText('Only you here')).toBeInTheDocument()
  })

  it('names the other people on the board', () => {
    renderWithProviders(<Presence />, {
      preloaded: {
        sync: {
          present: [
            { userId: 'user-1', displayName: 'Test' },
            { userId: 'user-2', displayName: 'Demo Member' },
          ],
        },
      },
    })
    expect(screen.getByText('Also here: Demo Member')).toBeInTheDocument()
  })
})
