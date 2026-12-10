import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import type { Translate } from '../app/useT'
import { errorCleared, loginUser } from '../features/auth/authSlice'

function makeSchema(t: Translate) {
  return z.object({
    email: z.string().min(1, t('auth.errEmailRequired')).email(t('auth.errEmailInvalid')),
    password: z.string().min(1, t('auth.errPasswordRequired')),
  })
}

type LoginValues = z.infer<ReturnType<typeof makeSchema>>

export default function LoginPage() {
  const t = useT()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const status = useAppSelector((state) => state.auth.status)
  const submitting = useAppSelector((state) => state.auth.submitting)
  const serverError = useAppSelector((state) => state.auth.error)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const schema = useMemo(() => makeSchema(t), [t])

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
          <h1 id="login-heading">{t('auth.signIn')}</h1>
          <p className="muted">{t('auth.signInSubtitle')}</p>
        </div>
      </div>

      <form className="card stack" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <p className="alert alert--error" role="alert">
            {serverError}
          </p>
        ) : null}

        <div className="field">
          <label htmlFor="email">{t('auth.email')}</label>
          <input id="email" className="input" type="email" autoComplete="email" {...register('email')} />
          {errors.email ? <p className="field__error">{errors.email.message}</p> : null}
        </div>

        <div className="field">
          <label htmlFor="password">{t('auth.password')}</label>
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
            {submitting ? t('auth.signingIn') : t('auth.signIn')}
          </button>
          <Link to="/register">{t('auth.needAccount')}</Link>
        </div>
      </form>
    </section>
  )
}
