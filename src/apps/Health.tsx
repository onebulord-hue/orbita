import { useMemo, useState } from 'react'
import { useEntries, type Entry } from '../lib/entries'
import { dayLabel, dayToISO, localDay, num, todayISO } from '../lib/format'
import { Empty, Sheet, SourceTag } from '../shell/ui'

export const HEALTH_KINDS: Record<string, { label: string; icon: string; unit: string; step?: number }> = {
  water: { label: 'Água', icon: '💧', unit: 'ml', step: 250 },
  weight: { label: 'Peso', icon: '⚖️', unit: 'kg' },
  sleep: { label: 'Sono', icon: '😴', unit: 'h' },
  mood: { label: 'Humor', icon: '🙂', unit: '/5' },
  workout: { label: 'Treino', icon: '🏋️', unit: 'min' },
  steps: { label: 'Passos', icon: '👟', unit: 'passos' },
  meds: { label: 'Remédio', icon: '💊', unit: '' },
}
const MOODS = ['😞', '😕', '😐', '🙂', '😄']
export const WATER_GOAL = 2500

export function healthToday(items: Entry[]) {
  const t = todayISO()
  const today = items.filter((e) => localDay(e.occurred_at) === t)
  const water = today.filter((e) => e.kind === 'water').reduce((s, e) => s + (Number(e.amount) || 0), 0)
  const lastOf = (k: string) => items.find((e) => e.kind === k)
  return { water, weight: lastOf('weight'), sleep: lastOf('sleep'), mood: today.find((e) => e.kind === 'mood'), workout: today.filter((e) => e.kind === 'workout').reduce((s, e) => s + (Number(e.amount) || 0), 0) }
}

export default function Health() {
  const { items, add, remove, loading } = useEntries('health')
  const [kind, setKind] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [day, setDay] = useState(todayISO())
  const h = useMemo(() => healthToday(items), [items])
  const pct = Math.min(100, (h.water / WATER_GOAL) * 100)

  const groups = useMemo(() => {
    const g: Record<string, Entry[]> = {}
    for (const e of items.slice(0, 200)) (g[localDay(e.occurred_at)] ||= []).push(e)
    return Object.entries(g)
  }, [items])

  const quick = (k: string, amount: number, title?: string) => add({ kind: k, amount, title: title || HEALTH_KINDS[k].label })
  const open = (k: string) => { setKind(k); setValue(''); setNote(''); setDay(todayISO()) }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!kind) return
    const v = parseFloat(value.replace(',', '.'))
    await add({ kind, amount: isNaN(v) ? null : v, title: note || HEALTH_KINDS[kind].label, data: note ? { note } : {}, occurred_at: day === todayISO() ? new Date().toISOString() : dayToISO(day) })
    setKind(null)
  }

  return (
    <div className="app-page">
      <div className="hero-card health">
        <div className="ring" style={{ ['--p' as any]: pct }}>
          <div className="ring-inner">
            <span className="ring-val">{num(h.water / 1000, 2)}L</span>
            <span className="muted small">de {WATER_GOAL / 1000}L</span>
          </div>
        </div>
        <div className="water-btns">
          <button className="btn soft" onClick={() => quick('water', 250, 'Copo de água')}>💧 +250ml</button>
          <button className="btn soft" onClick={() => quick('water', 500, 'Garrafa de água')}>🥤 +500ml</button>
        </div>
      </div>

      <div className="tiles">
        <button className="tile" onClick={() => open('weight')}><span>⚖️</span><b>{h.weight ? `${num(Number(h.weight.amount))} kg` : '—'}</b><small>Peso</small></button>
        <button className="tile" onClick={() => open('sleep')}><span>😴</span><b>{h.sleep ? `${num(Number(h.sleep.amount))} h` : '—'}</b><small>Sono</small></button>
        <button className="tile" onClick={() => open('workout')}><span>🏋️</span><b>{h.workout ? `${h.workout} min` : '—'}</b><small>Treino hoje</small></button>
        <button className="tile" onClick={() => open('steps')}><span>👟</span><b>{items.find((e) => e.kind === 'steps' && localDay(e.occurred_at) === todayISO())?.amount ?? '—'}</b><small>Passos</small></button>
      </div>

      <section className="card">
        <h4>Como você está hoje?</h4>
        <div className="moods">
          {MOODS.map((m, i) => (
            <button key={i} className={`mood ${Number(h.mood?.amount) === i + 1 ? 'on' : ''}`} onClick={() => quick('mood', i + 1, `Humor ${m}`)}>{m}</button>
          ))}
        </div>
      </section>

      <section>
        {!loading && groups.length === 0 && <Empty icon="🩺" text="Sem registros ainda. Toque nos cards acima ou diga ao Claude: “bebi 500ml de água”." />}
        {groups.map(([d, es]) => (
          <div key={d} className="group">
            <div className="group-head">{dayLabel(d)}</div>
            {es.map((e) => {
              const k = HEALTH_KINDS[e.kind] || { label: e.kind, icon: '📍', unit: '' }
              return (
                <div key={e.id} className="row">
                  <span className="row-icon">{e.kind === 'mood' ? MOODS[(Number(e.amount) || 3) - 1] : k.icon}</span>
                  <span className="row-main">
                    <span className="row-title">{e.title || k.label}</span>
                    <span className="row-sub">{new Date(e.occurred_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} <SourceTag source={e.source} /></span>
                  </span>
                  <span className="row-amount">{e.amount != null ? `${num(Number(e.amount))} ${k.unit}` : ''}</span>
                  <button className="icon-btn faint" onClick={() => remove(e.id)} aria-label="Apagar">✕</button>
                </div>
              )
            })}
          </div>
        ))}
      </section>

      <div className="quick-row wrap">
        {['meds', 'workout', 'weight', 'sleep'].map((k) => (
          <button key={k} className="chip" onClick={() => open(k)}>{HEALTH_KINDS[k].icon} {HEALTH_KINDS[k].label}</button>
        ))}
      </div>

      <Sheet open={!!kind} title={kind ? `Registrar ${HEALTH_KINDS[kind].label.toLowerCase()}` : ''} onClose={() => setKind(null)}>
        {kind && (
          <form className="form" onSubmit={save}>
            <div className="input-unit">
              <input className="big-input" inputMode="decimal" placeholder="0" value={value} onChange={(e) => setValue(e.target.value)} autoFocus required={kind !== 'meds'} />
              <span>{HEALTH_KINDS[kind].unit}</span>
            </div>
            <input placeholder={kind === 'workout' ? 'Ex.: musculação, corrida…' : kind === 'meds' ? 'Nome do remédio' : 'Observação (opcional)'} value={note} onChange={(e) => setNote(e.target.value)} required={kind === 'meds'} />
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            <button className="btn primary block">Salvar</button>
          </form>
        )}
      </Sheet>
    </div>
  )
}
