import { useMemo } from 'react'
import { monthTotals } from '../apps/Finance'
import { healthToday, WATER_GOAL } from '../apps/Health'
import { useEntries } from '../lib/entries'
import { brl, monthKey, num } from '../lib/format'

export function Widgets({ onOpen, wide }: { onOpen: (id: string) => void; wide?: boolean }) {
  const fin = useEntries('finance')
  const hea = useEntries('health')
  const tasks = useEntries('tasks')
  const t = useMemo(() => monthTotals(fin.items, monthKey(new Date().toISOString())), [fin.items])
  const h = useMemo(() => healthToday(hea.items), [hea.items])
  const pending = tasks.items.filter((x) => !x.done)

  return (
    <div className={`widgets ${wide ? 'wide' : ''}`}>
      <button className="widget w-finance" onClick={() => onOpen('finance')}>
        <span className="w-title">💰 Saldo do mês</span>
        <span className={`w-big ${t.balance < 0 ? 'neg' : ''}`}>{brl(t.balance)}</span>
        <span className="w-sub"><span className="pos">↑ {brl(t.income)}</span> <span className="neg">↓ {brl(t.expense)}</span></span>
      </button>
      <button className="widget w-health" onClick={() => onOpen('health')}>
        <span className="w-title">💧 Água hoje</span>
        <span className="w-big">{num(h.water / 1000, 2)}L</span>
        <div className="w-bar"><div style={{ width: `${Math.min(100, (h.water / WATER_GOAL) * 100)}%` }} /></div>
      </button>
      <button className="widget w-tasks" onClick={() => onOpen('tasks')}>
        <span className="w-title">✅ Tarefas</span>
        {pending.length === 0 ? <span className="w-sub">Tudo em dia ✨</span> : (
          <ul>{pending.slice(0, wide ? 5 : 3).map((p) => <li key={p.id}>{p.title}</li>)}</ul>
        )}
      </button>
    </div>
  )
}
