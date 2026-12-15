import { useState } from 'react'
import { useEntries, type Entry } from '../lib/entries'
import { Empty, Fab, Sheet, SourceTag } from '../shell/ui'

export default function Notes() {
  const { items, add, update, remove, loading } = useEntries('notes')
  const [edit, setEdit] = useState<Partial<Entry> | null>(null)
  const [q, setQ] = useState('')
  const list = items.filter((n) => !q || `${n.title} ${n.data?.body}`.toLowerCase().includes(q.toLowerCase()))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!edit) return
    const payload = { title: edit.title || 'Sem título', data: { body: edit.data?.body || '' } }
    if (edit.id) await update(edit.id, payload)
    else await add({ kind: 'note', ...payload })
    setEdit(null)
  }

  return (
    <div className="app-page">
      <input className="search" placeholder="🔍 Buscar notas" value={q} onChange={(e) => setQ(e.target.value)} />
      {!loading && items.length === 0 && <Empty icon="📝" text="Nenhuma nota. Crie uma ou peça ao Claude para anotar algo pra você." />}
      <div className="notes-grid">
        {list.map((n) => (
          <button key={n.id} className="note" onClick={() => setEdit(n)}>
            <b>{n.title}</b>
            <p>{n.data?.body}</p>
            <span className="row-sub">{new Date(n.occurred_at).toLocaleDateString('pt-BR')} <SourceTag source={n.source} /></span>
          </button>
        ))}
      </div>
      <Fab onClick={() => setEdit({ title: '', data: { body: '' } })} />
      <Sheet open={!!edit} title={edit?.id ? 'Editar nota' : 'Nova nota'} onClose={() => setEdit(null)}>
        {edit && (
          <form className="form" onSubmit={save}>
            <input placeholder="Título" value={edit.title || ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <textarea rows={8} placeholder="Escreva aqui…" value={edit.data?.body || ''} onChange={(e) => setEdit({ ...edit, data: { body: e.target.value } })} />
            <button className="btn primary block">Salvar</button>
            {edit.id && <button type="button" className="btn danger block" onClick={async () => { await remove(edit.id!); setEdit(null) }}>Apagar</button>}
          </form>
        )}
      </Sheet>
    </div>
  )
}
