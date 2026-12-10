import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { errorCleared, registerUser } from '../features/auth/authSlice'

const schema = z.object({
  displayName: z.string().max(60, 'Keep the name under 60 characters').optional(),
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(10, 'Use at least 10 characters'),
})

type RegisterValues = z.infer<typeof schema>

export default function RegisterPage() {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const status = useAppSelector((state) => state.auth.status)
  const submitting = useAppSelector((state) => state.auth.submitting)
  const serverError = useAppSelector((state) => state.auth.error)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { displayName: '', email: '', password: '' },
  })

  useEffect(() => {
    if (status === 'authenticated') navigate('/', { replace: true })
  }, [status, navigate])

  useEffect(() => () => void dispatch(errorCleared()), [dispatch])

  const onSubmit = handleSubmit(async (values) => {
    await dispatch(registerUser({ ...values, displayName: values.displayName?.trim() || undefined }))
  })

  return (
    <section className="stack" aria-labelledby="register-heading">
      <div className="page-head">
        <div>
          <h1 id="register-heading">Create your account</h1>
          <p className="muted">You get your own board straight away, and you can invite teammates by email.</p>
        </div>
      </div>

      <form className="card stack" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <p className="alert alert--error" role="alert">
            {serverError}
          </p>
        ) : null}

        <div className="field">
          <label htmlFor="displayName">Name (optional)</label>
          <input id="displayName" className="input" autoComplete="name" {...register('displayName')} />
          {errors.displayName ? <p className="field__error">{errors.displayName.message}</p> : null}
        </div>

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
            autoComplete="new-password"
            {...register('password')}
          />
          {errors.password ? <p className="field__error">{errors.password.message}</p> : null}
        </div>

        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
          <Link to="/login">I already have an account</Link>
        </div>
      </form>
    </section>
  )
}
