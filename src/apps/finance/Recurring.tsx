import { useMemo, useState } from 'react'
import { useEntries, type Entry } from '../../lib/entries'
import { brl } from '../../lib/format'
import { Empty, Fab, Sheet } from '../../shell/ui'
import { BrandBox, Ico, IconBox } from '../../shell/icons'
import {
  EXPENSE_METHODS, analyze, draftToRow, missingFields, monthOf, monthlyCost, nextCharge, recurringState, shortDay, todayBRT,
  type RecState, type Row,
} from '../../../supabase/functions/_shared/money.ts'
import { SourcePicker, colorOf, sourceOf, type Source } from './banks'
import { moneyInput, parseMoney } from './cats'

export type RecurringConfig = {
  app: 'subscriptions' | 'fixed'
  noun: string // "assinatura" | "gasto fixo"
  icon: string
  cats: { name: string; icon: string; finance: string }[]
  emptyText: string
  allowAnnual: boolean
  variableHint?: boolean
}

const STATE: Record<RecState, { label: (d: string) => string; cls: string; order: number }> = {
  atrasado: { label: (d) => `Venceu ${shortDay(d)} · a cobrança já saiu?`, cls: 'st-late', order: 0 },
  hoje: { label: () => 'Vence hoje', cls: 'st-late', order: 0 },
  em_breve: { label: (d) => `Vence ${shortDay(d)}`, cls: 'st-open', order: 1 },
  pago: { label: () => 'Pago este mês', cls: 'st-paid', order: 2 },
  nao_cobrado: { label: () => 'Não cobrado este mês', cls: 'st-future', order: 2 },
  outro_mes: { label: () => 'Anual', cls: 'st-future', order: 3 },
  inativo: { label: () => 'Cancelado', cls: 'st-future', order: 4 },
}

