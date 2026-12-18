// Regras de Finanças do Órbita — a fonte única da verdade.
// Usado pelo app (src/) e pelo servidor MCP (Deno). Sem dependências: só funções puras sobre as
// linhas da tabela `entries`. As regras em português estão em docs/REGRAS-FINANCAS.md.
//
// kinds usados em app="finance":
//   account         conta/carteira       data: { bank, color, initial, archived? }
//   card            cartão de crédito    data: { bank, color, limit, closing_day, due_day, pay_account_id?, archived? }
//   expense         gasto                data: { category, account_id | card_id, method, installments?, invoice? (cartão),
//                                                counterpart, period, time?, recurring_app?, recurring_id?, ref_month? }
//   income          entrada              data: { category, account_id, method, counterpart, period, time? }
//   refund          estorno/devolução    data: { category, account_id | card_id, invoice? (cartão), counterpart, period, time? }
//   transfer        entre contas suas    data: { from_account_id, to_account_id, period, time? }
//   invoice_payment pagamento de fatura  data: { card_id, account_id, invoice: 'YYYY-MM' }
//   adjust          ajuste de saldo      amount com sinal, data: { account_id }
//   budget          limite por categoria data: { category, limit }
// Apps "subscriptions" e "fixed": kind item, data: { category, cycle, day, month?, card_id | account_id, active, skipped?: ['YYYY-MM'] }

export type Row = {
  id: string
  kind: string
  title: string | null
  amount: number | null
  data: Record<string, any>
  occurred_at: string
  source?: string
  app?: string
  created_at?: string
}

export const UNKNOWN = 'Não sei'
const BRT = -3 * 3600e3 // Brasil (sem horário de verão)

/* ------------------------------------------------------------------ datas */

