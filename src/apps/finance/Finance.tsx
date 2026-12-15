import { useMemo, useState } from 'react'
import { useEntries, type Entry } from '../../lib/entries'
import { brl, dayLabel, dayToISO, monthLabel, todayISO } from '../../lib/format'
import { Empty, Sheet, SourceTag, Stat } from '../../shell/ui'
import {
  accountBalance, addMonths, cardInvoices, cardUsed, dayOf, invoiceFor, monthOf, monthSummary,
  type Card, type Invoice, type Parcel, type Row,
} from '../../../supabase/functions/_shared/money.ts'
import { BANKS, BankBadge, SourcePicker, colorOf, sourceData, type Source } from './banks'

export const EXPENSE_CATS = ['Alimentação', 'Mercado', 'Transporte', 'Moradia', 'Contas', 'Saúde', 'Lazer', 'Compras', 'Educação', 'Assinaturas', 'Outros']
export const INCOME_CATS = ['Salário', 'Freela', 'Vendas', 'Investimentos', 'Reembolso', 'Presente', 'Outros']
export const CAT_ICON: Record<string, string> = {
  Alimentação: '🍔', Mercado: '🛒', Transporte: '🚗', Moradia: '🏠', Contas: '💡', Saúde: '💊', Lazer: '🎮', Compras: '🛍️',
  Educação: '📚', Assinaturas: '📺', Outros: '📦', Salário: '💼', Freela: '💻', Vendas: '🏷️', Investimentos: '📈', Presente: '🎁', Reembolso: '↩️',
}
const METHODS = ['Pix', 'Débito', 'Boleto', 'Dinheiro']
const STATUS: Record<Invoice['status'], { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'st-open' }, fechada: { label: 'Fechada', cls: 'st-closed' }, paga: { label: 'Paga', cls: 'st-paid' },
  vencida: { label: 'Vencida', cls: 'st-late' }, futura: { label: 'Futura', cls: 'st-future' },
}
const fmtDay = (d: string) => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
const num = (s: string) => parseFloat(String(s).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))

type TxKind = 'expense' | 'income' | 'transfer'

