import { Fragment, useMemo, useState } from 'react'
import { useEntries, type Entry } from '../../lib/entries'
import { brl, dayLabel, monthLabel } from '../../lib/format'
import { Empty, Sheet, SourceTag, Stat } from '../../shell/ui'
import {
  UNKNOWN, accountBalance, accountMoves, addMonths, budgetStatus, cardInvoices, cardMoves, cardUsed, dayOf, invoiceDates, invoiceOf,
  monthName, monthOf, monthSummary, openInvoiceKey, overview, pendings, periodLabel, shortDay, todayBRT, whenLabel,
  type Card, type Invoice, type NewRow, type Parcel, type Pending, type Row, type TxKind,
} from '../../../supabase/functions/_shared/money.ts'
import { BANKS, BankBadge, SourcePicker, colorOf, type Source } from './banks'
import { EXPENSE_CATS, moneyInput, parseMoney } from './cats'
import { Ico, IconBox, catIcon } from '../../shell/icons'
import { ChargeSheet } from './Recurring'
import { Rules } from './Rules'
import { TxForm } from './TxForm'
import { SUBS_CFG } from '../Subscriptions'
import { FIXED_CFG } from '../Fixed'

const STATUS: Record<Invoice['status'], { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'st-open' }, fechada: { label: 'Fechada', cls: 'st-closed' }, paga: { label: 'Paga', cls: 'st-paid' },
  vencida: { label: 'Vencida', cls: 'st-late' }, futura: { label: 'Futura', cls: 'st-future' },
}
const KIND_LABEL: Record<string, string> = { expense: 'Gasto', income: 'Entrada', transfer: 'Transferência entre contas', invoice_payment: 'Pagamento de fatura', adjust: 'Ajuste de saldo', refund: 'Estorno / devolução' }
const PEND_ICON: Record<Pending['type'], string> = { fatura: 'card', cobranca: 'repeat', negativo: 'down', quem: 'help', origem: 'help', orcamento: 'target' }
const CAT_ICON_OR = (c: string | undefined, plus: boolean) => (c ? catIcon(c) : plus ? 'cash' : 'package')
const fmtDay = (d: string) => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
type Fin = ReturnType<typeof useEntries>