/** partes da data no horário de Brasília, igual no navegador e no servidor */
export function brt(iso: string) {
  const d = new Date(Date.parse(iso) + BRT)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() }
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const key = (y: number, m: number) => `${y}-${pad(m)}`
export function addMonths(k: string, n: number) {
  const [y, m] = k.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return key(Math.floor(t / 12), (t % 12) + 1)
}
export const monthOf = (iso: string) => { const p = brt(iso); return key(p.y, p.m) }
export const dayOf = (iso: string) => { const p = brt(iso); return `${key(p.y, p.m)}-${pad(p.d)}` }
export const todayBRT = () => dayOf(new Date().toISOString())
export const addDays = (day: string, n: number) => dayOf(new Date(Date.parse(`${day}T12:00:00-03:00`) + n * 86400e3).toISOString())
const daysIn = (k: string) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() }
const clampDay = (k: string, d: number) => Math.min(d, daysIn(k))
const n = (v: unknown) => Number(v) || 0
export const r2 = (v: number) => Math.round(v * 100) / 100
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const monthName = (k: string) => { const [y, m] = k.split('-').map(Number); return `${MONTHS[m - 1]}/${y}` }
export const shortDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
export const money = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Turnos do dia (horário de Brasília). Quem esqueceu de lançar escolhe o dia + o turno. */
export const PERIODS = [
  { id: 'madrugada', label: 'Madrugada', range: '0h às 6h', hour: 3 },
  { id: 'manha', label: 'Manhã', range: '6h às 12h', hour: 9 },
  { id: 'tarde', label: 'Tarde', range: '12h às 18h', hour: 15 },
  { id: 'noite', label: 'Noite', range: '18h às 24h', hour: 21 },
  { id: 'nao_lembro', label: 'Não lembro', range: '', hour: 12 },
] as const
export type PeriodId = (typeof PERIODS)[number]['id']
export const periodOfHour = (h: number): PeriodId => (h < 6 ? 'madrugada' : h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite')
export const periodLabel = (id?: string) => PERIODS.find((p) => p.id === id)?.label || ''

/**
 * Monta o momento de um lançamento. Sem dia (ou hoje + "agora") = agora. Com dia: hora exata ("14:30")
 * se souber, senão o meio do turno. Devolve o ISO + o que guardar em data (period, time).
 */
export function whenOf(day?: string, period?: string, time?: string) {
  const now = new Date().toISOString()
  if (!day || (day === todayBRT() && (period === 'agora' || (!period && !time)))) {
    const p = brt(now)
    return { iso: now, period: periodOfHour(p.h) as PeriodId, time: `${pad(p.h)}:${pad(p.min)}` as string | undefined }
  }
  if (time && /^\d{1,2}:\d{2}$/.test(time)) {
    const [h, m] = time.split(':').map(Number)
    return { iso: new Date(`${day}T${pad(h)}:${pad(m)}:00-03:00`).toISOString(), period: periodOfHour(h) as PeriodId, time: `${pad(h)}:${pad(m)}` as string | undefined }
  }
  const p = PERIODS.find((x) => x.id === period) || PERIODS[4]
  return { iso: new Date(`${day}T${pad(p.hour)}:00:00-03:00`).toISOString(), period: p.id as PeriodId, time: undefined as string | undefined }
}

/** "15/12 · tarde" ou "15/12 · 14:30" */
export function whenLabel(r: Row) {
  const d = shortDay(dayOf(r.occurred_at))
  if (r.data?.time) return `${d} · ${r.data.time}`
  if (r.data?.period && r.data.period !== 'nao_lembro') return `${d} · ${periodLabel(r.data.period).toLowerCase()}`
  return d
}

/* ------------------------------------------------------------------ cartões e faturas */

export type Card = Row & { data: { closing_day: number; due_day: number; limit?: number; bank?: string; color?: string; pay_account_id?: string } }
const noonOf = (day: string) => new Date(`${day}T12:00:00-03:00`).toISOString()

/**
 * Regra: a fatura leva o nome do mês em que VENCE. Comprou no dia do fechamento ou depois → próxima fatura.
 * Devolve 'YYYY-MM' (mês do vencimento).
 */
export function invoiceFor(iso: string, card: Card) {
  const closing = n(card.data.closing_day) || 1
  const due = n(card.data.due_day) || 10
  const p = brt(iso)
  let closeMonth = key(p.y, p.m)
  if (p.d >= clampDay(closeMonth, closing)) closeMonth = addMonths(closeMonth, 1)
  return due > closing ? closeMonth : addMonths(closeMonth, 1)
}
export const openInvoiceKey = (card: Card, today = todayBRT()) => invoiceFor(noonOf(today), card)

/** Regra: a compra entra na fatura na hora em que é registrada — a fatura fica gravada nela (data.invoice). */
export const invoiceOf = (r: Row, card: Card) => (r.data?.invoice as string) || invoiceFor(r.occurred_at, card)

/** datas de fechamento e vencimento de uma fatura (YYYY-MM-DD) */
export function invoiceDates(invKey: string, card: Card) {
  const closing = n(card.data.closing_day) || 1
  const due = n(card.data.due_day) || 10
  const closeMonth = due > closing ? invKey : addMonths(invKey, -1)
  return {
    closes: `${closeMonth}-${pad(clampDay(closeMonth, closing))}`,
    due: `${invKey}-${pad(clampDay(invKey, due))}`,
  }
}

export type Parcel = { row: Row; amount: number; index: number; total: number }

/** Regra: parcelado divide o total; centavos que sobram vão na 1ª parcela. */
export function parcels(row: Row): Parcel[] {
  const total = Math.max(1, Math.min(48, n(row.data?.installments) || 1))
  const cents = Math.round(n(row.amount) * 100)
  const base = Math.floor(cents / total)
  return Array.from({ length: total }, (_, i) => ({ row, index: i + 1, total, amount: (i === 0 ? cents - base * (total - 1) : base) / 100 }))
}

export type InvoiceStatus = 'aberta' | 'fechada' | 'paga' | 'vencida' | 'futura'
export type Invoice = {
  key: string
  items: Parcel[] // compras (positivo) e estornos (negativo)
  total: number // compras − estornos
  paid: number // pagamentos feitos nesta fatura
  credit: number // sobra da fatura anterior (pagou a mais)
  remaining: number
  closes: string
  due: string
  status: InvoiceStatus
}

/** Todas as faturas de um cartão (inclui meses futuros de parcelas). */
export function cardInvoices(rows: Row[], card: Card, today = todayBRT()): Invoice[] {
  const map = new Map<string, Invoice>()
  const get = (k: string) => {
    if (!map.has(k)) map.set(k, { key: k, items: [], total: 0, paid: 0, credit: 0, remaining: 0, ...invoiceDates(k, card), status: 'aberta' })
    return map.get(k)!
  }
  for (const r of rows) {
    if (r.data?.card_id !== card.id) continue
    if (r.kind === 'expense') {
      const first = invoiceOf(r, card)
      for (const p of parcels(r)) {
        const inv = get(addMonths(first, p.index - 1))
        inv.items.push(p)
        inv.total += p.amount
      }
    } else if (r.kind === 'refund') {
      const inv = get(invoiceOf(r, card))
      inv.items.push({ row: r, amount: -n(r.amount), index: 1, total: 1 })
      inv.total -= n(r.amount)
    } else if (r.kind === 'invoice_payment') {
      get(r.data.invoice || monthOf(r.occurred_at)).paid += n(r.amount)
    }
  }
  const openKey = openInvoiceKey(card, today)
  get(openKey) // a fatura aberta sempre aparece
  const list = [...map.values()].sort((a, b) => a.key.localeCompare(b.key))
  let carry = 0
  for (const inv of list) {
    inv.total = r2(inv.total)
    inv.paid = r2(inv.paid)
    inv.credit = r2(carry)
    const covered = inv.paid + inv.credit
    inv.remaining = r2(Math.max(0, inv.total - covered))
    carry = r2(Math.max(0, covered - inv.total)) // Regra: pagou a mais → vira crédito na próxima fatura
    inv.items.sort((a, b) => b.row.occurred_at.localeCompare(a.row.occurred_at))
    if (inv.key > openKey) inv.status = 'futura'
    else if (inv.key === openKey) inv.status = inv.total > 0 && inv.remaining <= 0.009 ? 'paga' : 'aberta'
    else if (inv.remaining <= 0.009) inv.status = 'paga'
    else inv.status = today > inv.due ? 'vencida' : 'fechada'
  }
  return list
}

export const openInvoice = (rows: Row[], card: Card, today = todayBRT()) =>
  cardInvoices(rows, card, today).find((i) => i.key === openInvoiceKey(card, today))!

/** Regra: limite usado = tudo comprado (inclusive parcelas futuras) − estornos − pagamentos. */
export function cardUsed(rows: Row[], card: Card) {
  let used = 0
  for (const r of rows) {
    if (r.data?.card_id !== card.id) continue
    if (r.kind === 'expense') used += n(r.amount)
    else if (r.kind === 'refund' || r.kind === 'invoice_payment') used -= n(r.amount)
  }
  return r2(Math.max(0, used))
}
export const cardAvailable = (rows: Row[], card: Card) => (n(card.data.limit) ? r2(n(card.data.limit) - cardUsed(rows, card)) : null)

/* ------------------------------------------------------------------ contas */

/**
 * Regra do saldo: inicial + entradas + transferências recebidas + estornos na conta
 * − gastos na conta − transferências enviadas − faturas pagas ± ajustes.
 */
export function accountBalance(rows: Row[], account: Row) {
  const id = account.id
  let b = n(account.data?.initial)
  const today = todayBRT()
  for (const r of rows) {
    const d = r.data || {}
    if (d.scheduled && !d.card_id && dayOf(r.occurred_at) > today) continue // agendado: entra no saldo no dia
    const v = n(r.amount)
    if (r.kind === 'income' && d.account_id === id) b += v
    else if (r.kind === 'refund' && d.account_id === id && !d.card_id) b += v
    else if (r.kind === 'expense' && d.account_id === id && !d.card_id) b -= v
    else if (r.kind === 'invoice_payment' && d.account_id === id) b -= v
    else if (r.kind === 'transfer') { if (d.from_account_id === id) b -= v; if (d.to_account_id === id) b += v }
    else if (r.kind === 'adjust' && d.account_id === id) b += v
  }
  return r2(b)
}

/** movimentações de uma conta / cartão (histórico e regra de arquivar) */
export const accountMoves = (rows: Row[], id: string) =>
  rows.filter((r) => r.kind !== 'account' && (r.data?.account_id === id || r.data?.from_account_id === id || r.data?.to_account_id === id))
export const cardMoves = (rows: Row[], id: string) => rows.filter((r) => r.kind !== 'card' && r.data?.card_id === id)
export const isArchived = (r: Row) => !!r.data?.archived

/* ------------------------------------------------------------------ mês */

/**
 * Resumo do mês (regime de competência = quando você comprou):
 *  - Entrou: só dinheiro novo de terceiros (entradas). Transferências, ajustes e estornos NÃO contam.
 *  - Saiu: gastos (à vista + parcela do mês no cartão) − estornos. Pagamento de fatura e transferência NÃO contam.
 */
export function monthSummary(rows: Row[], month: string) {
  let income = 0, expense = 0, refunds = 0, transfers = 0, invoicePaid = 0
  const byCat: Record<string, number> = {}
  const bySource: Record<string, number> = {}
  const items: Parcel[] = []
  const addTo = (r: Row, v: number) => {
    const c = r.data?.category || 'Outros'
    byCat[c] = (byCat[c] || 0) + v
    const s = r.data?.card_id || r.data?.account_id || 'none'
    bySource[s] = (bySource[s] || 0) + v
  }
  for (const r of rows) {
    const inMonth = monthOf(r.occurred_at) === month
    if (r.kind === 'income' && inMonth) {
      income += n(r.amount)
      items.push({ row: r, amount: n(r.amount), index: 1, total: 1 })
    } else if (r.kind === 'expense') {
      const start = monthOf(r.occurred_at)
      for (const p of parcels(r)) {
        if (addMonths(start, p.index - 1) !== month) continue
        expense += p.amount
        addTo(r, p.amount)
        items.push(p)
      }
    } else if (r.kind === 'refund' && inMonth) {
      refunds += n(r.amount)
      expense -= n(r.amount)
      addTo(r, -n(r.amount))
      items.push({ row: r, amount: n(r.amount), index: 1, total: 1 })
    } else if (r.kind === 'transfer' && inMonth) {
      transfers += n(r.amount)
      items.push({ row: r, amount: n(r.amount), index: 1, total: 1 })
    } else if (r.kind === 'invoice_payment' && inMonth) {
      invoicePaid += n(r.amount)
    }
  }
  for (const k of Object.keys(byCat)) { byCat[k] = r2(byCat[k]); if (byCat[k] <= 0) delete byCat[k] }
  for (const k of Object.keys(bySource)) { bySource[k] = r2(bySource[k]); if (bySource[k] <= 0) delete bySource[k] }
  items.sort((a, b) => b.row.occurred_at.localeCompare(a.row.occurred_at))
  return {
    income: r2(income), expense: r2(expense), balance: r2(income - expense),
    refunds: r2(refunds), transfers: r2(transfers), invoicePaid: r2(invoicePaid), byCat, bySource, items,
  }
}

/* ------------------------------------------------------------------ extrato */

/** 'in' = entrada/estorno, 'out' = gasto, 'neutral' = transferência, pagamento de fatura, ajuste (não contam no mês) */
export type Flow = 'in' | 'out' | 'neutral'
export type StatementLine = Parcel & { day: string; flow: Flow }

/**
 * Extrato de um período (dias 'YYYY-MM-DD', inclusivos), mais recente primeiro.
 * Regra igual ao resumo do mês: parcela N cai no mês da compra + N−1 (mesmo dia, ou o último dia do mês).
 */
export function statement(rows: Row[], from: string, to: string): StatementLine[] {
  const out: StatementLine[] = []
  const inRange = (d: string) => d >= from && d <= to
  for (const r of rows) {
    const day = dayOf(r.occurred_at)
    if (r.kind === 'expense') {
      const start = monthOf(r.occurred_at), d0 = Number(day.slice(8, 10))
      for (const p of parcels(r)) {
        const k = addMonths(start, p.index - 1)
        const pd = `${k}-${pad(clampDay(k, d0))}`
        if (inRange(pd)) out.push({ ...p, day: pd, flow: 'out' })
      }
    } else if (!inRange(day)) continue
    else if (r.kind === 'income' || r.kind === 'refund') out.push({ row: r, amount: n(r.amount), index: 1, total: 1, day, flow: 'in' })
    else if (r.kind === 'transfer' || r.kind === 'invoice_payment' || r.kind === 'adjust') out.push({ row: r, amount: Math.abs(n(r.amount)), index: 1, total: 1, day, flow: 'neutral' })
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || b.row.occurred_at.localeCompare(a.row.occurred_at))
}

/** Totais do extrato: estorno abate gasto (não é entrada); neutros não entram. */
export function statementTotals(lines: StatementLine[]) {
  let income = 0, expense = 0, refunds = 0
  const byCat: Record<string, number> = {}
  for (const l of lines) {
    if (l.row.kind === 'income') income += l.amount
    else if (l.row.kind === 'expense' || l.row.kind === 'refund') {
      const v = l.row.kind === 'refund' ? -l.amount : l.amount
      if (l.row.kind === 'refund') refunds += l.amount
      expense += v
      const c = l.row.data?.category || 'Outros'
      byCat[c] = (byCat[c] || 0) + v
    }
  }
  for (const k of Object.keys(byCat)) { byCat[k] = r2(byCat[k]); if (byCat[k] <= 0) delete byCat[k] }
  return { income: r2(income), expense: r2(expense), refunds: r2(refunds), balance: r2(income - expense), byCat }
}

/* ------------------------------------------------------------------ orçamentos */

export type BudgetLine = { id: string; category: string; limit: number; spent: number; pct: number; level: 'ok' | 'alerta' | 'estourou' }
/** Regra: 80% do limite = alerta; passou de 100% = estourou. */
export function budgetStatus(rows: Row[], month: string, sum = monthSummary(rows, month)): BudgetLine[] {
  return rows.filter((r) => r.kind === 'budget' && n(r.data?.limit) > 0).map((b) => {
    const spent = r2(sum.byCat[b.data.category] || 0)
    const limit = n(b.data.limit)
    const pct = Math.round((spent / limit) * 100)
    return { id: b.id, category: b.data.category, limit, spent, pct, level: pct > 100 ? 'estourou' : pct >= 80 ? 'alerta' : 'ok' } as BudgetLine
  }).sort((a, b) => b.pct - a.pct)
}

/* ------------------------------------------------------------------ recorrentes */

export const monthlyCost = (amount: number, cycle: string) => (cycle === 'anual' ? n(amount) / 12 : n(amount))

/** Próxima data (YYYY-MM-DD) de cobrança de algo recorrente. */
export function nextCharge(day: number, cycle: 'mensal' | 'anual' | string, month?: number, today = todayBRT()) {
  const [ty, tm] = today.split('-').map(Number)
  if (cycle === 'anual') {
    const m = month || tm
    let k = key(ty, m)
    if (`${k}-${pad(clampDay(k, day))}` < today) k = key(ty + 1, m)
    return `${k}-${pad(clampDay(k, day))}`
  }
  let k = key(ty, tm)
  if (`${k}-${pad(clampDay(k, day))}` < today) k = addMonths(k, 1)
  return `${k}-${pad(clampDay(k, day))}`
}

export type RecState = 'pago' | 'nao_cobrado' | 'atrasado' | 'hoje' | 'em_breve' | 'outro_mes' | 'inativo'
/** Situação de uma assinatura/gasto fixo no mês. Regra: no máximo um pagamento por mês para cada item. */
export function recurringState(item: Row, finRows: Row[], month: string, today = todayBRT()) {
  const paid = finRows.find((f) => f.kind === 'expense' && f.data?.recurring_id === item.id && f.data?.ref_month === month)
  const dueThisMonth = item.data?.cycle !== 'anual' || n(item.data?.month) === Number(month.split('-')[1])
  const dueDate = `${month}-${pad(clampDay(month, n(item.data?.day) || 1))}`
  let state: RecState
  if (item.data?.active === false) state = 'inativo'
  else if (!dueThisMonth) state = 'outro_mes'
  else if (paid) state = 'pago'
  else if ((item.data?.skipped || []).includes(month)) state = 'nao_cobrado'
  else if (dueDate < today) state = 'atrasado'
  else if (dueDate === today) state = 'hoje'
  else state = 'em_breve'
  return { state, paid, dueDate, dueThisMonth }
}

/* ------------------------------------------------------------------ dólar e cobrança automática */

/** IOF de compra internacional no cartão (opcional por item: data.iof) */
export const IOF_INTL = 0.035
/** categorias de assinatura / gasto fixo → categoria em Finanças */
export const FIN_CAT: Record<string, string> = {
  Streaming: 'Assinaturas', Música: 'Assinaturas', 'Celular / Internet': 'Contas', 'Apps / Software': 'Assinaturas', Nuvem: 'Assinaturas', Jogos: 'Lazer',
  Academia: 'Saúde', Educação: 'Educação', 'Clube / Delivery': 'Assinaturas', Moradia: 'Moradia', Energia: 'Contas', Água: 'Contas', Gás: 'Contas',
  'Internet / TV': 'Contas', Transporte: 'Transporte', Saúde: 'Saúde', Seguros: 'Contas', 'Empréstimo / Financiamento': 'Contas', Impostos: 'Contas',
}
export const isUSD = (it: Row) => it.data?.currency === 'USD'
/**
 * Valor em reais de uma assinatura/gasto fixo. Em dólar: valor × cotação (+ IOF se marcado).
 * Sem cotação informada usa a última guardada no item (data.fx_rate, atualizada todo dia).
 */
export function itemBRL(it: Row, rate?: number) {
  if (!isUSD(it)) return n(it.amount)
  const fx = rate || n(it.data?.fx_rate)
  return r2(n(it.amount) * fx * (it.data?.iof ? 1 + IOF_INTL : 1))
}
export const itemMonthlyBRL = (it: Row, rate?: number) => monthlyCost(itemBRL(it, rate), it.data?.cycle)

/**
 * Regra da cobrança automática: item ativo com data.auto, vencimento do mês já chegou (hoje ou antes),
 * ainda sem pagamento e sem "não cobrado", e o vencimento é depois de ligar o automático (data.auto_since).
 */
export function autoChargeDue(it: Row, finRows: Row[], today = todayBRT()) {
  if (!it.data?.auto || it.data?.active === false) return null
  if (!it.data?.card_id && !it.data?.account_id) return null
  const st = recurringState(it, finRows, today.slice(0, 7), today)
  if (st.state !== 'hoje' && st.state !== 'atrasado') return null
  if (it.data?.auto_since && st.dueDate < it.data.auto_since) return null
  return st
}

/** O gasto que a cobrança automática lança em Finanças (no cartão entra na fatura do dia do vencimento). */
export function autoChargeRow(it: Row, app: string, finRows: Row[], rate: number | undefined, today = todayBRT()): NewRow | null {
  const st = autoChargeDue(it, finRows, today)
  if (!st) return null
  if (isUSD(it) && !(rate! > 0)) return null
  const amount = itemBRL(it, rate)
  if (!(amount > 0)) return null
  const day = st.dueDate
  const row = draftToRow({
    kind: 'expense', amount, title: it.title || '', category: FIN_CAT[it.data?.category] || 'Outros',
    card_id: it.data?.card_id, account_id: it.data?.account_id, method: it.data?.account_id ? 'Débito' : undefined,
    installments: 1, counterpart: it.title || '', day, period: day === today ? 'agora' : 'nao_lembro',
  }, finRows)
  row.data = {
    ...row.data, recurring_app: app, recurring_id: it.id, ref_month: today.slice(0, 7), auto_charged: true,
    ...(isUSD(it) ? { fx: { currency: 'USD', amount: n(it.amount), rate, iof: !!it.data?.iof } } : {}),
  }
  return row
}

/* ------------------------------------------------------------------ visão geral */

/**
 * Regra do "livre de verdade": dinheiro nas contas − o que você já deve nos cartões
 * (fatura aberta + fechadas/vencidas não pagas). Parcelas futuras ficam à parte.
 * Previsão do fim do mês: contas − faturas que vencem até o fim do mês − fixos/assinaturas pagos por conta que ainda faltam.
 */
export function overview(rows: Row[], recItems: Row[] = [], today = todayBRT()) {
  const accounts = rows.filter((r) => r.kind === 'account')
  const cards = rows.filter((r) => r.kind === 'card') as Card[]
  const inAccounts = r2(accounts.reduce((s, a) => s + accountBalance(rows, a), 0))
  let owed = 0, future = 0, dueThisMonth = 0
  const month = today.slice(0, 7)
  for (const c of cards) {
    for (const inv of cardInvoices(rows, c, today)) {
      if (inv.status === 'futura') future += inv.remaining
      else owed += inv.remaining
      if (inv.status !== 'futura' && inv.due.slice(0, 7) <= month) dueThisMonth += inv.remaining
    }
  }
  let recurringLeft = 0
  for (const it of recItems) {
    if (it.data?.card_id) continue // no cartão vai para a fatura
    const st = recurringState(it, rows, month, today)
    if (st.state === 'atrasado' || st.state === 'hoje' || st.state === 'em_breve') recurringLeft += itemBRL(it)
  }
  return {
    inAccounts, owed: r2(owed), future: r2(future), free: r2(inAccounts - owed),
    forecast: { invoices: r2(dueThisMonth), recurring: r2(recurringLeft), end: r2(inAccounts - dueThisMonth - recurringLeft) },
  }
}

/* ------------------------------------------------------------------ pendências */

export type Pending = { type: 'quem' | 'origem' | 'fatura' | 'cobranca' | 'negativo' | 'orcamento'; id: string; title: string; detail: string; amount?: number; app?: string }

/** Tudo que o app precisa perguntar ou lembrar: "não sei", faturas a pagar, cobranças do dia, saldo negativo, orçamento estourado. */
export function pendings(rows: Row[], recItems: Row[] = [], today = todayBRT()): Pending[] {
  const out: Pending[] = []
  const name = (id?: string) => rows.find((r) => r.id === id)?.title || ''
  for (const r of rows) {
    if (!['expense', 'income', 'refund'].includes(r.kind)) continue
    const label = `${r.title || r.data?.category || ''} · ${money(n(r.amount))} · ${whenLabel(r)}`
    if (!r.data?.counterpart || r.data.counterpart === UNKNOWN) {
      out.push({ type: 'quem', id: r.id, title: r.kind === 'income' ? 'Quem mandou esse dinheiro?' : r.kind === 'refund' ? 'Quem devolveu?' : 'Para quem foi / onde foi?', detail: label, amount: n(r.amount) })
    }
    if (!r.data?.account_id && !r.data?.card_id) {
      out.push({ type: 'origem', id: r.id, title: r.kind === 'income' ? 'Em qual conta entrou?' : 'Saiu de qual conta ou cartão?', detail: label, amount: n(r.amount) })
    }
  }
  for (const c of rows.filter((r) => r.kind === 'card') as Card[]) {
    for (const inv of cardInvoices(rows, c, today)) {
      if (inv.status === 'vencida' || inv.status === 'fechada') {
        out.push({ type: 'fatura', id: c.id, title: `${inv.status === 'vencida' ? 'Fatura vencida' : 'Pagar fatura'}: ${c.title}`, detail: `${monthName(inv.key)} · vence ${shortDay(inv.due)} · falta ${money(inv.remaining)}`, amount: inv.remaining })
      }
    }
  }
  for (const it of recItems) {
    const st = recurringState(it, rows, today.slice(0, 7), today)
    // automático: só vira pendência se passou um dia e não foi lançado (ex.: sem cotação)
    if (it.data?.auto && st.dueDate >= addDays(today, -1)) continue
    if (st.state === 'atrasado' || st.state === 'hoje') {
      const src = name(it.data?.card_id || it.data?.account_id)
      out.push({ type: 'cobranca', id: it.id, app: it.app, title: `${it.title}: a cobrança já saiu?`, detail: `${st.state === 'hoje' ? 'Vence hoje' : `Venceu ${shortDay(st.dueDate)}`} · ${money(itemBRL(it))}${src ? ` · ${src}` : ''}`, amount: itemBRL(it) })
    }
  }
  for (const a of rows.filter((r) => r.kind === 'account' && !isArchived(r))) {
    const b = accountBalance(rows, a)
    if (b < 0) out.push({ type: 'negativo', id: a.id, title: `${a.title} está no negativo`, detail: `Saldo ${money(b)}. Confira com o app do banco ou transfira dinheiro para ela.`, amount: b })
  }
  for (const b of budgetStatus(rows, today.slice(0, 7))) {
    if (b.level === 'estourou') out.push({ type: 'orcamento', id: b.id, title: `Limite de ${b.category} estourado`, detail: `${money(b.spent)} de ${money(b.limit)} (${b.pct}%)` })
  }
  const order = { fatura: 0, cobranca: 1, negativo: 2, quem: 3, origem: 4, orcamento: 5 }
  return out.sort((a, b) => order[a.type] - order[b.type])
}

/* ------------------------------------------------------------------ validação e prévia de um lançamento */

export type TxKind = 'expense' | 'income' | 'refund' | 'transfer'
export type Draft = {
  kind: TxKind
  amount?: number
  title?: string
  category?: string
  account_id?: string
  card_id?: string
  method?: string
  installments?: number
  counterpart?: string
  day?: string // YYYY-MM-DD
  period?: string // agora | madrugada | manha | tarde | noite | nao_lembro
  time?: string // HH:MM (opcional)
  from_account_id?: string
  to_account_id?: string
  invoice?: string // YYYY-MM do vencimento: põe o valor exato direto nessa fatura do cartão (uma parcela)
}

/** Regra: só compra no cartão de crédito pode ter data futura (ou fatura escolhida), e vale só para uma fatura, com uma parcela. */
export const isFutureCard = (d: Draft, today = todayBRT()) => d.kind === 'expense' && !!d.card_id && (!!d.invoice || (!!d.day && d.day > today))

export const EXPENSE_METHODS = ['Pix', 'Débito', 'Boleto', 'Dinheiro']
export const INCOME_METHODS = ['Pix', 'Transferência', 'Depósito', 'Dinheiro']

/** Regra: todas as informações são obrigatórias. "Não sei" vale para quem/onde (e vira pendência). */
export function missingFields(d: Draft, rows: Row[] = [], today = todayBRT()): string[] {
  const miss: string[] = []
  if (!(n(d.amount) > 0)) miss.push('valor')
  if (d.kind === 'transfer') {
    if (!d.from_account_id) miss.push('conta de origem')
    if (!d.to_account_id) miss.push('conta de destino')
    if (d.from_account_id && d.from_account_id === d.to_account_id) miss.push('contas diferentes (origem e destino são a mesma)')
  } else {
    if (!d.title?.trim()) miss.push(d.kind === 'income' ? 'o que é essa entrada' : d.kind === 'refund' ? 'o que foi devolvido' : 'o que foi comprado/pago')
    if (!d.category) miss.push('categoria')
    if (!d.account_id && !d.card_id) miss.push(d.kind === 'income' ? 'conta onde entrou' : d.kind === 'refund' ? 'conta ou cartão onde o dinheiro voltou' : 'conta ou cartão usado')
    if (d.kind === 'income' && d.card_id) miss.push('uma conta (entrada não cai no cartão de crédito)')
    const isWallet = rows.find((r) => r.id === d.account_id)?.data?.bank === 'Carteira'
    if ((d.kind === 'expense' || d.kind === 'income') && d.account_id && !d.method && !isWallet) miss.push(d.kind === 'income' ? 'como recebeu (Pix, transferência, depósito, dinheiro)' : 'como pagou (Pix, débito, boleto, dinheiro)')
    if (d.kind === 'expense' && d.card_id && !(n(d.installments) >= 1) && !isFutureCard(d, today)) miss.push('parcelas (1 = à vista)')
    if (isFutureCard(d, today) && n(d.installments) > 1) miss.push('parcelas = 1 (com data futura ou fatura escolhida o lançamento vale só para aquela fatura; para dividir, lance o valor de cada fatura separado)')
    if (d.invoice && !(d.kind === 'expense' && d.card_id)) miss.push('um cartão de crédito (fatura escolhida só vale para compra no cartão)')
    if (d.invoice && !/^\d{4}-(0[1-9]|1[0-2])$/.test(d.invoice)) miss.push('fatura no formato AAAA-MM (mês do vencimento)')
    if (!d.counterpart?.trim()) miss.push(d.kind === 'income' ? 'quem mandou (ou "Não sei")' : d.kind === 'refund' ? 'quem devolveu (ou "Não sei")' : 'onde/para quem (ou "Não sei")')
  }
  if (!d.day) miss.push('dia')
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day) || Number.isNaN(Date.parse(`${d.day}T12:00:00-03:00`))) miss.push('dia válido no formato AAAA-MM-DD')
  if (d.day && d.day < today && !d.period && !d.time) miss.push('turno (madrugada, manhã, tarde, noite ou "não lembro")')
  return miss
}