export default function Finance() {
  const fin = useEntries('finance', 5000)
  const rows = fin.items as unknown as Row[]
  const accounts = useMemo(() => fin.items.filter((e) => e.kind === 'account').sort((a, b) => a.created_at.localeCompare(b.created_at)), [fin.items])
  const cards = useMemo(() => fin.items.filter((e) => e.kind === 'card').sort((a, b) => a.created_at.localeCompare(b.created_at)), [fin.items])
  const byId = useMemo(() => new Map([...accounts, ...cards].map((e) => [e.id, e])), [accounts, cards])

  const [tab, setTab] = useState<'resumo' | 'contas' | 'cartoes'>('resumo')
  const [month, setMonth] = useState(monthOf(new Date().toISOString()))
  const sum = useMemo(() => monthSummary(rows, month), [rows, month])
  const balances = useMemo(() => new Map(accounts.map((a) => [a.id, accountBalance(rows, a as unknown as Row)])), [rows, accounts])
  const totalBalance = [...balances.values()].reduce((s, v) => s + v, 0)

  // formulários
  const [tx, setTx] = useState<null | { kind: TxKind }>(null)
  const [acctForm, setAcctForm] = useState<null | Partial<Entry>>(null)
  const [cardForm, setCardForm] = useState<null | Partial<Entry>>(null)
  const [acctView, setAcctView] = useState<Entry | null>(null)
  const [cardView, setCardView] = useState<Entry | null>(null)
  const [detail, setDetail] = useState<Entry | null>(null)

  const groups = useMemo(() => {
    const g: Record<string, Parcel[]> = {}
    for (const p of sum.items) (g[dayOf(p.row.occurred_at)] ||= []).push(p)
    return Object.entries(g)
  }, [sum.items])
  const cats = Object.entries(sum.byCat).sort((a, b) => b[1] - a[1])
  const srcs = Object.entries(sum.bySource).sort((a, b) => b[1] - a[1])
  const maxCat = cats[0]?.[1] || 1

  return (
    <div className="app-page">
      <div className="seg tabs">
        <button className={tab === 'resumo' ? 'on' : ''} onClick={() => setTab('resumo')}>Resumo</button>
        <button className={tab === 'contas' ? 'on' : ''} onClick={() => setTab('contas')}>Contas</button>
        <button className={tab === 'cartoes' ? 'on' : ''} onClick={() => setTab('cartoes')}>Cartões</button>
      </div>

      {tab === 'resumo' && (
        <>
          <div className="hero-card finance">
            <span className="muted small">Dinheiro nas contas</span>
            <div className={`hero-value ${totalBalance < 0 ? 'neg' : ''}`}>{brl(totalBalance)}</div>
            <div className="month-nav compact">
              <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
              <strong>{monthLabel(month)}</strong>
              <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))}>›</button>
            </div>
            <div className="stats-row">
              <Stat label="Entrou" value={brl(sum.income)} tone="pos" />
              <Stat label="Saiu" value={brl(sum.expense)} tone="neg" />
            </div>
          </div>

          <div className="quick-row three">
            <button className="btn neg-soft" onClick={() => setTx({ kind: 'expense' })}>− Gasto</button>
            <button className="btn pos-soft" onClick={() => setTx({ kind: 'income' })}>＋ Entrada</button>
            <button className="btn soft" onClick={() => setTx({ kind: 'transfer' })}>⇄ Transferir</button>
          </div>

          {cards.length > 0 && (
            <section className="card">
              <h4>Faturas abertas</h4>
              {cards.map((c) => {
                const invs = cardInvoices(rows, c as unknown as Card)
                const open = invs.find((i) => i.key === invoiceFor(new Date().toISOString(), c as unknown as Card))!
                const late = invs.filter((i) => i.status === 'vencida' || i.status === 'fechada')
                return (
                  <button key={c.id} className="row plain" onClick={() => { setCardView(c) }}>
                    <BankBadge e={c} icon="💳" />
                    <span className="row-main">
                      <span className="row-title">{c.title}</span>
                      <span className="row-sub">vence {fmtDay(open.due)}{late.length > 0 && <b className="neg"> · {late.length} a pagar</b>}</span>
                    </span>
                    <span className="row-amount">{brl(open.total)}</span>
                  </button>
                )
              })}
            </section>
          )}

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

          {srcs.length > 0 && (accounts.length > 0 || cards.length > 0) && (
            <section className="card">
              <h4>De onde saiu o dinheiro</h4>
              {srcs.map(([id, v]) => {
                const s = byId.get(id)
                return (
                  <div className="bar-row" key={id}>
                    <span className="bar-label">{s ? <><BankBadge e={s} size={18} icon={s.kind === 'card' ? '💳' : undefined} /> {s.title}</> : '❔ Não informado'}</span>
                    <div className="bar"><div style={{ width: `${(v / (srcs[0][1] || 1)) * 100}%`, background: s ? colorOf(s) : undefined }} /></div>
                    <span className="bar-val">{brl(v)}</span>
                  </div>
                )
              })}
            </section>
          )}

          <section>
            {!fin.loading && groups.length === 0 && <Empty icon="💸" text="Nenhum lançamento neste mês. Use os botões acima ou peça ao Claude: “gastei 32 no almoço no cartão Nubank”." />}
            {groups.map(([d, ps]) => (
              <div key={d} className="group">
                <div className="group-head">{dayLabel(d)}</div>
                {ps.map((p) => <TxRow key={p.row.id + p.index} p={p} byId={byId} onClick={() => setDetail(p.row as unknown as Entry)} />)}
              </div>
            ))}
          </section>
        </>
      )}

      {tab === 'contas' && (
        <>
          <div className="hero-card finance">
            <span className="muted small">Saldo total · {accounts.length} conta{accounts.length === 1 ? '' : 's'}</span>
            <div className={`hero-value ${totalBalance < 0 ? 'neg' : ''}`}>{brl(totalBalance)}</div>
          </div>
          {accounts.length === 0 && <Empty icon="🏦" text="Cadastre onde seu dinheiro fica: Nubank, Inter, Santander, Mercado Pago, carteira…" />}
          <div className="acct-list">
            {accounts.map((a) => {
              const b = balances.get(a.id) || 0
              return (
                <button key={a.id} className="acct" onClick={() => setAcctView(a)} style={{ ['--bank' as any]: colorOf(a) }}>
                  <BankBadge e={a} size={42} />
                  <span className="row-main"><span className="row-title">{a.title}</span><span className="row-sub">{b < 0 ? 'no negativo' : a.data?.bank !== a.title ? a.data?.bank : 'Conta'}</span></span>
                  <span className={`acct-bal ${b < 0 ? 'neg' : b === 0 ? 'muted' : ''}`}>{brl(b)}</span>
                </button>
              )
            })}
          </div>
          <div className="quick-row">
            <button className="btn primary" onClick={() => setAcctForm({ title: '', data: { bank: 'Nubank', initial: 0 } })}>＋ Nova conta</button>
            <button className="btn soft" disabled={accounts.length < 2} onClick={() => setTx({ kind: 'transfer' })}>⇄ Transferir</button>
          </div>
        </>
      )}

      {tab === 'cartoes' && (
        <>
          {cards.length === 0 && <Empty icon="💳" text="Cadastre seus cartões (Nubank, Inter, Santander…) com o dia de fechamento e vencimento para ver as faturas por mês." />}
          {cards.map((c) => {
            const card = c as unknown as Card
            const invs = cardInvoices(rows, card)
            const open = invs.find((i) => i.key === invoiceFor(new Date().toISOString(), card))!
            const used = cardUsed(rows, card)
            const limit = Number(c.data?.limit) || 0
            return (
              <button key={c.id} className="credit-card" style={{ ['--bank' as any]: colorOf(c) }} onClick={() => setCardView(c)}>
                <div className="cc-top"><b>{c.title}</b><span>💳</span></div>
                <div className="cc-mid">
                  <span className="small">Fatura de {monthLabel(open.key).split(' ')[0].toLowerCase()}</span>
                  <span className="cc-value">{brl(open.total)}</span>
                </div>
                <div className="cc-bottom">
                  <span>Fecha {fmtDay(open.closes)} · vence {fmtDay(open.due)}</span>
                  {limit > 0 && <span>{brl(Math.max(0, limit - used))} livre</span>}
                </div>
                {limit > 0 && <div className="cc-limit"><div style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>}
              </button>
            )
          })}
          <button className="btn primary block" onClick={() => setCardForm({ title: '', data: { bank: 'Nubank', closing_day: 3, due_day: 10, limit: '' } })}>＋ Novo cartão</button>
        </>
      )}

      {/* ---------- folhas ---------- */}
      {tx && <TxForm init={tx.kind} accounts={accounts} cards={cards} onClose={() => setTx(null)} onSave={fin.add} />}
      {acctForm && <AccountForm value={acctForm} onClose={() => setAcctForm(null)} fin={fin} />}
      {cardForm && <CardForm value={cardForm} accounts={accounts} onClose={() => setCardForm(null)} fin={fin} />}
      {acctView && (
        <AccountView a={acctView} rows={rows} balance={balances.get(acctView.id) || 0} byId={byId} fin={fin}
          onEdit={() => { setAcctForm(acctView); setAcctView(null) }} onClose={() => setAcctView(null)} onOpen={(e) => setDetail(e)} />
      )}
      {cardView && (
        <CardView c={cardView} rows={rows} accounts={accounts} fin={fin}
          onEdit={() => { setCardForm(cardView); setCardView(null) }} onClose={() => setCardView(null)} onOpen={(e) => setDetail(e)} />
      )}
      <Sheet open={!!detail} title="Lançamento" onClose={() => setDetail(null)}>
        {detail && <Detail e={detail} byId={byId} onDelete={async () => { await fin.remove(detail.id); setDetail(null) }} />}
      </Sheet>
    </div>
  )
}

