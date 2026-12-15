import { useMemo, useState } from 'react'
import { useEntries, type Entry } from '../../lib/entries'
import { brl, todayISO } from '../../lib/format'
import { Empty, Fab, Sheet, SourceTag } from '../../shell/ui'
import { monthOf, monthlyCost, nextCharge } from '../../../supabase/functions/_shared/money.ts'
import { SourcePicker, colorOf, sourceData, sourceOf, type Source } from './banks'

export type RecurringConfig = {
  app: 'subscriptions' | 'fixed'
  noun: string // "assinatura" | "gasto fixo"
  icon: string
  cats: { name: string; icon: string; finance: string }[]
  emptyText: string
  allowAnnual: boolean
  variableHint?: boolean
}

const fmt = (d: string) => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
const num = (s: string) => parseFloat(String(s).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))

/** Tela comum de Assinaturas e Gastos fixos: cadastro, total mensal, por onde é pago e "pago este mês". */
export default function Recurring({ cfg }: { cfg: RecurringConfig }) {
  const rec = useEntries(cfg.app)
  const fin = useEntries('finance', 5000)
  const accounts = fin.items.filter((e) => e.kind === 'account')
  const cards = fin.items.filter((e) => e.kind === 'card')
  const byId = new Map([...accounts, ...cards].map((e) => [e.id, e]))
  const month = monthOf(new Date().toISOString())
  const today = todayISO()
  const [group, setGroup] = useState<'status' | 'pagamento' | 'categoria'>('status')
  const [edit, setEdit] = useState<Partial<Entry> | null>(null)
  const [paying, setPaying] = useState<Entry | null>(null)

  const items = rec.items.filter((e) => e.kind === 'item')
  const active = items.filter((e) => e.data?.active !== false)
  const inactive = items.filter((e) => e.data?.active === false)
  const paidThisMonth = useMemo(() => {
    const m = new Map<string, Entry>()
    for (const f of fin.items) if (f.kind === 'expense' && f.data?.recurring_id && f.data?.ref_month === month) m.set(f.data.recurring_id, f)
    return m
  }, [fin.items, month])
  const isDueThisMonth = (e: Entry) => e.data?.cycle !== 'anual' || Number(e.data?.month) === Number(month.split('-')[1])
  const dueThisMonth = active.filter(isDueThisMonth)
  const totalMonthly = active.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
  const paidSum = dueThisMonth.filter((e) => paidThisMonth.has(e.id)).reduce((s, e) => s + Number(paidThisMonth.get(e.id)!.amount), 0)
  const pendingSum = dueThisMonth.filter((e) => !paidThisMonth.has(e.id)).reduce((s, e) => s + Number(e.amount), 0)
  const savings = inactive.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
  const catOf = (e: Entry) => cfg.cats.find((c) => c.name === e.data?.category) || cfg.cats[cfg.cats.length - 1]

  const status = (e: Entry) => {
    if (!isDueThisMonth(e)) return { label: `Anual · ${fmt(nextCharge(Number(e.data?.day) || 1, 'anual', Number(e.data?.month)))}`, cls: 'st-future', order: 3 }
    if (paidThisMonth.has(e.id)) return { label: 'Pago este mês', cls: 'st-paid', order: 2 }
    const d = `${month}-${String(Math.min(Number(e.data?.day) || 1, 28)).padStart(2, '0')}`
    if (d < today) return { label: `Atrasado · dia ${e.data?.day}`, cls: 'st-late', order: 0 }
    if (d === today) return { label: 'Vence hoje', cls: 'st-late', order: 0 }
    return { label: `Vence dia ${e.data?.day}`, cls: 'st-open', order: 1 }
  }

  const sections: [string, Entry[], number][] = useMemo(() => {
    const sum = (xs: Entry[]) => xs.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
    if (group === 'status') {
      const pend = active.filter((e) => status(e).order < 2).sort((a, b) => (Number(a.data?.day) || 0) - (Number(b.data?.day) || 0))
      const done = active.filter((e) => status(e).order >= 2)
      return ([['A pagar este mês', pend, sum(pend)], ['Pagos / outros meses', done, sum(done)]] as [string, Entry[], number][]).filter((s) => s[1].length)
    }
    const g = new Map<string, Entry[]>()
    for (const e of active) {
      const k = group === 'pagamento' ? (e.data?.card_id || e.data?.account_id || 'none') : catOf(e).name
      g.set(k, [...(g.get(k) || []), e])
    }
    return [...g.entries()].map(([k, xs]) => [
      group === 'pagamento' ? (byId.get(k)?.title || 'Forma de pagamento não definida') : `${cfg.cats.find((c) => c.name === k)?.icon || ''} ${k}`,
      xs, sum(xs),
    ] as [string, Entry[], number]).sort((a, b) => b[2] - a[2])
  }, [group, rec.items, fin.items])

  const Item = ({ e }: { e: Entry }) => {
    const st = status(e)
    const src = byId.get(e.data?.card_id || e.data?.account_id)
    return (
      <button className={`row sub ${e.data?.active === false ? 'off' : ''}`} onClick={() => setEdit(e)}>
        <span className="row-icon">{catOf(e).icon}</span>
        <span className="row-main">
          <span className="row-title">{e.title}</span>
          <span className="row-sub">
            {src ? <span className="src-tag" style={{ ['--bank' as any]: colorOf(src) }}>{src.kind === 'card' ? '💳 ' : ''}{src.title}</span> : <span className="muted">sem forma de pagamento</span>}
            {e.data?.active !== false && <span className={`status ${st.cls}`}>{st.label}</span>}
            <SourceTag source={e.source} />
          </span>
        </span>
        <span className="row-amount">
          {brl(Number(e.amount))}<small className="muted">/{e.data?.cycle === 'anual' ? 'ano' : 'mês'}</small>
        </span>
      </button>
    )
  }

  return (
    <div className="app-page">
      <div className={`hero-card rec ${cfg.app}`}>
        <span className="muted small">Total por mês ({active.length} ativo{active.length === 1 ? '' : 's'})</span>
        <div className="hero-value">{brl(totalMonthly)}</div>
        <div className="stats-row">
          <div className="stat pos"><span className="stat-label">Pago este mês</span><span className="stat-value">{brl(paidSum)}</span></div>
          <div className="stat neg"><span className="stat-label">Falta pagar</span><span className="stat-value">{brl(pendingSum)}</span></div>
        </div>
        {totalMonthly > 0 && <span className="muted small">≈ {brl(totalMonthly * 12)} por ano</span>}
      </div>

      <div className="seg">
        <button className={group === 'status' ? 'on' : ''} onClick={() => setGroup('status')}>Status</button>
        <button className={group === 'pagamento' ? 'on' : ''} onClick={() => setGroup('pagamento')}>Pagamento</button>
        <button className={group === 'categoria' ? 'on' : ''} onClick={() => setGroup('categoria')}>Categoria</button>
      </div>

      {!rec.loading && items.length === 0 && <Empty icon={cfg.icon} text={cfg.emptyText} />}
      {sections.map(([title, xs, total]) => (
        <div key={title} className="group">
          <div className="group-head split"><span>{title}</span><span>{brl(total)}/mês</span></div>
          <div className="card list">{xs.map((e) => <Item key={e.id} e={e} />)}</div>
        </div>
      ))}

      {inactive.length > 0 && (
        <div className="group">
          <div className="group-head split"><span>Canceladas / pausadas</span><span className="pos">economia de {brl(savings)}/mês</span></div>
          <div className="card list">{inactive.map((e) => <Item key={e.id} e={e} />)}</div>
        </div>
      )}

      <Fab onClick={() => setEdit({ title: '', amount: null, data: { category: cfg.cats[0].name, cycle: 'mensal', day: 10, active: true } })} />

      {edit && (
        <EditSheet cfg={cfg} value={edit} accounts={accounts} cards={cards} paid={edit.id ? paidThisMonth.get(edit.id) : undefined}
          onClose={() => setEdit(null)} rec={rec}
          onPay={() => { setPaying(edit as Entry); setEdit(null) }}
          onUnpay={async () => { const p = paidThisMonth.get(edit.id!); if (p) await fin.remove(p.id); setEdit(null) }} />
      )}
      {paying && (
        <PaySheet cfg={cfg} item={paying} month={month} accounts={accounts} cards={cards} onClose={() => setPaying(null)} add={fin.add} />
      )}
    </div>
  )
}

