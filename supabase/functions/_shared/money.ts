// Lógica financeira compartilhada entre o app (src/) e o servidor MCP (Deno).
// Sem dependências: só funções puras sobre as linhas da tabela `entries` do app "finance".
//
// kinds usados em app="finance":
//   account        conta/carteira          data: { bank, color, initial }
//   card           cartão de crédito       data: { bank, color, limit, closing_day, due_day, pay_account_id? }
//   expense        gasto                   data: { category, account_id? | card_id?, method, installments?, counterpart? }
//   income         entrada                 data: { category, account_id?, counterpart? }
//   transfer       transferência           data: { from_account_id, to_account_id }
//   invoice_payment pagamento de fatura    data: { card_id, account_id?, invoice: 'YYYY-MM' }
//   adjust         ajuste de saldo         amount com sinal, data: { account_id }

export type Row = {
  id: string
  kind: string
  title: string | null
  amount: number | null
  data: Record<string, any>
  occurred_at: string
  source?: string
}

const BRT = -3 * 3600e3 // Brasil (sem horário de verão)

/** partes da data no horário de Brasília, igual no navegador e no servidor */
export function brt(iso: string) {
  const d = new Date(Date.parse(iso) + BRT)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }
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
const daysIn = (k: string) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate() }
const clampDay = (k: string, d: number) => Math.min(d, daysIn(k))
const n = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100

export type Card = Row & { data: { closing_day: number; due_day: number; limit?: number; bank?: string; color?: string } }

/** Mês (YYYY-MM do vencimento) da fatura em que cai uma compra feita em `iso`. */
export function invoiceFor(iso: string, card: Card) {
  const closing = n(card.data.closing_day) || 1
  const due = n(card.data.due_day) || 10
  const p = brt(iso)
  let closeMonth = key(p.y, p.m)
  if (p.d >= clampDay(closeMonth, closing)) closeMonth = addMonths(closeMonth, 1) // comprou no dia do fechamento ou depois → próxima
  return due > closing ? closeMonth : addMonths(closeMonth, 1)
}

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

/** quebra uma compra em parcelas (centavos que sobram vão na 1ª) */
export function parcels(row: Row): Parcel[] {
  const total = Math.max(1, Math.min(48, n(row.data?.installments) || 1))
  const cents = Math.round(n(row.amount) * 100)
  const base = Math.floor(cents / total)
  return Array.from({ length: total }, (_, i) => ({ row, index: i + 1, total, amount: (i === 0 ? cents - base * (total - 1) : base) / 100 }))
}

export type Invoice = {
  key: string
  items: Parcel[]
  total: number
  paid: number
  remaining: number
  closes: string
  due: string
  status: 'aberta' | 'fechada' | 'paga' | 'vencida' | 'futura'
}

/** Todas as faturas de um cartão (inclui meses futuros de parcelas). */
export function cardInvoices(rows: Row[], card: Card, today = dayOf(new Date().toISOString())): Invoice[] {
  const map = new Map<string, Invoice>()
  const get = (k: string) => {
    if (!map.has(k)) map.set(k, { key: k, items: [], total: 0, paid: 0, remaining: 0, ...invoiceDates(k, card), status: 'aberta' })
    return map.get(k)!
  }
  for (const r of rows) {
    if (r.kind === 'expense' && r.data?.card_id === card.id) {
      const first = invoiceFor(r.occurred_at, card)
      for (const p of parcels(r)) {
        const inv = get(addMonths(first, p.index - 1))
        inv.items.push(p)
        inv.total += p.amount
      }
    } else if (r.kind === 'invoice_payment' && r.data?.card_id === card.id) {
      get(r.data.invoice || monthOf(r.occurred_at)).paid += n(r.amount)
    }
  }
  const openKey = invoiceFor(new Date().toISOString(), card)
  get(openKey) // a fatura aberta sempre aparece
  for (const inv of map.values()) {
    inv.total = r2(inv.total)
    inv.paid = r2(inv.paid)
    inv.remaining = r2(Math.max(0, inv.total - inv.paid))
    inv.items.sort((a, b) => b.row.occurred_at.localeCompare(a.row.occurred_at))
    if (inv.total > 0 && inv.remaining <= 0.009) inv.status = 'paga'
    else if (inv.key > openKey) inv.status = 'futura'
    else if (inv.key === openKey) inv.status = 'aberta'
    else if (today > inv.due) inv.status = inv.total > 0 ? 'vencida' : 'paga'
    else inv.status = 'fechada'
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key))
}

