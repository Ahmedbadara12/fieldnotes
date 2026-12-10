import { useState } from 'react'
import { STATUS_LABELS, type Task, type TaskStatus } from '../../data/types'
import TaskCard from './TaskCard'

interface Props {
  status: TaskStatus
  tasks: Task[]
  onMove: (id: string, status: TaskStatus) => void
  onDelete: (id: string) => void
  onDropTask: (id: string, status: TaskStatus) => void
}

export default function TaskColumn({ status, tasks, onMove, onDelete, onDropTask }: Props) {
  const [over, setOver] = useState(false)

  return (
    <section
      className={`column ${over ? 'column--over' : ''}`}
      aria-labelledby={`column-${status}`}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const id = event.dataTransfer.getData('text/plain')
        if (id) onDropTask(id, status)
      }}
    >
      <header className="column__head">
        <h2 id={`column-${status}`}>{STATUS_LABELS[status]}</h2>
        <span className="pill">{tasks.length}</span>
      </header>
      <div className="column__body">
        {tasks.length === 0 ? (
          <p className="muted column__empty">Nothing here. Drag a task in, or add one.</p>
        ) : (
          tasks.map((task) => (
            <TaskCard key={task.id} task={task} onMove={onMove} onDelete={onDelete} onDragStart={() => {}} />
          ))
        )}
      </div>
    </section>
  )
}