function EditSheet({ cfg, value, accounts, cards, paid, onClose, rec, onPay, onUnpay }: {
  cfg: RecurringConfig; value: Partial<Entry>; accounts: Entry[]; cards: Entry[]; paid?: Entry
  onClose: () => void; rec: ReturnType<typeof useEntries>; onPay: () => void; onUnpay: () => void
}) {
  const [title, setTitle] = useState(value.title || '')
  const [amount, setAmount] = useState(value.amount != null ? String(value.amount).replace('.', ',') : '')
  const [category, setCategory] = useState(value.data?.category || cfg.cats[0].name)
  const [cycle, setCycle] = useState(value.data?.cycle || 'mensal')
  const [day, setDay] = useState(String(value.data?.day ?? 10))
  const [mon, setMon] = useState(String(value.data?.month ?? new Date().getMonth() + 1))
  const [src, setSrc] = useState<Source>(sourceOf(value.data))
  const [notes, setNotes] = useState(value.data?.notes || '')
  const active = value.data?.active !== false

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const data = {
      ...(value.data || {}), card_id: undefined, account_id: undefined, ...sourceData(src), method: undefined,
      category, cycle, day: Math.min(31, Math.max(1, Number(day) || 1)), month: cycle === 'anual' ? Number(mon) : undefined, notes: notes || undefined,
      active: value.data?.active ?? true,
    }
    const row = { title: title.trim(), amount: num(amount) || 0, data: JSON.parse(JSON.stringify(data)) }
    if (value.id) await rec.update(value.id, row)
    else await rec.add({ kind: 'item', ...row })
    onClose()
  }
  const toggle = async () => { await rec.update(value.id!, { data: { ...value.data, active: !active } }); onClose() }

  return (
    <Sheet open title={value.id ? value.title || '' : `Nova ${cfg.noun}`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        {value.id && active && (
          paid ? (
            <div className="paid-box">✓ Pago este mês: {brl(Number(paid.amount))} <button type="button" className="link small" onClick={onUnpay}>desfazer</button></div>
          ) : (
            <button type="button" className="btn pos-soft block" onClick={onPay}>✓ Registrar pagamento deste mês</button>
          )
        )}
        <input placeholder={cfg.app === 'subscriptions' ? 'Nome (ex.: Netflix, Spotify, Plano TIM)' : 'Nome (ex.: Aluguel, Conta de luz)'} value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus={!value.id} />
        <input className="big-input" inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        {cfg.variableHint && <p className="muted small">Se o valor muda todo mês (luz, água), coloque a média. Na hora de pagar você ajusta.</p>}
        <div className="chips">
          {cfg.cats.map((c) => <button type="button" key={c.name} className={`chip ${category === c.name ? 'on' : ''}`} onClick={() => setCategory(c.name)}>{c.icon} {c.name}</button>)}
        </div>
        {cfg.allowAnnual && (
          <div className="seg">
            <button type="button" className={cycle === 'mensal' ? 'on' : ''} onClick={() => setCycle('mensal')}>Mensal</button>
            <button type="button" className={cycle === 'anual' ? 'on' : ''} onClick={() => setCycle('anual')}>Anual</button>
          </div>
        )}
        <div className="two">
          <label>Dia da cobrança<input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          {cycle === 'anual' && (
            <label>Mês<select value={mon} onChange={(e) => setMon(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2026, i, 1).toLocaleDateString('pt-BR', { month: 'long' })}</option>)}
            </select></label>
          )}
        </div>
        <SourcePicker label="Cobrado em" accounts={accounts} cards={cards} value={src} onChange={setSrc} />
        <input placeholder="Observação (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button className="btn primary block">Salvar</button>
        {value.id && (
          <>
            <button type="button" className="btn block" onClick={toggle}>{active ? (cfg.app === 'subscriptions' ? 'Cancelar / pausar' : 'Pausar') : 'Reativar'}</button>
            <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar de vez?')) { await rec.remove(value.id!); onClose() } }}>Apagar</button>
          </>
        )}
      </form>
    </Sheet>
  )
}

