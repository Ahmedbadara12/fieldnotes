import { useEffect } from 'react'
import { useAppSelector } from '../../app/hooks'
import { LOCALE_DIR } from '../../lib/i18n'

/**
 * Keeps the document itself in the chosen locale: lang for screen readers and
 * spellcheck, dir so the browser lays the whole page out right-to-left.
 */
export default function LocaleSync() {
  const locale = useAppSelector((state) => state.locale.locale)

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = LOCALE_DIR[locale]
  }, [locale])

  return null
}
