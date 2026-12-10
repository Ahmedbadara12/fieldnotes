import { describe, expect, it } from 'vitest'
import { taskFormSchema, toFormValues, toTaskInput } from './schema'

const valid = { title: 'Check the fence', notes: 'North side', status: 'today' as const, priority: '2' as const }

describe('taskFormSchema', () => {
  it('accepts a filled task', () => {
    expect(taskFormSchema.safeParse(valid).success).toBe(true)
  })

  it('rejects a title that is too short', () => {
    expect(taskFormSchema.safeParse({ ...valid, title: 'ab' }).success).toBe(false)
  })

  it('rejects an over-long title and notes', () => {
    expect(taskFormSchema.safeParse({ ...valid, title: 'x'.repeat(121) }).success).toBe(false)
    expect(taskFormSchema.safeParse({ ...valid, notes: 'x'.repeat(1001) }).success).toBe(false)
  })

  it('rejects an unknown column', () => {
    expect(taskFormSchema.safeParse({ ...valid, status: 'someday' }).success).toBe(false)
  })
})

describe('conversions', () => {
  it('turns form values into a task input', () => {
    expect(toTaskInput(valid, 'task-1')).toMatchObject({ id: 'task-1', priority: 2, status: 'today' })
  })

  it('round-trips an existing task into form values', () => {
    const values = toFormValues({ title: 'A', notes: 'B', status: 'done', priority: 0 })
    expect(values).toEqual({ title: 'A', notes: 'B', status: 'done', priority: '0' })
  })
})