export default function Finance() {
  const fin = useEntries('finance', 5000)
  const subs = useEntries('subscriptions')
  const fixed = useEntries('fixed')
  const rows = fin.items as unknown as Row[]
  const recItems = useMemo(() => [...subs.items, ...fixed.items].filter((e) => e.kind === 'item') as unknown as Row[], [subs.items, fixed.items])
  const allAccounts = useMemo(() => fin.items.filter((e) => e.kind === 'account').sort((a, b) => a.created_at.localeCompare(b.created_at)), [fin.items])
  const allCards = useMemo(() => fin.items.filter((e) => e.kind === 'card').sort((a, b) => a.created_at.localeCompare(b.created_at)), [fin.items])
  const accounts = allAccounts.filter((a) => !a.data?.archived)
  const cards = allCards.filter((c) => !c.data?.archived)
  const byId = useMemo(() => new Map([...allAccounts, ...allCards].map((e) => [e.id, e])), [allAccounts, allCards])
  const today = todayBRT()

  const [tab, setTab] = useState<'resumo' | 'contas' | 'cartoes' | 'regras'>('resumo')
  const [month, setMonth] = useState(monthOf(new Date().toISOString()))
  const sum = useMemo(() => monthSummary(rows, month), [rows, month])
  const ov = useMemo(() => overview(rows, recItems, today), [rows, recItems, today])
  const pend = useMemo(() => pendings(rows, recItems, today), [rows, recItems, today])
  const budgets = useMemo(() => budgetStatus(rows, month, sum), [rows, month, sum])
  const balances = useMemo(() => new Map(allAccounts.map((a) => [a.id, accountBalance(rows, a as unknown as Row)])), [rows, allAccounts])

  // folhas
  const [tx, setTx] = useState<null | { kind?: TxKind; edit?: Entry; card?: string; invoice?: string }>(null)
  const [acctForm, setAcctForm] = useState<null | Partial<Entry>>(null)
  const [cardForm, setCardForm] = useState<null | Partial<Entry>>(null)
  const [acctView, setAcctView] = useState<Entry | null>(null)
  const [cardView, setCardView] = useState<Entry | null>(null)
  const [detail, setDetail] = useState<Entry | null>(null)
  const [budgetForm, setBudgetForm] = useState(false)
  const [charge, setCharge] = useState<Entry | null>(null)
  const [showAllPend, setShowAllPend] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const saveTx = async (row: NewRow, id?: string) => { if (id) await fin.update(id, row as Partial<Entry>); else await fin.add(row as Partial<Entry>) }
  const recEntry = (id: string) => [...subs.items, ...fixed.items].find((e) => e.id === id)
  const openPending = (p: Pending) => {
    if (p.type === 'quem' || p.type === 'origem') { const e = fin.items.find((x) => x.id === p.id); if (e) setTx({ edit: e }) }
    else if (p.type === 'fatura') setCardView(byId.get(p.id) || null)
    else if (p.type === 'negativo') setAcctView(byId.get(p.id) || null)
    else if (p.type === 'orcamento') setBudgetForm(true)
    else if (p.type === 'cobranca') setCharge(recEntry(p.id) || null)
  }
  const skipCharge = async (p: Pending) => {
    const it = recEntry(p.id)
    if (!it) return
    const h = it.app === 'fixed' ? fixed : subs
    await h.update(it.id, { data: { ...it.data, skipped: [...new Set([...(it.data?.skipped || []), today.slice(0, 7)])] } })
  }

  const groups = useMemo(() => {
    const g: Record<string, Parcel[]> = {}
    for (const p of sum.items) (g[dayOf(p.row.occurred_at)] ||= []).push(p)
    return Object.entries(g)
  }, [sum.items])
  const cats = Object.entries(sum.byCat).sort((a, b) => b[1] - a[1])
  const srcs = Object.entries(sum.bySource).sort((a, b) => b[1] - a[1])
  const maxCat = cats[0]?.[1] || 1
  const isCurrent = month === today.slice(0, 7)
  const pendShown = showAllPend ? pend : pend.slice(0, 4)

  return (
    <div className="app-page">

      {tab === 'resumo' && (
        <>
          <div className="hero-card finance">
            <div className="month-nav compact">
              <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><Ico name="back" size={18} stroke={2} /></button>
              <strong>{monthLabel(month)}</strong>
              <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><Ico name="chevron" size={18} stroke={2} /></button>
            </div>
            <span className="muted small">Saldo nas contas</span>
            <div className={`hero-value ${ov.inAccounts < 0 ? 'neg' : ''}`}>{brl(ov.inAccounts)}</div>
            {cards.length > 0 && (
              <span className="small free-line">Livre de verdade: <b className={ov.free < 0 ? 'neg' : 'pos'}>{brl(ov.free)}</b> <span className="muted">(já tirando {brl(ov.owed)} dos cartões)</span></span>
            )}
            <div className="stats-row three">
              <Stat label="Entrou" value={brl(sum.income)} tone="pos" />
              <Stat label="Saiu" value={brl(sum.expense)} tone="neg" />
              <Stat label="Sobrou" value={brl(sum.balance)} tone={sum.balance < 0 ? 'neg' : undefined} />
            </div>
            {(sum.transfers > 0 || sum.invoicePaid > 0) && (
              <button className="rule-hint" onClick={() => setTab('regras')}>
                <Ico name="info" size={14} /> {[sum.transfers > 0 && `${brl(sum.transfers)} em transferências`, sum.invoicePaid > 0 && `${brl(sum.invoicePaid)} em faturas pagas`].filter(Boolean).join(' e ')} não contam aqui
              </button>
            )}
          </div>

          <div className="actions">
            {([['expense', 'Gasto', 'minus'], ['income', 'Entrada', 'plus'], ['transfer', 'Transferir', 'transfer'], ['refund', 'Estorno', 'undo']] as const).map(([k, l, i], n) => (
              <button key={k} className={`act ${n === 0 ? 'primary' : ''}`} onClick={() => setTx({ kind: k })}><span><Ico name={i} size={21} stroke={2} /></span>{l}</button>
            ))}
          </div>

          {pend.length > 0 && (
            <section className="card pend">
              <h4 className="sec-h">Pendências <span className="count">{pend.length}</span></h4>
              {pendShown.map((p) => (
                <div className="pend-row" key={p.type + p.id}>
                  <button className="row plain" onClick={() => openPending(p)}>
                    <IconBox name={PEND_ICON[p.type]} tone={p.type === 'negativo' || p.type === 'orcamento' ? 'neg' : undefined} />
                    <span className="row-main"><span className="row-title">{p.title}</span><span className="row-sub">{p.detail}</span></span>
                    <span className="chev"><Ico name="chevron" size={18} /></span>
                  </button>
                  {p.type === 'cobranca' && (
                    <div className="pend-actions">
                      <button className="btn pos-soft small" onClick={() => openPending(p)}><Ico name="check" size={15} stroke={2.2} /> Foi cobrado</button>
                      <button className="btn small" onClick={() => skipCharge(p)}>Não foi cobrado</button>
                    </div>
                  )}
                </div>
              ))}
              {pend.length > 4 && <button className="link small" onClick={() => setShowAllPend(!showAllPend)}>{showAllPend ? 'Mostrar menos' : `Ver todas (${pend.length})`}</button>}
            </section>
          )}

          {isCurrent && accounts.length > 0 && (ov.forecast.invoices > 0 || ov.forecast.recurring > 0) && (
            <section className="card forecast">
              <h4>Previsão para o fim do mês</h4>
              <div className="kv">
                <span>Nas contas hoje</span><b>{brl(ov.inAccounts)}</b>
                {ov.forecast.invoices > 0 && <><span>Faturas que vencem no mês</span><b className="neg">− {brl(ov.forecast.invoices)}</b></>}
                {ov.forecast.recurring > 0 && <><span>Fixos e assinaturas (na conta)</span><b className="neg">− {brl(ov.forecast.recurring)}</b></>}
                <span><b>Deve sobrar</b></span><b className={ov.forecast.end < 0 ? 'neg' : 'pos'}>{brl(ov.forecast.end)}</b>
              </div>
            </section>
          )}

          {cards.length > 0 && (
            <section className="card">
              <h4>Faturas abertas</h4>
              {cards.map((c) => {
                const card = c as unknown as Card
                const invs = cardInvoices(rows, card, today)
                const open = invs.find((i) => i.key === openInvoiceKey(card, today))!
                return (
                  <button key={c.id} className="row plain" onClick={() => setCardView(c)}>
                    <BankBadge e={c} icon="card" />
                    <span className="row-main">
                      <span className="row-title">{c.title}</span>
                      <span className="row-sub">fecha {fmtDay(open.closes)} · vence {fmtDay(open.due)}</span>
                    </span>
                    <span className="row-amount">{brl(open.total)}</span>
                  </button>
                )
              })}
            </section>
          )}

          <section className="card">
            <div className="card-head"><h4>Limites por categoria</h4><button className="link small" onClick={() => setBudgetForm(true)}>{budgets.length ? 'Editar' : 'Definir'}</button></div>
            {budgets.length === 0 && <p className="muted small">Defina quanto quer gastar por mês em cada categoria. O app avisa aos 80% e quando passar.</p>}
            {budgets.map((b) => (
              <div className={`bar-row budget ${b.level}`} key={b.id}>
                <span className="bar-label"><Ico name={catIcon(b.category)} size={16} /> {b.category}</span>
                <div className="bar"><div style={{ width: `${Math.min(100, b.pct)}%` }} /></div>
                <span className="bar-val">{brl(b.spent)}<small> / {brl(b.limit)}</small></span>
              </div>
            ))}
          </section>

          {cats.length > 0 && (
            <section className="card">
              <h4>Gastos por categoria</h4>
              {cats.map(([c, v]) => (
                <div className="bar-row" key={c}>
                  <span className="bar-label"><Ico name={catIcon(c)} size={16} /> {c}</span>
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
                    <span className="bar-label">{s ? <><BankBadge e={s} size={18} icon={s.kind === 'card' ? 'card' : undefined} /> {s.title}</> : 'Não informado'}</span>
                    <div className="bar"><div style={{ width: `${(v / (srcs[0][1] || 1)) * 100}%`, background: s ? colorOf(s) : undefined }} /></div>
                    <span className="bar-val">{brl(v)}</span>
                  </div>
                )
              })}
            </section>
          )}

          <section>
            {!fin.loading && groups.length === 0 && <Empty icon="wallet" text="Nenhum lançamento neste mês. Use os botões acima ou peça ao Claude: “gastei 32 no almoço no cartão Nubank”." />}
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
            <div className={`hero-value ${ov.inAccounts < 0 ? 'neg' : ''}`}>{brl(ov.inAccounts)}</div>
          </div>
          {accounts.length === 0 && <Empty icon="bank" text="Cadastre onde seu dinheiro fica: Nubank, Inter, Santander, Mercado Pago, carteira…" />}
          <div className="acct-list">
            {accounts.map((a) => <AcctButton key={a.id} a={a} b={balances.get(a.id) || 0} onClick={() => setAcctView(a)} />)}
          </div>
          <div className="quick-row">
            <button className="btn primary" onClick={() => setAcctForm({ title: '', data: { bank: 'Nubank' } })}><Ico name="plus" size={18} stroke={2.2} /> Nova conta</button>
            <button className="btn soft" disabled={accounts.length < 2} onClick={() => setTx({ kind: 'transfer' })}><Ico name="transfer" size={18} /> Transferir</button>
          </div>
          {allAccounts.length > accounts.length && (
            <>
              <button className="link small center" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Esconder' : 'Ver'} contas arquivadas ({allAccounts.length - accounts.length})</button>
              {showArchived && <div className="acct-list archived">{allAccounts.filter((a) => a.data?.archived).map((a) => <AcctButton key={a.id} a={a} b={balances.get(a.id) || 0} onClick={() => setAcctView(a)} />)}</div>}
            </>
          )}
        </>
      )}

      {tab === 'cartoes' && (
        <>
          {cards.length === 0 && <Empty icon="card" text="Cadastre seus cartões (Nubank, Inter, Santander…) com o dia de fechamento e vencimento para ver as faturas por mês." />}
          {cards.map((c) => <CardFace key={c.id} c={c} rows={rows} onClick={() => setCardView(c)} />)}
          <button className="btn primary block" onClick={() => setCardForm({ title: '', data: { bank: 'Nubank' } })}><Ico name="plus" size={18} stroke={2.2} /> Novo cartão</button>
          {allCards.length > cards.length && (
            <>
              <button className="link small center" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Esconder' : 'Ver'} cartões arquivados ({allCards.length - cards.length})</button>
              {showArchived && allCards.filter((c) => c.data?.archived).map((c) => <CardFace key={c.id} c={c} rows={rows} onClick={() => setCardView(c)} />)}
            </>
          )}
        </>
      )}

      {tab === 'regras' && <Rules />}

      <nav className="fin-tabs">
        {([['resumo', 'Resumo', 'pie'], ['contas', 'Contas', 'bank'], ['cartoes', 'Cartões', 'card'], ['regras', 'Regras', 'book']] as const).map(([t, l, i]) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); document.querySelector('.app-body, .main')?.scrollTo(0, 0) }}>
            <span className="fin-tab-ic"><Ico name={i} size={22} />{t === 'resumo' && pend.length > 0 && <i className="badge">{pend.length}</i>}</span>{l}
          </button>
        ))}
      </nav>

      {/* ---------- folhas ---------- */}
      {acctForm && <AccountForm value={acctForm} rows={rows} onClose={() => setAcctForm(null)} fin={fin} />}
      {cardForm && <CardForm value={cardForm} rows={rows} accounts={accounts} onClose={() => setCardForm(null)} fin={fin} />}
      {acctView && (
        <AccountView a={acctView} rows={rows} balance={balances.get(acctView.id) || 0} byId={byId} fin={fin}
          onEdit={() => { setAcctForm(acctView); setAcctView(null) }} onClose={() => setAcctView(null)} onOpen={(e) => setDetail(e)} />
      )}
      {cardView && (
        <CardView c={cardView} rows={rows} accounts={accounts} fin={fin}
          onEdit={() => { setCardForm(cardView); setCardView(null) }} onClose={() => setCardView(null)} onOpen={(e) => setDetail(e)}
          onAdd={(k) => setTx({ kind: 'expense', card: cardView.id, invoice: k })} />
      )}
      {/* por último: abre por cima da fatura */}
      {tx && (
        <TxForm rows={rows} init={tx.kind} edit={tx.edit} presetCard={tx.card} presetInvoice={tx.invoice} onClose={() => setTx(null)} onSave={saveTx}
          accounts={withCurrent(accounts, allAccounts, tx.edit)} cards={withCurrent(cards, allCards, tx.edit)} />
      )}
      {budgetForm && <BudgetSheet rows={rows} fin={fin} onClose={() => setBudgetForm(false)} />}
      {charge && (
        <ChargeSheet cfg={charge.app === 'fixed' ? FIXED_CFG : SUBS_CFG} item={charge} rows={rows} accounts={accounts} cards={cards}
          onClose={() => setCharge(null)} add={(r) => fin.add(r as Partial<Entry>)} />
      )}
      <Sheet open={!!detail} title="Lançamento" onClose={() => setDetail(null)}>
        {detail && (
          <Detail e={detail} byId={byId} fin={fin}
            onEdit={() => { setTx({ edit: detail }); setDetail(null) }}
            onDelete={async () => { await fin.remove(detail.id); setDetail(null) }} />
        )}
      </Sheet>
    </div>
  )
}