/* ---------- linha de lançamento ---------- */
function TxRow({ p, byId, onClick }: { p: Parcel; byId: Map<string, Entry>; onClick: () => void }) {
  const e = p.row as unknown as Entry
  const src = byId.get(e.data?.card_id || e.data?.account_id)
  const inc = e.kind === 'income'
  return (
    <button className="row" onClick={onClick}>
      <span className="row-icon">{CAT_ICON[e.data?.category] || (inc ? '💵' : '📦')}</span>
      <span className="row-main">
        <span className="row-title">{e.title || e.data?.category}{p.total > 1 && <span className="muted"> · {p.index}/{p.total}</span>}</span>
        <span className="row-sub">
          {src ? <span className="src-tag" style={{ ['--bank' as any]: colorOf(src) }}>{src.kind === 'card' ? '💳 ' : ''}{src.title}</span> : e.data?.category}
          {e.data?.counterpart && <> · {inc ? 'de' : 'em'} {e.data.counterpart}</>}
          <SourceTag source={e.source} />
        </span>
      </span>
      <span className={`row-amount ${inc ? 'pos' : 'neg'}`}>{inc ? '+' : '−'} {brl(p.amount)}</span>
    </button>
  )
}

function Detail({ e, byId, onDelete }: { e: Entry; byId: Map<string, Entry>; onDelete: () => void }) {
  const src = byId.get(e.data?.card_id || e.data?.account_id)
  const label: Record<string, string> = { expense: 'Gasto', income: 'Entrada', transfer: 'Transferência', invoice_payment: 'Pagamento de fatura', adjust: 'Ajuste de saldo' }
  return (
    <div className="form">
      <div className={`hero-value ${e.kind === 'income' ? 'pos' : 'neg'}`}>{brl(Number(e.amount))}</div>
      <div className="kv">
        <span>Tipo</span><b>{label[e.kind] || e.kind}</b>
        {e.title && <><span>Descrição</span><b>{e.title}</b></>}
        {e.data?.category && <><span>Categoria</span><b>{CAT_ICON[e.data.category]} {e.data.category}</b></>}
        {src && <><span>{e.kind === 'income' ? 'Entrou em' : 'Saiu de'}</span><b>{src.kind === 'card' ? '💳 ' : ''}{src.title}</b></>}
        {e.data?.method && e.data.method !== 'credito' && <><span>Forma</span><b>{e.data.method}</b></>}
        {Number(e.data?.installments) > 1 && <><span>Parcelas</span><b>{e.data.installments}x de {brl(Number(e.amount) / e.data.installments)}</b></>}
        {e.data?.counterpart && <><span>{e.kind === 'income' ? 'Veio de' : 'Onde / para quem'}</span><b>{e.data.counterpart}</b></>}
        {e.kind === 'transfer' && <><span>De → Para</span><b>{byId.get(e.data?.from_account_id)?.title || '?'} → {byId.get(e.data?.to_account_id)?.title || '?'}</b></>}
        <span>Data</span><b>{new Date(e.occurred_at).toLocaleDateString('pt-BR')}</b>
        {e.source === 'claude' && <><span>Origem</span><b>✦ Registrado pelo Claude</b></>}
      </div>
      <button className="btn danger block" onClick={() => confirm('Apagar este lançamento?') && onDelete()}>Apagar lançamento</button>
    </div>
  )
}