/** Tela comum de Assinaturas e Gastos fixos. */
export default function Recurring({ cfg }: { cfg: RecurringConfig }) {
  const rec = useEntries(cfg.app)
  const fin = useEntries('finance', 5000)
  const rows = fin.items as unknown as Row[]
  const accounts = fin.items.filter((e) => e.kind === 'account' && !e.data?.archived)
  const cards = fin.items.filter((e) => e.kind === 'card' && !e.data?.archived)
  const byId = new Map(fin.items.filter((e) => e.kind === 'account' || e.kind === 'card').map((e) => [e.id, e]))
  const month = monthOf(new Date().toISOString())
  const [group, setGroup] = useState<'status' | 'pagamento' | 'categoria'>('status')
  const [edit, setEdit] = useState<Partial<Entry> | null>(null)
  const [paying, setPaying] = useState<Entry | null>(null)

  const items = rec.items.filter((e) => e.kind === 'item')
  const st = (e: Entry) => recurringState(e as unknown as Row, rows, month)
  const active = items.filter((e) => e.data?.active !== false)
  const inactive = items.filter((e) => e.data?.active === false)
  const totalMonthly = active.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
  const paidSum = active.reduce((s, e) => s + Number(st(e).paid?.amount || 0), 0)
  const pendingSum = active.filter((e) => ['atrasado', 'hoje', 'em_breve'].includes(st(e).state)).reduce((s, e) => s + Number(e.amount), 0)
  const savings = inactive.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
  const catOf = (e: Entry) => cfg.cats.find((c) => c.name === e.data?.category) || cfg.cats[cfg.cats.length - 1]
  const skip = async (e: Entry) => rec.update(e.id, { data: { ...e.data, skipped: [...new Set([...(e.data?.skipped || []), month])] } })
  const unskip = async (e: Entry) => rec.update(e.id, { data: { ...e.data, skipped: (e.data?.skipped || []).filter((m: string) => m !== month) } })

  const sections: [string, Entry[], number][] = useMemo(() => {
    const sum = (xs: Entry[]) => xs.reduce((s, e) => s + monthlyCost(Number(e.amount), e.data?.cycle), 0)
    if (group === 'status') {
      const pend = active.filter((e) => STATE[st(e).state].order < 2).sort((a, b) => st(a).dueDate.localeCompare(st(b).dueDate))
      const done = active.filter((e) => STATE[st(e).state].order >= 2)
      return ([['A pagar este mês', pend, sum(pend)], ['Pagos / outros meses', done, sum(done)]] as [string, Entry[], number][]).filter((s) => s[1].length)
    }
    const g = new Map<string, Entry[]>()
    for (const e of active) {
      const k = group === 'pagamento' ? (e.data?.card_id || e.data?.account_id || 'none') : catOf(e).name
      g.set(k, [...(g.get(k) || []), e])
    }
    return [...g.entries()].map(([k, xs]) => [
      group === 'pagamento' ? (byId.get(k)?.title || 'Sem forma de pagamento') : k,
      xs, sum(xs),
    ] as [string, Entry[], number]).sort((a, b) => b[2] - a[2])
  }, [group, rec.items, fin.items])

  const Item = ({ e }: { e: Entry }) => {
    const s = st(e)
    const src = byId.get(e.data?.card_id || e.data?.account_id)
    const label = s.state === 'outro_mes' ? `Anual · ${shortDay(nextCharge(Number(e.data?.day) || 1, 'anual', Number(e.data?.month)))}` : STATE[s.state].label(s.dueDate)
    return (
      <button className={`row sub ${e.data?.active === false ? 'off' : ''}`} onClick={() => setEdit(e)}>
        {cfg.app === 'subscriptions' ? <BrandBox name={e.title} icon={catOf(e).icon} /> : <IconBox name={catOf(e).icon} />}
        <span className="row-main">
          <span className="row-title">{e.title}</span>
          <span className="row-sub">
            {src ? <span className="src-tag" style={{ ['--bank' as any]: colorOf(src) }}>{src.title}</span> : <span className="status st-late">sem forma de pagamento</span>}
            {e.data?.active !== false && <span className={`status ${STATE[s.state].cls}`}>{label}</span>}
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

      <Fab onClick={() => setEdit({ title: '', amount: null, data: { cycle: 'mensal', active: true } })} />

      {edit && (
        <EditSheet cfg={cfg} value={edit} accounts={accounts} cards={cards} state={edit.id ? st(edit as Entry) : undefined}
          onClose={() => setEdit(null)} rec={rec}
          onPay={() => { setPaying(edit as Entry); setEdit(null) }}
          onSkip={async () => { await skip(edit as Entry); setEdit(null) }}
          onUnskip={async () => { await unskip(edit as Entry); setEdit(null) }}
          onUnpay={async () => { const p = st(edit as Entry).paid; if (p) await fin.remove(p.id); setEdit(null) }} />
      )}
      {paying && (
        <ChargeSheet cfg={cfg} item={paying} rows={rows} accounts={accounts} cards={cards} onClose={() => setPaying(null)} add={(r) => fin.add(r as Partial<Entry>)} />
      )}
    </div>
  )
}

function EditSheet({ cfg, value, accounts, cards, state, onClose, rec, onPay, onUnpay, onSkip, onUnskip }: {
  cfg: RecurringConfig; value: Partial<Entry>; accounts: Entry[]; cards: Entry[]; state?: ReturnType<typeof recurringState>
  onClose: () => void; rec: ReturnType<typeof useEntries>; onPay: () => void; onUnpay: () => void; onSkip: () => void; onUnskip: () => void
}) {
  const [title, setTitle] = useState(value.title || '')
  const [amount, setAmount] = useState(moneyInput(value.amount))
  const [category, setCategory] = useState<string>(value.data?.category || '')
  const [cycle, setCycle] = useState(value.data?.cycle || 'mensal')
  const [day, setDay] = useState(value.data?.day ? String(value.data.day) : '')
  const [mon, setMon] = useState(String(value.data?.month ?? new Date().getMonth() + 1))
  const [src, setSrc] = useState<Source>(sourceOf(value.data))
  const [notes, setNotes] = useState(value.data?.notes || '')
  const [tried, setTried] = useState(false)
  const active = value.data?.active !== false
  const v = parseMoney(amount)
  const d = Number(day)
  const miss = [
    !title.trim() && 'nome', !(v > 0) && 'valor', !category && 'categoria', !(d >= 1 && d <= 31) && 'dia da cobrança (1 a 31)', !src && 'onde é cobrado (conta ou cartão)',
  ].filter(Boolean) as string[]

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (miss.length) return
    const { card_id: _c, account_id: _a, method: _m, ...rest } = value.data || {}
    const data = {
      ...rest, ...(src?.type === 'card' ? { card_id: src.id } : { account_id: src!.id }),
      category, cycle, day: d, month: cycle === 'anual' ? Number(mon) : undefined, notes: notes || undefined, active: value.data?.active ?? true,
    }
    const row = { title: title.trim(), amount: v, data: JSON.parse(JSON.stringify(data)) }
    if (value.id) await rec.update(value.id, row)
    else await rec.add({ kind: 'item', ...row })
    onClose()
  }
  const toggle = async () => { await rec.update(value.id!, { data: { ...value.data, active: !active } }); onClose() }
  const s = state?.state

  return (
    <Sheet open title={value.id ? value.title || '' : `Nova ${cfg.noun}`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        {value.id && active && s && (
          s === 'pago' ? (
            <div className="paid-box"><Ico name="check" size={16} stroke={2.2} /> Pago este mês: {brl(Number(state!.paid!.amount))} <button type="button" className="link small" onClick={onUnpay}>desfazer</button></div>
          ) : s === 'nao_cobrado' ? (
            <div className="paid-box muted">Marcado como não cobrado este mês <button type="button" className="link small" onClick={onUnskip}>desfazer</button></div>
          ) : s !== 'outro_mes' ? (
            <div className="quick-row">
              <button type="button" className="btn pos-soft" onClick={onPay}><Ico name="check" size={16} stroke={2.2} /> Foi cobrado</button>
              <button type="button" className="btn" onClick={onSkip}>Não foi cobrado</button>
            </div>
          ) : null
        )}
        <label className={tried && !title.trim() ? 'need' : ''}>Nome<input placeholder={cfg.app === 'subscriptions' ? 'Ex.: Netflix, Spotify, Plano TIM' : 'Ex.: Aluguel, Conta de luz'} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!value.id} /></label>
        <input className={`big-input ${tried && !(v > 0) ? 'need' : ''}`} inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        {cfg.variableHint && <p className="muted small">Se o valor muda todo mês (luz, água), coloque a média. Na hora de confirmar você informa o valor real.</p>}
        <div className={`chips ${tried && !category ? 'need' : ''}`}>
          {cfg.cats.map((c) => <button type="button" key={c.name} className={`chip ${category === c.name ? 'on' : ''}`} onClick={() => setCategory(c.name)}><Ico name={c.icon} size={16} /> {c.name}</button>)}
        </div>
        {cfg.allowAnnual && (
          <div className="seg">
            <button type="button" className={cycle === 'mensal' ? 'on' : ''} onClick={() => setCycle('mensal')}>Mensal</button>
            <button type="button" className={cycle === 'anual' ? 'on' : ''} onClick={() => setCycle('anual')}>Anual</button>
          </div>
        )}
        <div className="two">
          <label className={tried && !(d >= 1 && d <= 31) ? 'need' : ''}>Dia da cobrança<input inputMode="numeric" placeholder="1 a 31" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          {cycle === 'anual' && (
            <label>Mês<select value={mon} onChange={(e) => setMon(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2026, i, 1).toLocaleDateString('pt-BR', { month: 'long' })}</option>)}
            </select></label>
          )}
        </div>
        <div className={tried && !src ? 'need' : ''}>
          <SourcePicker label="Cobrado em" accounts={accounts} cards={cards} value={src} onChange={setSrc} />
        </div>
        <input placeholder="Observação (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {tried && miss.length > 0 && <div className="error">Falta: {miss.join(' · ')}</div>}
        <button className="btn primary block">Salvar</button>
        {value.id && (
          <>
            <button type="button" className="btn block" onClick={toggle}>{active ? (cfg.app === 'subscriptions' ? 'Cancelar / pausar' : 'Pausar') : 'Reativar'}</button>
            <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar de vez? Os pagamentos já lançados continuam em Finanças.')) { await rec.remove(value.id!); onClose() } }}>Apagar</button>
          </>
        )}
      </form>
    </Sheet>
  )
}