/** listas de escolha sem arquivados, mas mantendo o que o lançamento editado já usa */
function withCurrent(active: Entry[], all: Entry[], e?: Entry) {
  const ids = [e?.data?.account_id, e?.data?.card_id, e?.data?.from_account_id, e?.data?.to_account_id].filter(Boolean)
  return [...active, ...all.filter((x) => x.data?.archived && ids.includes(x.id))]
}

function AcctButton({ a, b, onClick }: { a: Entry; b: number; onClick: () => void }) {
  return (
    <button className="acct" onClick={onClick} style={{ ['--bank' as any]: colorOf(a) }}>
      <BankBadge e={a} size={42} />
      <span className="row-main"><span className="row-title">{a.title}</span><span className="row-sub">{a.data?.archived ? 'Arquivada' : b < 0 ? 'no negativo' : a.data?.bank !== a.title ? a.data?.bank : 'Conta'}</span></span>
      <span className={`acct-bal ${b < 0 ? 'neg' : b === 0 ? 'muted' : ''}`}>{brl(b)}</span>
    </button>
  )
}

function CardFace({ c, rows, onClick }: { c: Entry; rows: Row[]; onClick: () => void }) {
  const card = c as unknown as Card
  const open = cardInvoices(rows, card).find((i) => i.key === openInvoiceKey(card))!
  const used = cardUsed(rows, card)
  const limit = Number(c.data?.limit) || 0
  return (
    <button className={`credit-card ${c.data?.archived ? 'archived' : ''}`} style={{ ['--bank' as any]: colorOf(c) }} onClick={onClick}>
      <div className="cc-top"><b>{c.title}</b><span>{c.data?.archived ? 'Arquivado' : <Ico name="card" size={20} />}</span></div>
      <div className="cc-mid">
        <span className="small">Fatura de {monthLabel(open.key).split(' ')[0].toLowerCase()}</span>
        <span className="cc-value">{brl(open.total)}</span>
      </div>
      <div className="cc-bottom">
        <span>Fecha {fmtDay(open.closes)} · vence {fmtDay(open.due)}</span>
        {limit > 0 && <span>{brl(limit - used)} livre</span>}
      </div>
      {limit > 0 && <div className="cc-limit"><div style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>}
    </button>
  )
}

