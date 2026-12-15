import { useMemo, useState } from 'react'
import { useEntries } from '../lib/entries'
import { dayToISO, localDay, todayISO } from '../lib/format'
import { Empty } from '../shell/ui'

const lastDays = (n: number) =>
  Array.from({ length: n }, (_, i) => localDay(new Date(Date.now() - (n - 1 - i) * 86400000).toISOString()))

export default function Habits() {
  const { items, add, remove, loading } = useEntries('habits')
  const [title, setTitle] = useState('')
  const days = lastDays(7)
  const habits = items.filter((e) => e.kind === 'habit').reverse()
  const checks = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of items) if (c.kind === 'check') m.set(`${c.data?.habit_id}|${localDay(c.occurred_at)}`, c.id)
    return m
  }, [items])

  const toggle = async (hid: string, name: string, day: string) => {
    const id = checks.get(`${hid}|${day}`)
    if (id) await remove(id)
    else await add({ kind: 'check', title: name, data: { habit_id: hid }, occurred_at: dayToISO(day) })
  }
  const streak = (hid: string) => {
    let s = 0
    for (let i = 0; ; i++) {
      const d = localDay(new Date(Date.now() - i * 86400000).toISOString())
      if (checks.has(`${hid}|${d}`)) s++
      else if (i === 0) continue
      else break
      if (i > 365) break
    }
    return s
  }

  return (
    <div className="app-page">
      <form className="add-line" onSubmit={async (e) => { e.preventDefault(); if (title.trim()) { await add({ kind: 'habit', title: title.trim() }); setTitle('') } }}>
        <input placeholder="Novo hábito (ex.: Ler 10 páginas)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn primary">＋</button>
      </form>
      {!loading && habits.length === 0 && <Empty icon="🔥" text="Crie seus hábitos e marque todo dia para manter a sequência." />}
      {habits.length > 0 && (
        <div className="card habits">
          <div className="habit-head">
            <span />
            {days.map((d) => <span key={d} className={d === todayISO() ? 'today' : ''}>{new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'narrow' })}</span>)}
          </div>
          {habits.map((h) => (
            <div key={h.id} className="habit-row">
              <span className="habit-name">
                {h.title}
                <small>🔥 {streak(h.id)} dia(s) <button className="link faint" onClick={() => confirm(`Apagar o hábito “${h.title}”?`) && remove(h.id)}>apagar</button></small>
              </span>
              {days.map((d) => (
                <button key={d} className={`dot ${checks.has(`${h.id}|${d}`) ? 'on' : ''}`} onClick={() => toggle(h.id, h.title || '', d)} aria-label={d} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
