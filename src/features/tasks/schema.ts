import { z } from 'zod'
import type { Translate } from '../../app/useT'
import { translate } from '../../lib/i18n'
import type { TaskInput } from './thunks'

/** Validation messages are user-facing text, so the schema is built per locale. */
export function makeTaskFormSchema(t: Translate) {
  return z.object({
    title: z.string().trim().min(3, t('form.errTitleMin')).max(120, t('form.errTitleMax')),
    notes: z.string().max(1000, t('form.errNotesMax')),
    status: z.enum(['backlog', 'today', 'done']),
    priority: z.enum(['0', '1', '2']),
  })
}

export type TaskFormSchema = ReturnType<typeof makeTaskFormSchema>
export type TaskFormValues = z.infer<TaskFormSchema>

export const taskFormSchema = makeTaskFormSchema((key) => translate('en', key))

export function toTaskInput(values: TaskFormValues, id?: string): TaskInput {
  return {
    id,
    title: values.title,
    notes: values.notes,
    status: values.status,
    priority: Number(values.priority) as TaskInput['priority'],
  }
}

export function toFormValues(task?: {
  title: string
  notes: string
  status: TaskInput['status']
  priority: TaskInput['priority']
}): TaskFormValues {
  return {
    title: task?.title ?? '',
    notes: task?.notes ?? '',
    status: task?.status ?? 'backlog',
    priority: String(task?.priority ?? 1) as TaskFormValues['priority'],
  }
}
