import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import TaskForm from './TaskForm'
import { renderWithProviders } from '../../test/utils'

describe('TaskForm', () => {
  it('blocks a too-short title and explains why', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    renderWithProviders(<TaskForm submitLabel="Add task" onSubmit={onSubmit} onCancel={() => {}} />)

    await user.type(screen.getByLabelText('Title'), 'ab')
    await user.click(screen.getByRole('button', { name: 'Add task' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('at least 3 characters')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a valid task with its column and priority', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    renderWithProviders(<TaskForm submitLabel="Add task" onSubmit={onSubmit} onCancel={() => {}} />)

    await user.type(screen.getByLabelText('Title'), 'Check the fence')
    await user.selectOptions(screen.getByLabelText('Column'), 'today')
    await user.selectOptions(screen.getByLabelText('Priority'), '2')
    await user.click(screen.getByRole('button', { name: 'Add task' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Check the fence', status: 'today', priority: 2 }),
    )
  })

  it('prefills an existing task', () => {
    renderWithProviders(
      <TaskForm
        initial={{ id: 't1', title: 'Existing', notes: 'note', status: 'done', priority: 0 }}
        submitLabel="Save changes"
        onSubmit={() => {}}
        onCancel={() => {}}
      />,
    )
    expect(screen.getByLabelText('Title')).toHaveValue('Existing')
    expect(screen.getByLabelText('Column')).toHaveValue('done')
    expect(screen.getByLabelText('Priority')).toHaveValue('0')
  })

  it('cancels without submitting', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const onCancel = vi.fn()
    renderWithProviders(<TaskForm submitLabel="Add task" onSubmit={onSubmit} onCancel={onCancel} />)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
