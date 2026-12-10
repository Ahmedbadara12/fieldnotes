import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import { localeChanged } from '../features/locale/localeSlice'
import { LOCALES, LOCALE_NAMES, type Locale } from '../lib/i18n'

/**
 * A two-state switch rather than a dropdown: with two languages, a select hides
 * the other option behind a click and gives the screen reader more to parse.
 */
export default function LanguageToggle() {
  const t = useT()
  const dispatch = useAppDispatch()
  const locale = useAppSelector((state) => state.locale.locale)

  return (
    <div className="lang" role="group" aria-label={t('language.label')}>
      {LOCALES.map((option: Locale) => (
        <button
          key={option}
          type="button"
          className={`lang__btn ${option === locale ? 'lang__btn--active' : ''}`}
          aria-pressed={option === locale}
          lang={option}
          onClick={() => dispatch(localeChanged(option))}
        >
          {LOCALE_NAMES[option]}
        </button>
      ))}
    </div>
  )
}
