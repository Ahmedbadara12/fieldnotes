import type { Locale } from './i18n'

const DATE_LOCALES: Record<Locale, string> = {
  // Latin digits in both locales: Arabic-Indic numerals next to Latin ones in the
  // same sentence read as two numbering systems, which is worse than either alone.
  en: 'en-GB',
  ar: 'ar-EG-u-nu-latn',
}

export function formatDateTime(iso: string, locale: Locale = 'en'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
