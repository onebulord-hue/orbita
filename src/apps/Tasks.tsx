import { useState } from 'react'
import { useEntries } from '../lib/entries'
import { Empty, SourceTag } from '../shell/ui'

export default function Tasks() {
  const { items, add, update, remove, loading } = useEntries('tasks')
  const [title, setTitle] = useState('')
  const [showDone, setShowDone] = useState(false)
  const pending = items.filter((t) => !t.done).sort((a, b) => (a.data?.due || '9').localeCompare(b.data?.due || '9'))
  const done = items.filter((t) => t.done)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    await add({ kind: 'task', title: title.trim() })
    setTitle('')
  }

  const Item = ({ t }: { t: (typeof items)[number] }) => (
    <div className={`row task ${t.done ? 'done' : ''}`}>
      <button className={`check ${t.done ? 'on' : ''}`} onClick={() => update(t.id, { done: !t.done })} aria-label="Concluir">{t.done ? '✓' : ''}</button>
      <span className="row-main">
        <span className="row-title">{t.title}</span>
        {(t.data?.due || t.source === 'claude') && (
          <span className="row-sub">{t.data?.due && `📅 ${new Date(t.data.due + 'T12:00').toLocaleDateString('pt-BR')}`} <SourceTag source={t.source} /></span>
        )}
      </span>
      <button className="icon-btn faint" onClick={() => remove(t.id)} aria-label="Apagar">✕</button>
    </div>
  )

  return (
    <div className="app-page">
      <form className="add-line" onSubmit={submit}>
        <input placeholder="Adicionar tarefa…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn primary">＋</button>
      </form>
      <p className="muted small">{pending.length} pendente{pending.length === 1 ? '' : 's'} · {done.length} concluída{done.length === 1 ? '' : 's'}</p>
      {!loading && items.length === 0 && <Empty icon="🗒️" text="Nada por aqui. Adicione uma tarefa ou peça ao Claude: “me lembra de pagar a internet sexta”." />}
      <div className="card list">{pending.map((t) => <Item key={t.id} t={t} />)}</div>
      {done.length > 0 && (
        <>
          <button className="link small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Ocultar' : 'Mostrar'} concluídas</button>
          {showDone && <div className="card list">{done.map((t) => <Item key={t.id} t={t} />)}</div>}
        </>
      )}
    </div>
  )
}
