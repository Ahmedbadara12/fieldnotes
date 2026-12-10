import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { LOCALES, type Locale } from '../../lib/i18n'

const STORAGE_KEY = 'fieldnotes.locale'

function storedLocale(): Locale | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value && (LOCALES as string[]).includes(value) ? (value as Locale) : null
  } catch {
    return null
  }
}

function browserLocale(): Locale {
  const language = typeof navigator === 'undefined' ? 'en' : navigator.language || 'en'
  return language.toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

export interface LocaleState {
  locale: Locale
}

const initialState: LocaleState = {
  // A saved choice wins; otherwise the browser's language decides, so an Arabic
  // browser opens in Arabic without anyone touching the toggle.
  locale: storedLocale() ?? browserLocale(),
}

const localeSlice = createSlice({
  name: 'locale',
  initialState,
  reducers: {
    localeChanged(state, action: PayloadAction<Locale>) {
      state.locale = action.payload
      try {
        window.localStorage.setItem(STORAGE_KEY, action.payload)
      } catch {
        // Private mode with storage disabled: the session still switches, it just forgets.
      }
    },
  },
})

export const { localeChanged } = localeSlice.actions
export default localeSlice.reducer