/**
 * Modo administrador (Claude): completa o que faltou em vez de recusar, e diz o que completou.
 * Forma na conta → Pix; parcelas no cartão → 1; quem → "Não sei" (vira pendência); dia → hoje;
 * turno → "agora" (hoje) ou "não lembro" (outro dia); categoria → Outros; descrição → quem/categoria.
 */
export function fillDefaults(d: Draft, rows: Row[] = [], today = todayBRT()): { draft: Draft; filled: string[] } {
  const x: Draft = { ...d }
  const filled: string[] = []
  if (x.kind === 'transfer') {
    if (!x.day) { x.day = today; filled.push('dia: hoje') }
    if (!x.period && !x.time) { x.period = x.day === today ? 'agora' : 'nao_lembro'; if (x.day !== today) filled.push('turno: não lembro') }
    return { draft: x, filled }
  }
  if (!x.category?.trim()) { x.category = 'Outros'; filled.push('categoria: Outros') }
  if (!x.counterpart?.trim()) { x.counterpart = UNKNOWN; filled.push('quem: "Não sei" (fica nas pendências)') }
  if (!x.title?.trim()) { x.title = x.counterpart && x.counterpart !== UNKNOWN ? x.counterpart : x.category; filled.push(`descrição: ${x.title}`) }
  const isWallet = rows.find((r) => r.id === x.account_id)?.data?.bank === 'Carteira'
  if (x.account_id && !x.method && (x.kind === 'expense' || x.kind === 'income')) { x.method = isWallet ? 'Dinheiro' : 'Pix'; if (!isWallet) filled.push('forma: Pix') }
  if (!x.day) { x.day = today; filled.push('dia: hoje') }
  if (x.kind === 'expense' && x.card_id && !(n(x.installments) >= 1)) { x.installments = 1; if (!isFutureCard(x, today)) filled.push('parcelas: 1 (à vista)') }
  if (!x.period && !x.time) { x.period = x.day === today ? 'agora' : 'nao_lembro'; if (x.day < today) filled.push('turno: não lembro') }
  if (x.period === 'agora' && x.day !== today) x.period = 'nao_lembro'
  return { draft: x, filled }
}

