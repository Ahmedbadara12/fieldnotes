import { useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { PRIORITY_LABELS, STATUS_LABELS, type Priority, type TaskStatus } from '../../data/types'
import { taskFormSchema, toFormValues, toTaskInput, type TaskFormValues } from './schema'
import type { TaskInput } from './thunks'

interface Props {
  initial?: { id: string; title: string; notes: string; status: TaskStatus; priority: Priority }
  submitLabel: string
  onSubmit: (input: TaskInput) => void
  onCancel: () => void
}

export default function TaskForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: toFormValues(initial),
  })
  const titleRef = useRef<HTMLInputElement | null>(null)
  const { ref: registerTitle, ...titleRest } = register('title')

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  return (
    <form
      className="card stack"
      onSubmit={handleSubmit((values) => onSubmit(toTaskInput(values, initial?.id)))}
      noValidate
    >
      <div className="field">
        <label className="field__label" htmlFor="task-title">
          Title
        </label>
        <input
          id="task-title"
          className="input"
          aria-invalid={errors.title ? 'true' : 'false'}
          aria-describedby={errors.title ? 'task-title-error' : undefined}
          {...titleRest}
          ref={(element) => {
            registerTitle(element)
            titleRef.current = element
          }}
        />
        {errors.title ? (
          <p className="field__error" id="task-title-error" role="alert">
            {errors.title.message}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field__label" htmlFor="task-notes">
          Notes
        </label>
        <textarea
          id="task-notes"
          className="input"
          rows={3}
          aria-invalid={errors.notes ? 'true' : 'false'}
          {...register('notes')}
        />
        {errors.notes ? (
          <p className="field__error" role="alert">
            {errors.notes.message}
          </p>
        ) : null}
      </div>

      <div className="row">
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label className="field__label" htmlFor="task-status">
            Column
          </label>
          <select id="task-status" className="select" {...register('status')}>
            {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label className="field__label" htmlFor="task-priority">
            Priority
          </label>
          <select id="task-priority" className="select" {...register('priority')}>
            {([0, 1, 2] as Priority[]).map((priority) => (
              <option key={priority} value={String(priority)}>
                {PRIORITY_LABELS[priority]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="row">
        <button type="submit" className="btn btn--primary">
          {submitLabel}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
