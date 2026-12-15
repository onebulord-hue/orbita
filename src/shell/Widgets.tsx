import { useMemo } from 'react'
import { monthOf, monthSummary, overview, pendings, type Row } from '../../supabase/functions/_shared/money.ts'
import { healthToday, WATER_GOAL } from '../apps/Health'
import { useEntries } from '../lib/entries'
import { brl, num } from '../lib/format'

export function Widgets({ onOpen, wide }: { onOpen: (id: string) => void; wide?: boolean }) {
  const fin = useEntries('finance', 5000)
  const hea = useEntries('health')
  const tasks = useEntries('tasks')
  const t = useMemo(() => monthSummary(fin.items as unknown as Row[], monthOf(new Date().toISOString())), [fin.items])
  const subs = useEntries('subscriptions')
  const fixed = useEntries('fixed')
  const accts = fin.items.filter((e) => e.kind === 'account')
  const rec = useMemo(() => [...subs.items, ...fixed.items].filter((e) => e.kind === 'item') as unknown as Row[], [subs.items, fixed.items])
  const inAccounts = useMemo(() => overview(fin.items as unknown as Row[], rec).inAccounts, [fin.items, rec])
  const pend = useMemo(() => pendings(fin.items as unknown as Row[], rec).length, [fin.items, rec])
  const h = useMemo(() => healthToday(hea.items), [hea.items])
  const pending = tasks.items.filter((x) => !x.done)

  return (
    <div className={`widgets ${wide ? 'wide' : ''}`}>
      <button className="widget w-finance" onClick={() => onOpen('finance')}>
        <span className="w-title">💰 {accts.length ? 'Dinheiro nas contas' : 'Saldo do mês'}</span>
        <span className={`w-big ${(accts.length ? inAccounts : t.balance) < 0 ? 'neg' : ''}`}>{brl(accts.length ? inAccounts : t.balance)}</span>
        <span className="w-sub"><span className="pos">↑ {brl(t.income)}</span> <span className="neg">↓ {brl(t.expense)}</span></span>
        {pend > 0 && <span className="w-alert">🔔 {pend} pendência{pend === 1 ? '' : 's'}</span>}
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