/* ---------- linha de lançamento ---------- */
function TxRow({ p, byId, onClick }: { p: Parcel; byId: Map<string, Entry>; onClick: () => void }) {
  const e = p.row as unknown as Entry
  const d = e.data || {}
  if (e.kind === 'transfer') {
    return (
      <button className="row" onClick={onClick}>
        <IconBox name="transfer" />
        <span className="row-main">
          <span className="row-title">{byId.get(d.from_account_id)?.title || '?'} → {byId.get(d.to_account_id)?.title || '?'}</span>
          <span className="row-sub">Transferência · não conta no mês <SourceTag source={e.source} /></span>
        </span>
        <span className="row-amount muted">{brl(p.amount)}</span>
      </button>
    )
  }
  const src = byId.get(d.card_id || d.account_id)
  const plus = e.kind === 'income' || e.kind === 'refund'
  const pending = !d.counterpart || d.counterpart === UNKNOWN || (!d.card_id && !d.account_id)
  return (
    <button className="row" onClick={onClick}>
      <IconBox name={e.kind === 'refund' ? 'undo' : CAT_ICON_OR(d.category, plus)} />
      <span className="row-main">
        <span className="row-title">{e.title || d.category}{p.total > 1 && <span className="muted"> · {p.index}/{p.total}</span>}</span>
        <span className="row-sub">
          {src ? <span className="src-tag" style={{ ['--bank' as any]: colorOf(src) }}>{src.title}</span> : null}
          {d.counterpart && d.counterpart !== UNKNOWN && <>{e.kind === 'income' ? 'de ' : e.kind === 'refund' ? 'estorno · ' : ''}{d.counterpart}</>}
          {pending && <span className="status st-late">falta info</span>}
          <SourceTag source={e.source} />
        </span>
      </span>
      <span className={`row-amount ${plus ? 'pos' : 'neg'}`}>{plus ? '+' : '−'} {brl(p.amount)}</span>
    </button>
  )
}

