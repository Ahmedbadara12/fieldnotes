import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { errorCleared, loginUser } from '../features/auth/authSlice'

const schema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

type LoginValues = z.infer<typeof schema>

export default function LoginPage() {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const status = useAppSelector((state) => state.auth.status)
  const submitting = useAppSelector((state) => state.auth.submitting)
  const serverError = useAppSelector((state) => state.auth.error)

  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  useEffect(() => {
    if (status === 'authenticated') navigate(from, { replace: true })
  }, [status, from, navigate])

  useEffect(() => () => void dispatch(errorCleared()), [dispatch])

  const onSubmit = handleSubmit(async (values) => {
    await dispatch(loginUser(values))
  })

  return (
    <section className="stack" aria-labelledby="login-heading">
      <div className="page-head">
        <div>
          <h1 id="login-heading">Sign in</h1>
          <p className="muted">Your board is stored in your account, so it follows you between devices.</p>
        </div>
      </div>

      <form className="card stack" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <p className="alert alert--error" role="alert">
            {serverError}
          </p>
        ) : null}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" {...register('email')} />
          {errors.email ? <p className="field__error">{errors.email.message}</p> : null}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            {...register('password')}
          />
          {errors.password ? <p className="field__error">{errors.password.message}</p> : null}
        </div>

        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
          <Link to="/register">Create an account</Link>
        </div>
      </form>
    </section>
  )
}
