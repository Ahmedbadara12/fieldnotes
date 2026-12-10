import { z } from 'zod'
import type { TaskInput } from './thunks'

export const taskFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'A title needs at least 3 characters')
    .max(120, 'Keep the title under 120 characters'),
  notes: z.string().max(1000, 'Notes are limited to 1000 characters'),
  status: z.enum(['backlog', 'today', 'done']),
  priority: z.enum(['0', '1', '2']),
})

export type TaskFormValues = z.infer<typeof taskFormSchema>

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