/** limite usado = tudo que foi comprado no cartão menos o que já foi pago */
export function cardUsed(rows: Row[], card: Card) {
  let spent = 0, paid = 0
  for (const r of rows) {
    if (r.kind === 'expense' && r.data?.card_id === card.id) spent += n(r.amount)
    if (r.kind === 'invoice_payment' && r.data?.card_id === card.id) paid += n(r.amount)
  }
  return r2(Math.max(0, spent - paid))
}

/** saldo atual de uma conta */
export function accountBalance(rows: Row[], account: Row) {
  const id = account.id
  let b = n(account.data?.initial)
  for (const r of rows) {
    const d = r.data || {}
    const v = n(r.amount)
    if (r.kind === 'income' && d.account_id === id) b += v
    else if (r.kind === 'expense' && d.account_id === id && !d.card_id) b -= v
    else if (r.kind === 'invoice_payment' && d.account_id === id) b -= v
    else if (r.kind === 'transfer') { if (d.from_account_id === id) b -= v; if (d.to_account_id === id) b += v }
    else if (r.kind === 'adjust' && d.account_id === id) b += v
  }
  return r2(b)
}

/**
 * Receitas e despesas de um mês (competência). Compras parceladas contam uma parcela por mês.
 * Transferências e pagamentos de fatura não são gasto (o gasto foi a compra).
 */
export function monthSummary(rows: Row[], month: string) {
  let income = 0, expense = 0
  const byCat: Record<string, number> = {}
  const bySource: Record<string, number> = {}
  const items: Parcel[] = []
  for (const r of rows) {
    if (r.kind === 'income' && monthOf(r.occurred_at) === month) {
      income += n(r.amount)
      items.push({ row: r, amount: n(r.amount), index: 1, total: 1 })
    } else if (r.kind === 'expense') {
      const start = monthOf(r.occurred_at)
      for (const p of parcels(r)) {
        if (addMonths(start, p.index - 1) !== month) continue
        expense += p.amount
        const c = r.data?.category || 'Outros'
        byCat[c] = (byCat[c] || 0) + p.amount
        const s = r.data?.card_id || r.data?.account_id || 'none'
        bySource[s] = (bySource[s] || 0) + p.amount
        items.push(p)
      }
    }
  }
  items.sort((a, b) => b.row.occurred_at.localeCompare(a.row.occurred_at))
  return { income: r2(income), expense: r2(expense), balance: r2(income - expense), byCat, bySource, items }
}

/** acha conta/cartão pelo nome (sem acento, parcial) — usado pelo MCP */
export function findByName<T extends Row>(list: T[], name?: string): T | undefined {
  if (!name) return undefined
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/cart[aã]o|conta|\s+/g, ' ').trim()
  const q = norm(name)
  return list.find((x) => norm(x.title || '') === q) || list.find((x) => norm(x.title || '').includes(q) || q.includes(norm(x.title || '')) || norm(x.data?.bank || '') === q)
}

/** Próxima data (YYYY-MM-DD) de cobrança de algo recorrente. */
export function nextCharge(day: number, cycle: 'mensal' | 'anual' | string, month?: number, today = dayOf(new Date().toISOString())) {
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

/** custo mensal equivalente */
export const monthlyCost = (amount: number, cycle: string) => (cycle === 'anual' ? n(amount) / 12 : n(amount))