export type NewRow = { kind: string; amount: number; title: string | null; occurred_at: string; data: Record<string, any> }

/** Monta a linha a gravar a partir do rascunho — a fatura do cartão já fica definida aqui, na hora. */
export function draftToRow(d: Draft, rows: Row[]): NewRow {
  const w = whenOf(d.day, d.period, d.time)
  const base: Record<string, any> = { period: w.period, ...(w.time ? { time: w.time } : {}) }
  if (d.kind === 'transfer') {
    return { kind: 'transfer', amount: r2(n(d.amount)), title: d.title?.trim() || 'Transferência entre contas', occurred_at: w.iso, data: { ...base, from_account_id: d.from_account_id, to_account_id: d.to_account_id, ...(d.day && d.day > todayBRT() ? { scheduled: true } : {}) } }
  }
  const data: Record<string, any> = { ...base, category: d.category, counterpart: d.counterpart?.trim() || UNKNOWN }
  if (d.card_id) {
    const card = rows.find((r) => r.id === d.card_id) as Card | undefined
    data.card_id = d.card_id
    data.method = 'Crédito'
    if (card) data.invoice = invoiceFor(w.iso, card)
    if (d.kind === 'expense') data.installments = Math.max(1, Math.min(48, n(d.installments) || 1))
    if (d.kind === 'expense' && d.invoice) data.invoice = d.invoice
    if (isFutureCard(d)) { data.installments = 1; data.scheduled = true }
  } else {
    data.account_id = d.account_id
    if (d.day && d.day > todayBRT()) data.scheduled = true // agendado: só mexe no saldo quando o dia chegar
    const acct = rows.find((r) => r.id === d.account_id)
    data.method = acct?.data?.bank === 'Carteira' ? 'Dinheiro' : d.method
  }
  return { kind: d.kind, amount: r2(n(d.amount)), title: d.title?.trim() || null, occurred_at: w.iso, data }
}