/* ---------- novo lançamento ---------- */
function TxForm({ init, accounts, cards, onClose, onSave }: {
  init: TxKind; accounts: Entry[]; cards: Entry[]; onClose: () => void; onSave: (e: Partial<Entry>) => Promise<void>
}) {
  const [kind, setKind] = useState<TxKind>(init)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState(init === 'income' ? 'Salário' : 'Alimentação')
  const [src, setSrc] = useState<Source>(null)
  const [to, setTo] = useState<Source>(null)
  const [method, setMethod] = useState('Pix')
  const [inst, setInst] = useState(1)
  const [title, setTitle] = useState('')
  const [counterpart, setCounterpart] = useState('')
  const [day, setDay] = useState(todayISO())
  const [err, setErr] = useState('')
  const card = src?.type === 'card' ? (cards.find((c) => c.id === src.id) as unknown as Card) : null

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const v = num(amount)
    if (!v || v <= 0) return setErr('Digite um valor')
    const when = day === todayISO() ? new Date().toISOString() : dayToISO(day)
    if (kind === 'transfer') {
      if (!src || !to || src.id === to.id) return setErr('Escolha a conta de origem e a de destino')
      await onSave({ kind: 'transfer', amount: v, title: title || 'Transferência', data: { from_account_id: src.id, to_account_id: to.id }, occurred_at: when })
    } else {
      const data: Record<string, any> = { category, ...sourceData(src) }
      if (kind === 'expense' && src?.type === 'card') data.installments = inst
      if (src?.type !== 'card') data.method = method
      if (counterpart) data.counterpart = counterpart
      await onSave({ kind, amount: v, title: title || counterpart || category, data, occurred_at: when })
    }
    onClose()
  }

  return (
    <Sheet open title={kind === 'expense' ? 'Novo gasto' : kind === 'income' ? 'Nova entrada' : 'Transferência entre contas'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="seg">
          <button type="button" className={kind === 'expense' ? 'on neg' : ''} onClick={() => { setKind('expense'); setCategory('Alimentação') }}>Gasto</button>
          <button type="button" className={kind === 'income' ? 'on pos' : ''} onClick={() => { setKind('income'); setCategory('Salário'); if (src?.type === 'card') setSrc(null) }}>Entrada</button>
          <button type="button" className={kind === 'transfer' ? 'on' : ''} onClick={() => { setKind('transfer'); if (src?.type === 'card') setSrc(null) }}>Transferir</button>
        </div>
        <input className="big-input" inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />

        {kind === 'transfer' ? (
          <>
            <SourcePicker label="Sai de" accounts={accounts} cards={[]} allowCards={false} value={src} onChange={setSrc} />
            <SourcePicker label="Vai para" accounts={accounts} cards={[]} allowCards={false} value={to} onChange={setTo} />
          </>
        ) : (
          <>
            <SourcePicker label={kind === 'expense' ? 'Pago com' : 'Entrou em'} accounts={accounts} cards={cards} allowCards={kind === 'expense'} value={src} onChange={setSrc} />
            {kind === 'expense' && card && (
              <div className="inline-field">
                <span>Parcelas</span>
                <select value={inst} onChange={(e) => setInst(Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i === 1 ? 'À vista' : `${i}x${num(amount) ? ' de ' + brl(num(amount) / i) : ''}`}</option>)}
                </select>
                <span className="muted small">cai na fatura de {monthLabel(invoiceFor(day === todayISO() ? new Date().toISOString() : dayToISO(day), card)).toLowerCase()}</span>
              </div>
            )}
            {src?.type !== 'card' && (
              <div className="chips">{METHODS.map((m) => <button type="button" key={m} className={`chip ${method === m ? 'on' : ''}`} onClick={() => setMethod(m)}>{m}</button>)}</div>
            )}
            <div className="chips">
              {(kind === 'expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
                <button type="button" key={c} className={`chip ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}>{CAT_ICON[c]} {c}</button>
              ))}
            </div>
            <input placeholder={kind === 'expense' ? 'Onde / para quem (ex.: iFood, Posto Shell)' : 'De onde veio (ex.: Empresa X, cliente João)'} value={counterpart} onChange={(e) => setCounterpart(e.target.value)} />
          </>
        )}
        <input placeholder="Descrição (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        {err && <div className="error">{err}</div>}
        <button className="btn primary block">Salvar</button>
      </form>
    </Sheet>
  )
}

type Fin = ReturnType<typeof useEntries>

/* ---------- conta ---------- */
function AccountForm({ value, onClose, fin }: { value: Partial<Entry>; onClose: () => void; fin: Fin }) {
  const [bank, setBank] = useState(value.data?.bank || 'Nubank')
  const [title, setTitle] = useState(value.title || '')
  const [initial, setInitial] = useState(value.id ? '' : '')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = title.trim() || bank
    if (value.id) await fin.update(value.id, { title: name, data: { ...value.data, bank } })
    else await fin.add({ kind: 'account', title: name, data: { bank, initial: num(initial) || 0 } })
    onClose()
  }
  return (
    <Sheet open title={value.id ? 'Editar conta' : 'Nova conta'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <BankGrid value={bank} onChange={(b) => { setBank(b); if (!title || BANKS.some((x) => x.name === title)) setTitle(b) }} />
        <label>Nome da conta<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Nubank, Inter PJ, Carteira" /></label>
        {!value.id && <label>Saldo atual<input inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="R$ 0,00" /></label>}
        <button className="btn primary block">Salvar</button>
        {value.id && <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar esta conta? Os lançamentos continuam, mas sem a conta.')) { await fin.remove(value.id!); onClose() } }}>Apagar conta</button>}
      </form>
    </Sheet>
  )
}

function BankGrid({ value, onChange }: { value: string; onChange: (b: string) => void }) {
  return (
    <div className="bank-grid">
      {BANKS.map((b) => (
        <button type="button" key={b.name} className={`bank-opt ${value === b.name ? 'on' : ''}`} onClick={() => onChange(b.name)}>
          <span className="bank-dot" style={{ background: b.color }} />{b.name}
        </button>
      ))}
    </div>
  )
}

function AccountView({ a, rows, balance, byId, fin, onEdit, onClose, onOpen }: {
  a: Entry; rows: Row[]; balance: number; byId: Map<string, Entry>; fin: Fin; onEdit: () => void; onClose: () => void; onOpen: (e: Entry) => void
}) {
  const [adj, setAdj] = useState<string | null>(null)
  const moves = rows.filter((r) => {
    const d = r.data || {}
    return (d.account_id === a.id && r.kind !== 'account') || d.from_account_id === a.id || d.to_account_id === a.id
  }).slice(0, 80)
  const sign = (r: Row) => (r.kind === 'income' || (r.kind === 'transfer' && r.data.to_account_id === a.id) || (r.kind === 'adjust' && Number(r.amount) > 0) ? 1 : -1)
  return (
    <Sheet open title={a.title || 'Conta'} onClose={onClose}>
      <div className="form">
        <div className="acct-hero" style={{ ['--bank' as any]: colorOf(a) }}>
          <BankBadge e={a} size={46} />
          <div><span className="muted small">Saldo atual</span><div className={`hero-value ${balance < 0 ? 'neg' : ''}`}>{brl(balance)}</div></div>
        </div>
        {adj === null ? (
          <div className="quick-row">
            <button className="btn soft" onClick={() => setAdj('')}>Ajustar saldo</button>
            <button className="btn" onClick={onEdit}>Editar</button>
          </div>
        ) : (
          <form className="add-line" onSubmit={async (e) => {
            e.preventDefault()
            const real = num(adj)
            if (!isNaN(real)) await fin.add({ kind: 'adjust', amount: Math.round((real - balance) * 100) / 100, title: 'Ajuste de saldo', data: { account_id: a.id } })
            setAdj(null)
          }}>
            <input inputMode="decimal" placeholder="Saldo real no app do banco" value={adj} onChange={(e) => setAdj(e.target.value)} autoFocus />
            <button className="btn primary">OK</button>
          </form>
        )}
        <h4>Movimentações</h4>
        {moves.length === 0 && <p className="muted small">Nada ainda nesta conta.</p>}
        <div className="list">
          {moves.map((r) => {
            const s = sign(r)
            const label = r.kind === 'transfer' ? `${s > 0 ? 'De' : 'Para'} ${byId.get(s > 0 ? r.data.from_account_id : r.data.to_account_id)?.title || 'outra conta'}`
              : r.kind === 'invoice_payment' ? `Fatura ${byId.get(r.data.card_id)?.title || ''}` : r.title || r.data?.category
            return (
              <button key={r.id} className="row" onClick={() => onOpen(r as unknown as Entry)}>
                <span className="row-icon">{r.kind === 'transfer' ? '⇄' : r.kind === 'invoice_payment' ? '💳' : r.kind === 'adjust' ? '⚖️' : CAT_ICON[r.data?.category] || '📦'}</span>
                <span className="row-main"><span className="row-title">{label}</span><span className="row-sub">{new Date(r.occurred_at).toLocaleDateString('pt-BR')}</span></span>
                <span className={`row-amount ${s > 0 ? 'pos' : 'neg'}`}>{s > 0 ? '+' : '−'} {brl(Math.abs(Number(r.amount)))}</span>
              </button>
            )
          })}
        </div>
      </div>
    </Sheet>
  )
}

/* ---------- cartão ---------- */
function CardForm({ value, accounts, onClose, fin }: { value: Partial<Entry>; accounts: Entry[]; onClose: () => void; fin: Fin }) {
  const [bank, setBank] = useState(value.data?.bank || 'Nubank')
  const [title, setTitle] = useState(value.title || '')
  const [closing, setClosing] = useState(String(value.data?.closing_day ?? 3))
  const [due, setDue] = useState(String(value.data?.due_day ?? 10))
  const [limit, setLimit] = useState(value.data?.limit ? String(value.data.limit) : '')
  const [pay, setPay] = useState<Source>(value.data?.pay_account_id ? { type: 'account', id: value.data.pay_account_id } : null)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = title.trim() || `Cartão ${bank}`
    const data = { ...(value.data || {}), bank, closing_day: Math.min(31, Math.max(1, Number(closing) || 1)), due_day: Math.min(31, Math.max(1, Number(due) || 10)), limit: num(limit) || null, pay_account_id: pay?.id || null }
    if (value.id) await fin.update(value.id, { title: name, data })
    else await fin.add({ kind: 'card', title: name, data })
    onClose()
  }
  return (
    <Sheet open title={value.id ? 'Editar cartão' : 'Novo cartão'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <BankGrid value={bank} onChange={(b) => { setBank(b); if (!title || title.startsWith('Cartão ')) setTitle(`Cartão ${b}`) }} />
        <label>Nome do cartão<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Cartão ${bank}`} /></label>
        <div className="two">
          <label>Dia que fecha<input inputMode="numeric" value={closing} onChange={(e) => setClosing(e.target.value)} /></label>
          <label>Dia que vence<input inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        <label>Limite (opcional)<input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="R$ 0,00" /></label>
        <SourcePicker label="Fatura costuma ser paga pela conta" accounts={accounts} cards={[]} allowCards={false} value={pay} onChange={setPay} />
        <button className="btn primary block">Salvar</button>
        {value.id && <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar este cartão? As compras continuam registradas.')) { await fin.remove(value.id!); onClose() } }}>Apagar cartão</button>}
      </form>
    </Sheet>
  )
}

function CardView({ c, rows, accounts, fin, onEdit, onClose, onOpen }: {
  c: Entry; rows: Row[]; accounts: Entry[]; fin: Fin; onEdit: () => void; onClose: () => void; onOpen: (e: Entry) => void
}) {
  const card = c as unknown as Card
  const invs = useMemo(() => cardInvoices(rows, card), [rows, card])
  const openKey = invoiceFor(new Date().toISOString(), card)
  const firstUnpaid = invs.find((i) => i.status === 'vencida' || i.status === 'fechada')
  const [k, setK] = useState(firstUnpaid?.key || openKey)
  const inv = invs.find((i) => i.key === k) || { key: k, items: [], total: 0, paid: 0, remaining: 0, status: 'futura' as const, closes: '', due: '' }
  const [paying, setPaying] = useState(false)
  const [payAmount, setPayAmount] = useState('')
  const [payFrom, setPayFrom] = useState<Source>(c.data?.pay_account_id ? { type: 'account', id: c.data.pay_account_id } : null)
  const keys = invs.map((i) => i.key)
  const idx = keys.indexOf(k)

  return (
    <Sheet open title={c.title || 'Cartão'} onClose={onClose}>
      <div className="form">
        <div className="month-nav">
          <button className="icon-btn" disabled={idx <= 0} onClick={() => setK(keys[idx - 1])}>‹</button>
          <strong>Fatura de {monthLabel(k).toLowerCase()}</strong>
          <button className="icon-btn" disabled={idx >= keys.length - 1} onClick={() => setK(keys[idx + 1])}>›</button>
        </div>
        <div className="credit-card big" style={{ ['--bank' as any]: colorOf(c) }}>
          <div className="cc-top"><span className={`status ${STATUS[inv.status].cls}`}>{STATUS[inv.status].label}</span><span>💳</span></div>
          <div className="cc-mid"><span className="small">Total da fatura</span><span className="cc-value">{brl(inv.total)}</span></div>
          <div className="cc-bottom">
            {inv.closes && <span>Fecha {fmtDay(inv.closes)} · vence {fmtDay(inv.due)}</span>}
            {inv.paid > 0 && <span>Pago {brl(inv.paid)}</span>}
          </div>
        </div>
        {inv.remaining > 0 && !paying && inv.status !== 'futura' && (
          <button className="btn primary block" onClick={() => { setPayAmount(String(inv.remaining).replace('.', ',')); setPaying(true) }}>Pagar fatura ({brl(inv.remaining)})</button>
        )}
        {paying && (
          <form className="form card" onSubmit={async (e) => {
            e.preventDefault()
            const v = num(payAmount)
            if (!v) return
            await fin.add({ kind: 'invoice_payment', amount: v, title: `Fatura ${c.title}`, data: { card_id: c.id, invoice: k, account_id: payFrom?.id || null } })
            setPaying(false)
          }}>
            <input className="big-input" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <SourcePicker label="Pago com a conta" accounts={accounts} cards={[]} allowCards={false} value={payFrom} onChange={setPayFrom} />
            <button className="btn primary block">Confirmar pagamento</button>
          </form>
        )}
        <h4>{inv.items.length} compra{inv.items.length === 1 ? '' : 's'}</h4>
        {inv.items.length === 0 && <p className="muted small">Nenhuma compra nesta fatura.</p>}
        <div className="list">
          {inv.items.map((p) => (
            <button key={p.row.id + p.index} className="row" onClick={() => onOpen(p.row as unknown as Entry)}>
              <span className="row-icon">{CAT_ICON[p.row.data?.category] || '📦'}</span>
              <span className="row-main">
                <span className="row-title">{p.row.title}{p.total > 1 && <span className="muted"> · {p.index}/{p.total}</span>}</span>
                <span className="row-sub">{new Date(p.row.occurred_at).toLocaleDateString('pt-BR')}{p.row.data?.counterpart && ` · ${p.row.data.counterpart}`} <SourceTag source={p.row.source || 'app'} /></span>
              </span>
              <span className="row-amount neg">{brl(p.amount)}</span>
            </button>
          ))}
        </div>
        <button className="btn block" onClick={onEdit}>Editar cartão</button>
      </div>
    </Sheet>
  )
}