function Detail({ e, byId, fin, onEdit, onDelete }: { e: Entry; byId: Map<string, Entry>; fin: Fin; onEdit: () => void; onDelete: () => void }) {
  const d = e.data || {}
  const src = byId.get(d.card_id || d.account_id)
  const card = d.card_id ? (byId.get(d.card_id) as unknown as Card | undefined) : undefined
  const inv = card ? invoiceOf(e as unknown as Row, card) : null
  const plus = e.kind === 'income' || e.kind === 'refund' || (e.kind === 'adjust' && Number(e.amount) > 0)
  const editable = ['expense', 'income', 'transfer', 'refund'].includes(e.kind)
  const move = async (delta: number) => { if (inv) await fin.update(e.id, { data: { ...d, invoice: addMonths(inv, delta), invoice_moved: true } }) }
  return (
    <div className="form">
      <div className={`hero-value ${e.kind === 'transfer' ? '' : plus ? 'pos' : 'neg'}`}>{brl(Math.abs(Number(e.amount)))}</div>
      <div className="kv">
        <span>Tipo</span><b>{KIND_LABEL[e.kind] || e.kind}</b>
        {e.title && <><span>{e.kind === 'income' ? 'O que é' : 'O que foi'}</span><b>{e.title}</b></>}
        {d.category && <><span>Categoria</span><b>{d.category}</b></>}
        {src && <><span>{e.kind === 'income' ? 'Entrou em' : e.kind === 'refund' ? 'Voltou para' : e.kind === 'invoice_payment' ? 'Cartão' : 'Saiu de'}</span><b>{src.title}</b></>}
        {e.kind === 'invoice_payment' && d.account_id && <><span>Pago com</span><b>{byId.get(d.account_id)?.title}</b></>}
        {d.method && !/cr[eé]dito/i.test(d.method) && <><span>Forma</span><b>{d.method}</b></>}
        {Number(d.installments) > 1 && <><span>Parcelas</span><b>{d.installments}x de {brl(Number(e.amount) / d.installments)}</b></>}
        {inv && <><span>{e.kind === 'invoice_payment' ? 'Fatura' : 'Fatura (1ª parcela)'}</span><b>{monthName(inv)}{d.invoice_moved ? ' (movida)' : ''}</b></>}
        {e.kind === 'invoice_payment' && d.invoice && <><span>Fatura</span><b>{monthName(d.invoice)}</b></>}
        {e.kind !== 'transfer' && e.kind !== 'invoice_payment' && e.kind !== 'adjust' && (
          <><span>{e.kind === 'income' ? 'Quem mandou' : e.kind === 'refund' ? 'Quem devolveu' : 'Onde / para quem'}</span><b className={!d.counterpart || d.counterpart === UNKNOWN ? 'neg' : ''}>{d.counterpart || UNKNOWN}</b></>
        )}
        {e.kind === 'transfer' && <><span>De → Para</span><b>{byId.get(d.from_account_id)?.title || '?'} → {byId.get(d.to_account_id)?.title || '?'}</b></>}
        <span>Quando</span><b>{new Date(e.occurred_at).toLocaleDateString('pt-BR')}{d.time ? ` às ${d.time}` : d.period ? ` · ${periodLabel(d.period).toLowerCase()}` : ''}</b>
        {d.recurring_id && <><span>Origem</span><b>{d.recurring_app === 'fixed' ? 'Gasto fixo' : 'Assinatura'}</b></>}
        {e.source === 'claude' && <><span>Registrado por</span><b>Claude</b></>}
      </div>
      {e.kind === 'transfer' && <p className="rule-note">Transferência entre suas contas: não conta como entrada nem como gasto.</p>}
      {e.kind === 'invoice_payment' && <p className="rule-note">Pagamento de fatura não é gasto: os gastos foram as compras.</p>}
      {editable && <button className="btn primary block" onClick={onEdit}>{!d.counterpart || d.counterpart === UNKNOWN || (!d.card_id && !d.account_id && e.kind !== 'transfer') ? 'Completar informações' : 'Editar'}</button>}
      {inv && e.kind === 'expense' && card && (
        <div className="quick-row">
          <button className="btn small" onClick={() => move(-1)}><Ico name="back" size={16} /> Fatura anterior</button>
          <button className="btn small" onClick={() => move(1)}>Próxima fatura <Ico name="chevron" size={16} /></button>
        </div>
      )}
      <button className="btn danger block" onClick={() => confirm(e.kind === 'invoice_payment' ? 'Apagar este pagamento? A fatura volta a ficar em aberto.' : 'Apagar este lançamento?') && onDelete()}>Apagar lançamento</button>
    </div>
  )
}

