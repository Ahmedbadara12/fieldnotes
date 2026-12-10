import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="card">
      <h1>That page does not exist</h1>
      <p>
        <Link to="/">Back to the board</Link>
      </p>
    </div>
  )
}
