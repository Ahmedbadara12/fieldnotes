import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import type { Translate } from '../app/useT'
import { errorCleared, registerUser } from '../features/auth/authSlice'

function makeSchema(t: Translate) {
  return z.object({
    displayName: z.string().max(60, t('auth.errNameMax')).optional(),
    email: z.string().min(1, t('auth.errEmailRequired')).email(t('auth.errEmailInvalid')),
    password: z.string().min(10, t('auth.errPasswordMin')),
  })
}

type RegisterValues = z.infer<ReturnType<typeof makeSchema>>

export default function RegisterPage() {
  const t = useT()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const status = useAppSelector((state) => state.auth.status)
  const submitting = useAppSelector((state) => state.auth.submitting)
  const serverError = useAppSelector((state) => state.auth.error)

  const schema = useMemo(() => makeSchema(t), [t])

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
          <h1 id="register-heading">{t('auth.createTitle')}</h1>
          <p className="muted">{t('auth.createSubtitle')}</p>
        </div>
      </div>

      <form className="card stack" onSubmit={onSubmit} noValidate>
        {serverError ? (
          <p className="alert alert--error" role="alert">
            {serverError}
          </p>
        ) : null}

        <div className="field">
          <label htmlFor="displayName">{t('auth.name')}</label>
          <input id="displayName" className="input" autoComplete="name" {...register('displayName')} />
          {errors.displayName ? <p className="field__error">{errors.displayName.message}</p> : null}
        </div>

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
            autoComplete="new-password"
            {...register('password')}
          />
          {errors.password ? <p className="field__error">{errors.password.message}</p> : null}
        </div>

        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? t('auth.creating') : t('auth.createAccount')}
          </button>
          <Link to="/login">{t('auth.haveAccount')}</Link>
        </div>
      </form>
    </section>
  )
}