/* ---------- conta ---------- */
function AccountForm({ value, rows, onClose, fin }: { value: Partial<Entry>; rows: Row[]; onClose: () => void; fin: Fin }) {
  const [bank, setBank] = useState(value.data?.bank || 'Nubank')
  const [title, setTitle] = useState(value.title || value.data?.bank || 'Nubank')
  const [initial, setInitial] = useState('')
  const [tried, setTried] = useState(false)
  const moves = value.id ? accountMoves(rows, value.id) : []
  const balance = value.id ? accountBalance(rows, value as Row) : 0
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!value.id && initial.trim() === '') return
    const name = title.trim() || bank
    if (value.id) await fin.update(value.id, { title: name, data: { ...value.data, bank } })
    else await fin.add({ kind: 'account', title: name, data: { bank, initial: parseMoney(initial) || 0 } })
    onClose()
  }
  const archive = async (v: boolean) => { await fin.update(value.id!, { data: { ...value.data, archived: v } }); onClose() }
  return (
    <Sheet open title={value.id ? 'Editar conta' : 'Nova conta'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <BankGrid value={bank} onChange={(b) => { setBank(b); if (!title || BANKS.some((x) => x.name === title)) setTitle(b) }} />
        <label>Nome da conta<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Nubank, Inter PJ, Carteira" /></label>
        {!value.id && (
          <label className={tried && initial.trim() === '' ? 'need' : ''}>Saldo de hoje (como está no app do banco)
            <input inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="R$ 0,00 (pode ser negativo)" />
          </label>
        )}
        {tried && !value.id && initial.trim() === '' && <div className="error">Falta: saldo de hoje (coloque 0 se estiver zerada)</div>}
        <button className="btn primary block">Salvar</button>
        {value.id && (moves.length === 0 ? (
          <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar esta conta? Ela não tem nenhuma movimentação.')) { await fin.remove(value.id!); onClose() } }}>Apagar conta</button>
        ) : value.data?.archived ? (
          <button type="button" className="btn block" onClick={() => archive(false)}>Desarquivar conta</button>
        ) : balance !== 0 ? (
          <p className="muted small center">Para arquivar, deixe o saldo em R$ 0,00 (transfira o dinheiro ou ajuste o saldo). Contas com movimentações não são apagadas, para não perder o histórico.</p>
        ) : (
          <button type="button" className="btn block" onClick={() => archive(true)}>Arquivar conta (o histórico continua)</button>
        ))}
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
  const moves = accountMoves(rows, a.id).slice(0, 100)
  const sign = (r: Row) => (r.kind === 'income' || r.kind === 'refund' || (r.kind === 'transfer' && r.data.to_account_id === a.id) || (r.kind === 'adjust' && Number(r.amount) > 0) ? 1 : -1)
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
          <form className="form card" onSubmit={async (e) => {
            e.preventDefault()
            const real = parseMoney(adj)
            if (!isNaN(real) && Math.abs(real - balance) >= 0.005) await fin.add({ kind: 'adjust', amount: Math.round((real - balance) * 100) / 100, title: 'Ajuste de saldo', data: { account_id: a.id } })
            setAdj(null)
          }}>
            <p className="muted small">Coloque o saldo que aparece agora no app do banco. A diferença vira um ajuste, que não conta como entrada nem gasto.</p>
            <input className="big-input" inputMode="decimal" placeholder="Saldo real" value={adj} onChange={(e) => setAdj(e.target.value)} autoFocus />
            <button className="btn primary block">Corrigir saldo</button>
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
                <IconBox name={r.kind === 'transfer' ? 'transfer' : r.kind === 'invoice_payment' ? 'bill' : r.kind === 'adjust' ? 'scale' : r.kind === 'refund' ? 'undo' : catIcon(r.data?.category)} />
                <span className="row-main"><span className="row-title">{label}</span><span className="row-sub">{whenLabel(r)}{r.data?.counterpart && r.data.counterpart !== UNKNOWN ? ` · ${r.data.counterpart}` : ''}</span></span>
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
function CardForm({ value, rows, accounts, onClose, fin }: { value: Partial<Entry>; rows: Row[]; accounts: Entry[]; onClose: () => void; fin: Fin }) {
  const [bank, setBank] = useState(value.data?.bank || 'Nubank')
  const [title, setTitle] = useState(value.title || `Cartão ${value.data?.bank || 'Nubank'}`)
  const [closing, setClosing] = useState(value.data?.closing_day ? String(value.data.closing_day) : '')
  const [due, setDue] = useState(value.data?.due_day ? String(value.data.due_day) : '')
  const [limit, setLimit] = useState(value.data?.limit ? moneyInput(value.data.limit) : '')
  const [pay, setPay] = useState<Source>(value.data?.pay_account_id ? { type: 'account', id: value.data.pay_account_id } : null)
  const [tried, setTried] = useState(false)
  const c = Number(closing), d = Number(due)
  const miss = [!(c >= 1 && c <= 31) && 'dia que fecha', !(d >= 1 && d <= 31) && 'dia que vence', !pay && 'conta que paga a fatura'].filter(Boolean) as string[]
  const moves = value.id ? cardMoves(rows, value.id) : []
  const owed = value.id ? cardUsed(rows, value as unknown as Card) : 0
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (miss.length) return
    const data = { ...(value.data || {}), bank, closing_day: c, due_day: d, limit: parseMoney(limit) || null, pay_account_id: pay!.id }
    if (value.id) await fin.update(value.id, { title: title.trim() || `Cartão ${bank}`, data })
    else await fin.add({ kind: 'card', title: title.trim() || `Cartão ${bank}`, data })
    onClose()
  }
  const archive = async (v: boolean) => { await fin.update(value.id!, { data: { ...value.data, archived: v } }); onClose() }
  return (
    <Sheet open title={value.id ? 'Editar cartão' : 'Novo cartão'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <BankGrid value={bank} onChange={(b) => { setBank(b); if (!title || title.startsWith('Cartão ')) setTitle(`Cartão ${b}`) }} />
        <label>Nome do cartão<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Cartão ${bank}`} /></label>
        <div className="two">
          <label className={tried && !(c >= 1 && c <= 31) ? 'need' : ''}>Dia que fecha<input inputMode="numeric" placeholder="ex.: 3" value={closing} onChange={(e) => setClosing(e.target.value)} /></label>
          <label className={tried && !(d >= 1 && d <= 31) ? 'need' : ''}>Dia que vence<input inputMode="numeric" placeholder="ex.: 10" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        {value.id && <p className="muted small">Mudar o fechamento só vale para compras novas. As já lançadas continuam na fatura em que entraram.</p>}
        <label>Limite<input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="R$ 0,00 (opcional)" /></label>
        <div className={tried && !pay ? 'need' : ''}>
          <SourcePicker label="Fatura é paga pela conta" accounts={accounts} cards={[]} allowCards={false} value={pay} onChange={setPay} />
        </div>
        {tried && miss.length > 0 && <div className="error">Falta: {miss.join(' · ')}</div>}
        <button className="btn primary block">Salvar</button>
        {value.id && (moves.length === 0 ? (
          <button type="button" className="btn danger block" onClick={async () => { if (confirm('Apagar este cartão? Ele não tem nenhuma compra.')) { await fin.remove(value.id!); onClose() } }}>Apagar cartão</button>
        ) : value.data?.archived ? (
          <button type="button" className="btn block" onClick={() => archive(false)}>Desarquivar cartão</button>
        ) : owed > 0 ? (
          <p className="muted small center">Para arquivar, não pode haver nada a pagar (ainda falta {brl(owed)}, contando parcelas futuras).</p>
        ) : (
          <button type="button" className="btn block" onClick={() => archive(true)}>Arquivar cartão (o histórico continua)</button>
        ))}
      </form>
    </Sheet>
  )
}

function CardView({ c, rows, accounts, fin, onEdit, onClose, onOpen, onAdd }: {
  c: Entry; rows: Row[]; accounts: Entry[]; fin: Fin; onEdit: () => void; onClose: () => void; onOpen: (e: Entry) => void; onAdd: (invoice: string) => void
}) {
  const card = c as unknown as Card
  const invs = useMemo(() => cardInvoices(rows, card), [rows, card])
  const openKey = openInvoiceKey(card)
  const firstUnpaid = invs.find((i) => i.status === 'vencida' || i.status === 'fechada')
  const [k, setK] = useState(firstUnpaid?.key || openKey)
  const inv = invs.find((i) => i.key === k) || { key: k, items: [], total: 0, paid: 0, credit: 0, remaining: 0, status: 'futura' as const, ...invoiceDates(k, card) }
  const [paying, setPaying] = useState(false)
  const [payAmount, setPayAmount] = useState('')
  const [payFrom, setPayFrom] = useState<Source>(c.data?.pay_account_id ? { type: 'account', id: c.data.pay_account_id } : null)
  const [tried, setTried] = useState(false)
  const payments = rows.filter((r) => r.kind === 'invoice_payment' && r.data?.card_id === c.id && r.data?.invoice === k)
  // dá para ir até 24 faturas para frente, mesmo vazias, para lançar compras e faturas futuras
  const keys = [...new Set([...invs.map((i) => i.key), ...Array.from({ length: 25 }, (_, i) => addMonths(openKey, i))])].sort()
  const idx = keys.indexOf(k)

  return (
    <Sheet open title={c.title || 'Cartão'} onClose={onClose}>
      <div className="form">
        <div className="month-nav">
          <button className="icon-btn" disabled={idx <= 0} onClick={() => setK(keys[idx - 1])} aria-label="Fatura anterior"><Ico name="back" size={20} stroke={2} /></button>
          <strong>Fatura de {monthLabel(k).toLowerCase()}</strong>
          <button className="icon-btn" disabled={idx >= keys.length - 1} onClick={() => setK(keys[idx + 1])} aria-label="Próxima fatura"><Ico name="chevron" size={20} stroke={2} /></button>
        </div>
        <div className="credit-card big" style={{ ['--bank' as any]: colorOf(c) }}>
          <div className="cc-top"><span className={`status ${STATUS[inv.status].cls}`}>{STATUS[inv.status].label}</span><Ico name="card" size={20} /></div>
          <div className="cc-mid"><span className="small">Total da fatura</span><span className="cc-value">{brl(inv.total)}</span></div>
          <div className="cc-bottom">
            <span>Fecha {fmtDay(inv.closes)} · vence {fmtDay(inv.due)}</span>
            {(inv.paid > 0 || inv.credit > 0) && <span>{inv.remaining > 0 ? `Falta ${brl(inv.remaining)}` : 'Quitada'}</span>}
          </div>
        </div>
        {(inv.paid > 0 || inv.credit > 0) && (
          <div className="kv">
            {inv.credit > 0 && <><span>Crédito da fatura anterior</span><b className="pos">− {brl(inv.credit)}</b></>}
            {payments.map((p) => <Fragment key={p.id}><span>Pago em {shortDay(dayOf(p.occurred_at))} ({accounts.find((a) => a.id === p.data?.account_id)?.title || 'conta'})</span><b className="pos">− {brl(Number(p.amount))}</b></Fragment>)}
          </div>
        )}
        {inv.remaining > 0 && !paying && (
          <button className="btn primary block" onClick={() => { setPayAmount(moneyInput(inv.remaining)); setPaying(true) }}>
            {inv.status === 'futura' ? 'Adiantar pagamento' : `Pagar fatura (${brl(inv.remaining)})`}
          </button>
        )}
        {paying && (
          <form className="form card" onSubmit={async (e) => {
            e.preventDefault()
            setTried(true)
            const v = parseMoney(payAmount)
            if (!(v > 0) || !payFrom) return
            await fin.add({ kind: 'invoice_payment', amount: v, title: `Fatura ${c.title}`, data: { card_id: c.id, invoice: k, account_id: payFrom.id } })
            setPaying(false)
          }}>
            <span className="field-label">Valor pago</span>
            <input className="big-input" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <div className={tried && !payFrom ? 'need' : ''}><SourcePicker label="Saiu da conta" accounts={accounts} cards={[]} allowCards={false} value={payFrom} onChange={setPayFrom} /></div>
            <p className="muted small">Pagou menos? O resto continua devendo. Pagou a mais? A sobra vira crédito na próxima fatura. Pagamento de fatura não conta como gasto.</p>
            {tried && !payFrom && <div className="error">Falta: conta de onde saiu o pagamento</div>}
            <button className="btn primary block">Confirmar pagamento</button>
          </form>
        )}
        <button className="btn soft block" onClick={() => onAdd(k)}><Ico name="plus" size={18} stroke={2.2} /> Lançar nesta fatura</button>
        <h4>{inv.items.length} lançamento{inv.items.length === 1 ? '' : 's'}</h4>
        {inv.items.length === 0 && <p className="muted small">Nenhuma compra nesta fatura.</p>}
        <div className="list">
          {inv.items.map((p) => (
            <button key={p.row.id + p.index} className="row" onClick={() => onOpen(p.row as unknown as Entry)}>
              <IconBox name={p.amount < 0 ? 'undo' : catIcon(p.row.data?.category)} />
              <span className="row-main">
                <span className="row-title">{p.row.title}{p.total > 1 && <span className="muted"> · {p.index}/{p.total}</span>}</span>
                <span className="row-sub">{whenLabel(p.row)}{p.row.data?.counterpart && p.row.data.counterpart !== UNKNOWN && ` · ${p.row.data.counterpart}`} <SourceTag source={p.row.source || 'app'} /></span>
              </span>
              <span className={`row-amount ${p.amount < 0 ? 'pos' : 'neg'}`}>{p.amount < 0 ? '+ ' : ''}{brl(Math.abs(p.amount))}</span>
            </button>
          ))}
        </div>
        <button className="btn block" onClick={onEdit}>Editar cartão</button>
      </div>
    </Sheet>
  )
}

/* ---------- limites por categoria ---------- */
function BudgetSheet({ rows, fin, onClose }: { rows: Row[]; fin: Fin; onClose: () => void }) {
  const existing = rows.filter((r) => r.kind === 'budget')
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(existing.map((b) => [b.data.category, moneyInput(b.data.limit)])))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    for (const cat of EXPENSE_CATS) {
      const v = parseMoney(vals[cat] || '')
      const cur = existing.find((b) => b.data.category === cat)
      if (v > 0 && cur) { if (Number(cur.data.limit) !== v) await fin.update(cur.id, { data: { category: cat, limit: v } }) }
      else if (v > 0) await fin.add({ kind: 'budget', title: `Limite ${cat}`, data: { category: cat, limit: v } })
      else if (cur) await fin.remove(cur.id)
    }
    onClose()
  }
  return (
    <Sheet open title="Limites por categoria" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="muted small">Quanto você quer gastar, no máximo, por mês. Deixe vazio para não ter limite. Aviso aos 80% e quando passar de 100%.</p>
        {EXPENSE_CATS.map((c) => (
          <label key={c} className="inline-field budget-input">
            <span><Ico name={catIcon(c)} size={16} /> {c}</span>
            <input inputMode="decimal" placeholder="sem limite" value={vals[c] || ''} onChange={(e) => setVals({ ...vals, [c]: e.target.value })} />
          </label>
        ))}
        <button className="btn primary block">Salvar limites</button>
      </form>
    </Sheet>
  )
}