function PaySheet({ cfg, item, month, accounts, cards, onClose, add }: {
  cfg: RecurringConfig; item: Entry; month: string; accounts: Entry[]; cards: Entry[]; onClose: () => void; add: (e: Partial<Entry>) => Promise<void>
}) {
  const [amount, setAmount] = useState(String(item.amount ?? '').replace('.', ','))
  const [src, setSrc] = useState<Source>(sourceOf(item.data))
  const cat = cfg.cats.find((c) => c.name === item.data?.category)
  return (
    <Sheet open title={`Pagar ${item.title}`} onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault()
        await add({
          kind: 'expense', amount: num(amount), title: item.title,
          data: { category: cat?.finance || 'Outros', ...sourceData(src), recurring_app: cfg.app, recurring_id: item.id, ref_month: month, counterpart: item.title },
        })
        onClose()
      }}>
        <input className="big-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        <SourcePicker label="Pago com" accounts={accounts} cards={cards} value={src} onChange={setSrc} />
        <p className="muted small">Vai aparecer em Finanças{src?.type === 'card' ? ' e na fatura do cartão' : ''}.</p>
        <button className="btn primary block">Confirmar pagamento</button>
        {accounts.length + cards.length > 0 && !src && <p className="muted small center">Dica: escolha a conta ou cartão para saber de onde saiu.</p>}
      </form>
    </Sheet>
  )
}
