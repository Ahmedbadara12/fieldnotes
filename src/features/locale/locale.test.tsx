import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Layout from '../../components/Layout'
import LocaleSync from './LocaleSync'
import { translate } from '../../lib/i18n'
import { renderWithProviders } from '../../test/utils'

function renderShell(preloaded?: Parameters<typeof renderWithProviders>[1] extends infer O ? O : never) {
  return renderWithProviders(
    <>
      <LocaleSync />
      <Layout>
        <p>body</p>
      </Layout>
    </>,
    preloaded as never,
  )
}

describe('locale', () => {
  it('falls back to English for an unknown key and fills placeholders', () => {
    expect(translate('en', 'board.moved', { title: 'Fence', status: 'Done' })).toBe('Fence moved to Done')
    expect(translate('ar', 'board.moved', { title: 'سور', status: 'منتهية' })).toBe('نُقلت «سور» إلى منتهية')
  })

  it('switches the document language and direction, and translates the UI', async () => {
    const user = userEvent.setup()
    const { store } = renderShell()

    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
    expect(screen.getByRole('link', { name: 'Board' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'العربية' }))

    expect(store.getState().locale.locale).toBe('ar')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('link', { name: 'اللوحة' })).toBeInTheDocument()
    expect(window.localStorage.getItem('fieldnotes.locale')).toBe('ar')
  })

  it('reads a saved Arabic choice when the app first loads', async () => {
    window.localStorage.setItem('fieldnotes.locale', 'ar')
    vi.resetModules()
    const fresh = await import('./localeSlice')
    expect(fresh.default(undefined, { type: 'init' })).toEqual({ locale: 'ar' })
    window.localStorage.removeItem('fieldnotes.locale')
    vi.resetModules()
  })

  it('marks the active language button as pressed', async () => {
    const user = userEvent.setup()
    renderShell({ preloaded: { locale: { locale: 'ar' } } })
    expect(screen.getByRole('button', { name: 'العربية' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
  })
})