/**
 * Confirma a cobrança do mês: vira um gasto em Finanças (no cartão, entra na fatura).
 * Regra: um pagamento por mês para cada item.
 */
export function ChargeSheet({ cfg, item, rows, accounts, cards, onClose, add }: {
  cfg: RecurringConfig; item: Entry; rows: Row[]; accounts: Entry[]; cards: Entry[]; onClose: () => void; add: (r: Record<string, unknown>) => Promise<void>
}) {
  const today = todayBRT()
  const month = today.slice(0, 7)
  const st = recurringState(item as unknown as Row, rows, month, today)
  const [amount, setAmount] = useState(moneyInput(item.amount))
  const [src, setSrc] = useState<Source>(sourceOf(item.data))
  const [method, setMethod] = useState('')
  const [day, setDay] = useState(st.dueDate < today ? st.dueDate : today)
  const [tried, setTried] = useState(false)
  const cat = cfg.cats.find((c) => c.name === item.data?.category)
  const draft = {
    kind: 'expense' as const, amount: parseMoney(amount), title: item.title || '', category: cat?.finance || 'Outros',
    account_id: src?.type === 'account' ? src.id : undefined, card_id: src?.type === 'card' ? src.id : undefined,
    method: method || undefined, installments: 1, counterpart: item.title || '', day, period: day === today ? 'agora' : 'nao_lembro',
  }
  const miss = missingFields(draft, rows, today)
  const row = draftToRow({ ...draft, day: day > today ? today : day }, rows)
  row.data = { ...row.data, recurring_app: cfg.app, recurring_id: item.id, ref_month: month }
  const fx = src && draft.amount > 0 ? analyze(rows, row, undefined, today) : null
  const isWallet = accounts.find((a) => a.id === src?.id)?.data?.bank === 'Carteira'

  if (st.paid) {
    return <Sheet open title={item.title || ''} onClose={onClose}><p className="muted">Já foi registrado um pagamento este mês ({brl(Number(st.paid.amount))}).</p></Sheet>
  }
  return (
    <Sheet open title={`${item.title} foi cobrado`} onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault()
        setTried(true)
        if (miss.length) return
        await add(row)
        onClose()
      }}>
        <span className="field-label">{cfg.variableHint ? 'Valor real desta conta' : 'Valor cobrado'}</span>
        <input className="big-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        <SourcePicker label="Pago com" accounts={accounts} cards={cards} value={src} onChange={(s) => { setSrc(s); setMethod('') }} />
        {src?.type === 'account' && !isWallet && (
          <div className={`chips ${tried && !method ? 'need' : ''}`}>{EXPENSE_METHODS.map((m) => <button type="button" key={m} className={`chip ${method === m ? 'on' : ''}`} onClick={() => setMethod(m)}>{m}</button>)}</div>
        )}
        <label>Dia da cobrança<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
        {fx && (
          <div className="preview">
            <span className="field-label">O que vai acontecer</span>
            <ul>{fx.effects.map((t, i) => <li key={i}>{t}</li>)}</ul>
            {fx.warnings.length > 0 && <ul className="warns">{fx.warnings.map((t, i) => <li key={i}><Ico name="alert" size={14} /> {t}</li>)}</ul>}
          </div>
        )}
        {tried && miss.length > 0 && <div className="error">Falta: {miss.join(' · ')}</div>}
        <button className="btn primary block">Confirmar pagamento</button>
      </form>
    </Sheet>
  )
}
