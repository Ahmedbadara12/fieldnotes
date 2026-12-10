import { Link } from 'react-router-dom'
import { useAppSelector } from '../app/hooks'
import { ABOUT } from '../lib/i18n'

export default function AboutPage() {
  const locale = useAppSelector((state) => state.locale.locale)
  const content = ABOUT[locale]

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{content.title}</h1>
          <p className="muted">{content.intro}</p>
        </div>
      </div>

      <section className="card stack">
        <h2>{content.writePath.heading}</h2>
        <ol>
          {content.writePath.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="card stack">
        <h2>{content.failures.heading}</h2>
        <ul>
          {content.failures.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <h2>{content.storage.heading}</h2>
        {content.storage.paragraphs.map((paragraph) => (
          <p className="muted" key={paragraph}>
            {paragraph}
          </p>
        ))}
        <p>
          <Link to="/">{content.title ? undefined : undefined}</Link>
        </p>
      </section>
    </div>
  )
}
