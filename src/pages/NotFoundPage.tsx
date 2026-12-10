import { Link } from 'react-router-dom'
import { useT } from '../app/useT'

export default function NotFoundPage() {
  const t = useT()

  return (
    <div className="card">
      <h1>{t('notFound.title')}</h1>
      <p>
        <Link to="/">{t('notFound.back')}</Link>
      </p>
    </div>
  )
}
