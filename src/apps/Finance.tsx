import { useMemo, useState } from 'react'
import { useEntries, type Entry } from '../lib/entries'
import { brl, dayLabel, dayToISO, localDay, monthKey, monthLabel, shiftMonth, todayISO } from '../lib/format'
import { Empty, Fab, Sheet, SourceTag, Stat } from '../shell/ui'

export const EXPENSE_CATS = ['Alimentação', 'Mercado', 'Transporte', 'Moradia', 'Contas', 'Saúde', 'Lazer', 'Compras', 'Educação', 'Assinaturas', 'Outros']
export const INCOME_CATS = ['Salário', 'Freela', 'Vendas', 'Investimentos', 'Presente', 'Outros']
const CAT_ICON: Record<string, string> = {
  Alimentação: '🍔', Mercado: '🛒', Transporte: '🚗', Moradia: '🏠', Contas: '💡', Saúde: '💊', Lazer: '🎮', Compras: '🛍️',
  Educação: '📚', Assinaturas: '📺', Outros: '📦', Salário: '💼', Freela: '💻', Vendas: '🏷️', Investimentos: '📈', Presente: '🎁',
}

export function monthTotals(items: Entry[], key: string) {
  let income = 0, expense = 0
  const byCat: Record<string, number> = {}
  for (const e of items) {
    if (monthKey(e.occurred_at) !== key) continue
    const v = Number(e.amount) || 0
    if (e.kind === 'income') income += v
    else if (e.kind === 'expense') {
      expense += v
      const c = e.data?.category || 'Outros'
      byCat[c] = (byCat[c] || 0) + v
    }
  }
  return { income, expense, balance: income - expense, byCat }
}

export default function Finance() {
  const { items, add, remove, loading } = useEntries('finance')
  const [month, setMonth] = useState(monthKey(new Date().toISOString()))
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Alimentação')
  const [title, setTitle] = useState('')
  const [day, setDay] = useState(todayISO())
  const [sel, setSel] = useState<Entry | null>(null)

  const t = useMemo(() => monthTotals(items, month), [items, month])
  const list = useMemo(() => items.filter((e) => monthKey(e.occurred_at) === month), [items, month])
  const groups = useMemo(() => {
    const g: Record<string, Entry[]> = {}
    for (const e of list) (g[localDay(e.occurred_at)] ||= []).push(e)
    return Object.entries(g)
  }, [list])
  const cats = Object.entries(t.byCat).sort((a, b) => b[1] - a[1])
  const maxCat = cats[0]?.[1] || 1

  const startAdd = (k: 'expense' | 'income') => {
    setKind(k); setCategory(k === 'expense' ? 'Alimentação' : 'Salário'); setAmount(''); setTitle(''); setDay(todayISO()); setOpen(true)
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = parseFloat(amount.replace(/\./g, '').replace(',', '.'))
    if (!v) return
    await add({ kind, amount: v, title: title || category, data: { category }, occurred_at: dayToISO(day) })
    setOpen(false)
  }

  return (
    <div className="app-page">
      <div className="month-nav">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <strong>{monthLabel(month)}</strong>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>

      <div className="hero-card finance">
        <span className="muted small">Saldo do mês</span>
        <div className={`hero-value ${t.balance < 0 ? 'neg' : ''}`}>{brl(t.balance)}</div>
        <div className="stats-row">
          <Stat label="Receitas" value={brl(t.income)} tone="pos" />
          <Stat label="Despesas" value={brl(t.expense)} tone="neg" />
        </div>
      </div>

      <div className="quick-row">
        <button className="btn neg-soft" onClick={() => startAdd('expense')}>− Despesa</button>
        <button className="btn pos-soft" onClick={() => startAdd('income')}>＋ Receita</button>
      </div>

      {cats.length > 0 && (
        <section className="card">
          <h4>Gastos por categoria</h4>
          {cats.map(([c, v]) => (
            <div className="bar-row" key={c}>
              <span className="bar-label">{CAT_ICON[c] || '📦'} {c}</span>
              <div className="bar"><div style={{ width: `${(v / maxCat) * 100}%` }} /></div>
              <span className="bar-val">{brl(v)}</span>
            </div>
          ))}
        </section>
      )}

      <section>
        {!loading && groups.length === 0 && <Empty icon="💸" text="Nenhum lançamento neste mês. Toque em ＋ ou peça ao Claude: “gastei 32 reais no almoço”." />}
        {groups.map(([d, es]) => (
          <div key={d} className="group">
            <div className="group-head">{dayLabel(d)}</div>
            {es.map((e) => (
              <button key={e.id} className="row" onClick={() => setSel(e)}>
                <span className="row-icon">{CAT_ICON[e.data?.category] || (e.kind === 'income' ? '💵' : '📦')}</span>
                <span className="row-main">
                  <span className="row-title">{e.title || e.data?.category}</span>
                  <span className="row-sub">{e.data?.category} <SourceTag source={e.source} /></span>
                </span>
                <span className={`row-amount ${e.kind === 'income' ? 'pos' : 'neg'}`}>{e.kind === 'income' ? '+' : '−'} {brl(Number(e.amount))}</span>
              </button>
            ))}
          </div>
        ))}
      </section>

      <Fab onClick={() => startAdd('expense')} />

      <Sheet open={open} title={kind === 'expense' ? 'Nova despesa' : 'Nova receita'} onClose={() => setOpen(false)}>
        <form className="form" onSubmit={save}>
          <div className="seg">
            <button type="button" className={kind === 'expense' ? 'on neg' : ''} onClick={() => { setKind('expense'); setCategory('Alimentação') }}>Despesa</button>
            <button type="button" className={kind === 'income' ? 'on pos' : ''} onClick={() => { setKind('income'); setCategory('Salário') }}>Receita</button>
          </div>
          <input className="big-input" inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus required />
          <div className="chips">
            {(kind === 'expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
              <button type="button" key={c} className={`chip ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}>{CAT_ICON[c]} {c}</button>
            ))}
          </div>
          <input placeholder="Descrição (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          <button className="btn primary block">Salvar</button>
        </form>
      </Sheet>

      <Sheet open={!!sel} title="Lançamento" onClose={() => setSel(null)}>
        {sel && (
          <div className="form">
            <div className={`hero-value ${sel.kind === 'income' ? 'pos' : 'neg'}`}>{brl(Number(sel.amount))}</div>
            <p><b>{sel.title}</b><br /><span className="muted">{sel.data?.category} · {new Date(sel.occurred_at).toLocaleDateString('pt-BR')}</span></p>
            {sel.source === 'claude' && <p className="muted small">✦ Registrado pelo Claude</p>}
            <button className="btn danger block" onClick={async () => { await remove(sel.id); setSel(null) }}>Apagar lançamento</button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
