import { useMemo } from 'react'
import { useAppSelector } from './hooks'
import { translate, type MessageKey } from '../lib/i18n'

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Translator bound to the current locale. Every visible string goes through this. */
export function useT(): Translate {
  const locale = useAppSelector((state) => state.locale.locale)
  return useMemo(() => (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale])
}