/** lançamentos que parecem o mesmo (mesmo tipo, valor, conta/cartão e dia) */
export function findDuplicates(rows: Row[], row: NewRow, ignoreId?: string) {
  const day = dayOf(row.occurred_at)
  const src = (r: { data: Record<string, any> }) => r.data?.card_id || r.data?.account_id || `${r.data?.from_account_id}>${r.data?.to_account_id}`
  const sameInvoice = (r: Row) => row.kind === 'expense' && !!row.data?.card_id && (row.data?.scheduled || r.data?.scheduled) && r.data?.invoice === row.data?.invoice
  return rows.filter((r) => r.id !== ignoreId && r.kind === row.kind && Math.abs(n(r.amount) - n(row.amount)) < 0.005 && src(r) === src(row) && (dayOf(r.occurred_at) === day || sameInvoice(r)))
}

/**
 * Prévia do que o lançamento vai causar (mostrada antes de salvar no app e devolvida ao Claude depois de salvar).
 * `rows` = estado ANTES do lançamento. `ignoreId` = o próprio lançamento, quando é edição.
 */
export function analyze(rows: Row[], row: NewRow, ignoreId?: string, today = todayBRT()) {
  const effects: string[] = []
  const warnings: string[] = []
  const d = row.data
  const v = n(row.amount)
  const month = monthOf(row.occurred_at)
  const mName = MONTHS[Number(month.slice(5)) - 1]
  const before = rows.filter((r) => r.id !== ignoreId)
  const after = [...before, { id: ignoreId || '__novo__', ...row } as Row]

  if (row.kind === 'transfer') {
    const from = rows.find((r) => r.id === d.from_account_id), to = rows.find((r) => r.id === d.to_account_id)
    if (from) {
      const b1 = accountBalance(after, from)
      effects.push(`${from.title}: ${money(accountBalance(before, from))} → ${money(b1)}`)
      if (b1 < 0) warnings.push(`${from.title} vai ficar no negativo (${money(b1)}).`)
    }
    if (to) effects.push(`${to.title}: ${money(accountBalance(before, to))} → ${money(accountBalance(after, to))}`)
    effects.push('Não conta como entrada nem como gasto do mês: o dinheiro só mudou de conta.')
  } else if (d.card_id) {
    const card = rows.find((r) => r.id === d.card_id) as Card | undefined
    if (card) {
      const k = d.invoice || invoiceFor(row.occurred_at, card)
      const inv0 = cardInvoices(before, card, today).find((i) => i.key === k)
      const inv1 = cardInvoices(after, card, today).find((i) => i.key === k)!
      const dates = invoiceDates(k, card)
      if (row.kind === 'refund') effects.push(`Volta ${money(v)} na fatura de ${monthName(k)} do ${card.title}.`)
      else {
        const inst = n(d.installments) || 1
        effects.push(inst > 1
          ? `Entra na fatura de ${monthName(k)} do ${card.title}: 1ª de ${inst} parcelas de ${money(parcels(row as Row)[1]?.amount ?? v)}; as outras nas próximas faturas.`
          : `Entra na fatura de ${monthName(k)} do ${card.title} (fecha ${shortDay(dates.closes)}, vence ${shortDay(dates.due)}).`)
      }
      effects.push(`Fatura de ${monthName(k)}: ${money(inv0?.total || 0)} → ${money(inv1.total)}`)
      if (d.scheduled) effects.push(`Lançamento futuro: vale só para a fatura de ${monthName(k)} (uma parcela).`)
      if (k < openInvoiceKey(card, today)) {
        warnings.push(`A fatura de ${monthName(k)} já fechou${inv0?.status === 'paga' ? ' e estava paga' : ''}. A compra foi somada a ela; confira no app do banco se caiu mesmo nessa fatura.`)
      }
      const avail = cardAvailable(after, card)
      if (avail !== null) {
        effects.push(`Limite livre do ${card.title}: ${money(avail)}`)
        if (avail < 0) warnings.push(`Passou do limite do ${card.title} em ${money(-avail)}.`)
      }
      if (row.kind === 'expense') effects.push('Seu saldo nas contas não muda agora: o dinheiro sai quando você pagar a fatura.')
    }
  } else if (d.account_id) {
    const acct = rows.find((r) => r.id === d.account_id)
    if (acct) {
      const b0 = accountBalance(before, acct), b1 = accountBalance(after, acct)
      effects.push(`${acct.title}: ${money(b0)} → ${money(b1)}`)
      if (b1 < 0 && b1 < b0) warnings.push(`${acct.title} vai ficar no negativo (${money(b1)}).`)
    }
  }
  if (row.kind === 'expense') {
    const inst = n(d.installments) || 1
    effects.push(inst > 1 ? `Conta como gasto de ${mName} em ${d.category}: ${money(parcels(row as Row)[0].amount)} (uma parcela por mês).` : `Conta como gasto de ${mName} em ${d.category}.`)
  } else if (row.kind === 'income') effects.push(`Conta como entrada de ${mName}.`)
  else if (row.kind === 'refund') effects.push(`Abate ${money(v)} dos gastos de ${d.category} em ${mName} (estorno não conta como entrada).`)

  if (row.kind === 'expense') {
    const b = budgetStatus(after, month).find((x) => x.category === d.category)
    if (b) {
      effects.push(`Limite de ${b.category}: ${money(b.spent)} de ${money(b.limit)} (${b.pct}%)`)
      if (b.level !== 'ok') warnings.push(b.level === 'estourou' ? `Você passou do limite de ${b.category} neste mês (${b.pct}%).` : `Atenção: já usou ${b.pct}% do limite de ${b.category}.`)
    }
  }
  if (d.counterpart === UNKNOWN) warnings.push(`Ficou como "${UNKNOWN}". Vai aparecer em Pendências para você completar depois.`)
  const dups = findDuplicates(before, row)
  if (dups.length) warnings.push(`Já existe um lançamento igual neste dia (${money(v)}, mesma conta/cartão). Confira se não é repetido.`)
  return { effects, warnings, duplicates: dups }
}

/** acha conta/cartão pelo nome (sem acento, parcial) */
export function findByName<T extends Row>(list: T[], name?: string): T | undefined {
  if (!name) return undefined
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/cart[aã]o|conta|credito|debito|\s+/g, ' ').replace(/\s+/g, ' ').trim()
  const q = norm(name)
  if (!q) return undefined
  return list.find((x) => norm(x.title || '') === q) || list.find((x) => norm(x.title || '').includes(q) || q.includes(norm(x.title || '')) || norm(x.data?.bank || '') === q)
}
