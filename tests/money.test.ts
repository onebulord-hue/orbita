import * as M from '../supabase/functions/_shared/money.ts'
import assert from 'node:assert/strict'
let ok = 0
const t = (name: string, fn: () => void) => { try { fn(); ok++ } catch (e) { console.log('FALHOU:', name, '\n ', (e as Error).message) } }
const iso = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2,'0')}:00:00-03:00`).toISOString()
const acc = (id: string, initial = 0, bank = 'Nubank') => ({ id, kind: 'account', title: id, amount: null, data: { bank, initial }, occurred_at: iso('2026-01-01') })
const card = { id: 'cc', kind: 'card', title: 'Cartão Nubank', amount: null, data: { closing_day: 3, due_day: 10, limit: 1000 }, occurred_at: iso('2026-01-01') } as M.Card
const card2 = { id: 'cc2', kind: 'card', title: 'Cartão Inter', amount: null, data: { closing_day: 28, due_day: 5, limit: 0 }, occurred_at: iso('2026-01-01') } as M.Card
let seq = 0
const row = (kind: string, amount: number, data: any, day = '2026-12-10') => ({ id: 'r' + ++seq, kind, title: kind, amount, data, occurred_at: iso(day) })
const TODAY = '2026-12-15'

t('transferência não conta como entrada nem gasto', () => {
  const rows = [acc('A', 1000), acc('B', 0), row('transfer', 300, { from_account_id: 'A', to_account_id: 'B' })]
  const s = M.monthSummary(rows as any, '2026-12')
  assert.equal(s.income, 0); assert.equal(s.expense, 0); assert.equal(s.transfers, 300)
  assert.equal(M.accountBalance(rows as any, rows[0] as any), 700)
  assert.equal(M.accountBalance(rows as any, rows[1] as any), 300)
})
t('fechamento: compra no dia do fechamento vai para a próxima fatura', () => {
  assert.equal(M.invoiceFor(iso('2026-12-02'), card), '2026-12')
  assert.equal(M.invoiceFor(iso('2026-12-03'), card), '2027-01')
  assert.equal(M.invoiceFor(iso('2026-12-27'), card2), '2027-01')
  assert.equal(M.invoiceFor(iso('2026-12-28'), card2), '2027-02')
})
t('compra no cartão grava a fatura na hora e não muda se trocar o fechamento', () => {
  const rows: any[] = [acc('A', 500), card]
  const r = M.draftToRow({ kind: 'expense', amount: 100, title: 'Mercado', category: 'Mercado', card_id: 'cc', installments: 1, counterpart: 'Atacadão', day: '2026-12-05', period: 'tarde' }, rows)
  assert.equal(r.data.invoice, '2027-01')
  const moved = { ...card, data: { ...card.data, closing_day: 10 } }
  const invs = M.cardInvoices([...rows, { id: 'x', ...r }], moved as any, TODAY)
  assert.equal(invs.find((i) => i.key === '2027-01')!.total, 100)
  assert.equal(M.accountBalance([...rows, { id: 'x', ...r }], rows[0]), 500, 'compra no cartão não mexe no saldo')
})
t('parcelado: 1ª na fatura da compra, centavos na 1ª, uma parcela por mês no resumo', () => {
  const p = row('expense', 100, { card_id: 'cc', installments: 3, category: 'Compras', invoice: '2026-12' }, '2026-12-01')
  const invs = M.cardInvoices([card, p] as any, card, TODAY)
  assert.deepEqual(invs.map((i) => [i.key, i.total]), [['2026-12', 33.34], ['2027-01', 33.33], ['2027-02', 33.33]])
  assert.equal(M.monthSummary([p] as any, '2026-12').expense, 33.34)
  assert.equal(M.monthSummary([p] as any, '2027-02').expense, 33.33)
  assert.equal(M.cardUsed([card, p] as any, card), 100)
})
t('pagamento de fatura: tira do saldo, não é gasto; pagar a mais vira crédito', () => {
  const p = row('expense', 200, { card_id: 'cc', installments: 1, category: 'Compras', invoice: '2026-12' }, '2026-11-20')
  const q = row('expense', 50, { card_id: 'cc', installments: 1, category: 'Compras', invoice: '2027-01' }, '2026-12-05')
  const pay = row('invoice_payment', 230, { card_id: 'cc', account_id: 'A', invoice: '2026-12' }, '2026-12-09')
  const rows = [acc('A', 1000), card, p, q, pay] as any[]
  const invs = M.cardInvoices(rows, card, TODAY)
  const dez = invs.find((i) => i.key === '2026-12')!, jan = invs.find((i) => i.key === '2027-01')!
  assert.equal(dez.status, 'paga'); assert.equal(jan.credit, 30); assert.equal(jan.remaining, 20)
  assert.equal(M.accountBalance(rows, rows[0]), 770)
  assert.equal(M.monthSummary(rows, '2026-12').expense, 50)
})
t('fatura vencida e fechada', () => {
  const p = row('expense', 80, { card_id: 'cc', installments: 1, category: 'Compras', invoice: '2026-12' }, '2026-11-20')
  assert.equal(M.cardInvoices([card, p] as any, card, '2026-12-08').find((i) => i.key === '2026-12')!.status, 'fechada')
  assert.equal(M.cardInvoices([card, p] as any, card, TODAY).find((i) => i.key === '2026-12')!.status, 'vencida')
})
t('estorno: abate fatura e gasto, não é entrada', () => {
  const p = row('expense', 100, { card_id: 'cc', installments: 1, category: 'Compras', invoice: '2027-01' }, '2026-12-05')
  const e = row('refund', 40, { card_id: 'cc', category: 'Compras', invoice: '2027-01' }, '2026-12-08')
  const s = M.monthSummary([p, e] as any, '2026-12')
  assert.equal(s.income, 0); assert.equal(s.expense, 60); assert.equal(s.byCat['Compras'], 60)
  assert.equal(M.cardInvoices([card, p, e] as any, card, TODAY).find((i) => i.key === '2027-01')!.total, 60)
  const ea = row('refund', 10, { account_id: 'A', category: 'Compras' })
  assert.equal(M.accountBalance([acc('A', 0), ea] as any, acc('A', 0) as any), 10)
})
t('campos obrigatórios', () => {
  const miss = M.missingFields({ kind: 'expense', amount: 10, day: '2026-12-14' }, [], TODAY)
  for (const w of ['o que foi', 'categoria', 'conta ou cartão', 'onde/para quem', 'turno']) assert.ok(miss.some((m) => m.includes(w)), w)
  assert.deepEqual(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', card_id: 'cc', installments: 1, counterpart: 'Não sei', day: TODAY }, [], TODAY), [])
  assert.ok(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', account_id: 'A', counterpart: 'y', day: TODAY }, [acc('A') as any], TODAY).some((m) => m.includes('como pagou')))
  assert.deepEqual(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', account_id: 'W', counterpart: 'y', day: TODAY }, [acc('W', 0, 'Carteira') as any], TODAY), [], 'carteira = dinheiro')
  assert.ok(M.missingFields({ kind: 'income', amount: 10, title: 'x', category: 'Outros', card_id: 'cc', counterpart: 'y', day: TODAY }, [], TODAY).some((m) => m.includes('cartão')))
  assert.deepEqual(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', card_id: 'cc', counterpart: 'y', day: '2027-03-20' }, [], TODAY), [], 'cartão aceita data futura sem turno nem parcelas')
  assert.deepEqual(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', account_id: 'W', counterpart: 'y', day: '2026-12-20' }, [acc('W', 0, 'Carteira') as any], TODAY), [], 'conta aceita futuro (agendado)')
  assert.ok(M.missingFields({ kind: 'expense', amount: 10, title: 'x', category: 'Outros', card_id: 'cc', installments: 3, counterpart: 'y', day: '2027-03-20' }, [], TODAY).some((m) => m.includes('parcelas = 1')))
  assert.ok(M.missingFields({ kind: 'transfer', amount: 10, from_account_id: 'A', to_account_id: 'A', day: TODAY }, [], TODAY).some((m) => m.includes('mesma')))
})
t('turnos e hora', () => {
  const w = M.whenOf('2026-12-10', 'noite')
  assert.equal(M.brt(w.iso).h, 21); assert.equal(w.period, 'noite'); assert.equal(w.time, undefined)
  const x = M.whenOf('2026-12-10', undefined, '07:45')
  assert.equal(M.brt(x.iso).h, 7); assert.equal(x.period, 'manha'); assert.equal(x.time, '07:45')
  assert.equal(M.dayOf(M.whenOf('2026-12-10', 'madrugada').iso), '2026-12-10')
})
t('prévia: fatura fechada, limite, duplicado, não sei', () => {
  const rows: any[] = [acc('A', 50), card, row('expense', 900, { card_id: 'cc', installments: 1, category: 'Compras', invoice: '2027-01', counterpart: 'Loja' }, '2026-12-05')]
  const r = M.draftToRow({ kind: 'expense', amount: 200, title: 'TV', category: 'Compras', card_id: 'cc', installments: 1, counterpart: 'Não sei', day: '2026-12-01', period: 'tarde' }, rows)
  assert.equal(r.data.invoice, '2026-12')
  const a = M.analyze(rows, r, undefined, TODAY)
  assert.ok(a.warnings.some((w) => w.includes('já fechou')), 'fechou')
  assert.ok(a.warnings.some((w) => w.includes('limite')), 'limite')
  assert.ok(a.warnings.some((w) => w.includes('Não sei')), 'nao sei')
  const r2 = M.draftToRow({ kind: 'expense', amount: 60, title: 'x', category: 'Mercado', account_id: 'A', method: 'Pix', counterpart: 'y', day: TODAY }, rows)
  const b = M.analyze(rows, r2, undefined, TODAY)
  assert.ok(b.warnings.some((w) => w.includes('negativo')), 'negativo')
  const dup = M.analyze([...rows, { id: 'd', ...r2 }], r2, undefined, TODAY)
  assert.ok(dup.warnings.some((w) => w.includes('repetido')), 'dup')
  const t1 = M.analyze(rows, M.draftToRow({ kind: 'transfer', amount: 10, from_account_id: 'A', to_account_id: 'A', day: TODAY }, rows), undefined, TODAY)
  assert.ok(t1.effects.some((e) => e.includes('Não conta como entrada')))
})
t('pendências e orçamento', () => {
  const rows: any[] = [acc('A', -10), card, row('expense', 300, { card_id: 'cc', installments: 1, category: 'Lazer', invoice: '2026-12', counterpart: 'Não sei' }, '2026-11-25'),
    { id: 'b', kind: 'budget', title: null, amount: null, data: { category: 'Lazer', limit: 200 }, occurred_at: iso('2026-12-01') }]
  const rec = [{ id: 'n', app: 'subscriptions', kind: 'item', title: 'Netflix', amount: 44.9, data: { day: 12, cycle: 'mensal', card_id: 'cc', active: true }, occurred_at: iso('2026-01-01') }]
  const p = M.pendings(rows, rec as any, TODAY).map((x) => x.type)
  for (const k of ['fatura', 'cobranca', 'negativo', 'quem']) assert.ok(p.includes(k as any), k)
  assert.equal(M.budgetStatus([...rows, row('expense', 250, { account_id: 'A', category: 'Lazer' })], '2026-12')[0].level, 'estourou')
  const sk = { ...rec[0], data: { ...rec[0].data, skipped: ['2026-12'] } }
  assert.equal(M.recurringState(sk as any, rows, '2026-12', TODAY).state, 'nao_cobrado')
})
t('visão geral: livre de verdade e previsão', () => {
  const rows: any[] = [acc('A', 1000), card, row('expense', 300, { card_id: 'cc', installments: 3, category: 'Compras', invoice: '2026-12' }, '2026-11-25')]
  const rec = [{ id: 'f', app: 'fixed', kind: 'item', title: 'Aluguel', amount: 400, data: { day: 20, cycle: 'mensal', account_id: 'A', active: true }, occurred_at: iso('2026-01-01') }]
  const o = M.overview(rows, rec as any, TODAY)
  assert.equal(o.owed, 200); assert.equal(o.future, 100); assert.equal(o.free, 800)
  assert.equal(o.forecast.end, 1000 - 100 - 400)
})
t('data futura e fatura escolhida no cartão', () => {
  const rows: any[] = [card]
  const f = M.draftToRow({ kind: 'expense', amount: 850, title: 'Fatura', category: 'Outros', card_id: 'cc', counterpart: 'Nubank', day: '2027-03-03' }, rows)
  assert.equal(f.data.invoice, '2027-04', 'no dia do fechamento vai para a próxima'); assert.equal(f.data.installments, 1); assert.equal(f.data.scheduled, true)
  const g = M.draftToRow({ kind: 'expense', amount: 700, title: 'Fatura', category: 'Outros', card_id: 'cc', counterpart: 'Nubank', day: '2027-03-02', invoice: '2027-05' }, rows)
  assert.equal(g.data.invoice, '2027-05', 'fatura escolhida ganha')
  const saved = { id: 'x1', ...f } as any
  assert.equal(M.findDuplicates([card, saved] as any, M.draftToRow({ kind: 'expense', amount: 850, title: 'Fatura', category: 'Outros', card_id: 'cc', counterpart: 'Nubank', day: '2027-04-10' }, rows)).length, 0, 'outra fatura não é repetido')
  const same = M.draftToRow({ kind: 'expense', amount: 850, title: 'Fatura', category: 'Outros', card_id: 'cc', counterpart: 'Nubank', day: '2027-03-20' }, rows)
  assert.equal(M.findDuplicates([card, saved] as any, same).length, 1, 'mesmo valor na mesma fatura avisa')
  assert.equal(M.cardInvoices([card, saved] as any, card, TODAY).find((i) => i.key === '2027-04')!.total, 850)
})
t('extrato: parcelas no mês certo, estorno abate gasto, transferência não conta', () => {
  const p = row('expense', 90, { card_id: 'cc', installments: 3, category: 'Compras' }, '2026-10-31')
  const inc = row('income', 1000, { account_id: 'A', category: 'Salário' }, '2026-12-05')
  const ref = row('refund', 20, { card_id: 'cc', category: 'Compras' }, '2026-12-06')
  const tr = row('transfer', 300, { from_account_id: 'A', to_account_id: 'B' }, '2026-12-07')
  const old = row('expense', 50, { account_id: 'A', category: 'Mercado' }, '2026-11-30')
  const lines = M.statement([p, inc, ref, tr, old] as any, '2026-12-01', '2026-12-31')
  assert.deepEqual(lines.map((l) => [l.row.kind, l.day, l.index]), [['transfer', '2026-12-07', 1], ['refund', '2026-12-06', 1], ['income', '2026-12-05', 1], ['expense', '2026-12-31', 3]].sort((a, b) => String(b[1]).localeCompare(String(a[1]))))
  const tot = M.statementTotals(lines)
  assert.equal(tot.income, 1000); assert.equal(tot.expense, 10); assert.equal(tot.balance, 990)
  assert.equal(M.statement([p] as any, '2026-11-30', '2026-11-30')[0].index, 2, 'parcela de 31/10 cai em 30/11')
  assert.equal(M.statementTotals(M.statement([p, old] as any, '2026-11-01', '2026-11-30')).expense, M.monthSummary([p, old] as any, '2026-11').expense)
})
t('assinatura em dólar: cobrança automática no dia com a cotação, uma vez por mês', () => {
  const santander = { id: 'cs', kind: 'card', title: 'Cartão Santander', amount: null, data: { closing_day: 24, due_day: 31 }, occurred_at: iso('2026-01-01') }
  const it = { id: 'claude', kind: 'item', app: 'subscriptions', title: 'Claude', amount: 20, occurred_at: iso('2026-12-01'),
    data: { currency: 'USD', auto: true, auto_since: '2026-12-01', category: 'Apps / Software', cycle: 'mensal', day: 15, card_id: 'cs', active: true, fx_rate: 5.5 } } as any
  const rows: any[] = [santander]
  assert.equal(M.autoChargeRow(it, 'subscriptions', rows, 5.79, '2026-12-14'), null, 'antes do dia não cobra')
  const r = M.autoChargeRow(it, 'subscriptions', rows, 5.79, '2026-12-15')!
  assert.equal(r.amount, 115.8); assert.equal(r.data.card_id, 'cs'); assert.equal(r.data.invoice, '2026-12'); assert.equal(r.data.fx.rate, 5.79)
  assert.equal(r.data.category, 'Assinaturas'); assert.equal(r.data.ref_month, '2026-12')
  const saved = { ...r, id: 'x1' }
  assert.equal(M.autoChargeRow(it, 'subscriptions', [santander, saved] as any, 5.8, '2026-12-16'), null, 'um por mês')
  assert.equal(M.autoChargeRow(it, 'subscriptions', rows, undefined, '2026-12-15'), null, 'sem cotação não lança')
  assert.equal(M.itemBRL({ ...it, data: { ...it.data, iof: true } }, 5), 103.5)
  assert.equal(M.itemBRL(it), 110, 'usa a última cotação guardada')
  assert.equal(M.autoChargeRow({ ...it, data: { ...it.data, auto_since: '2026-12-16' } }, 'subscriptions', rows, 5.79, '2026-12-20'), null, 'não cobra mês que venceu antes de ligar')
  assert.equal(M.pendings(rows, [it], '2026-12-15').filter((p) => p.type === 'cobranca').length, 0, 'automático não vira pendência no dia')
})
t('administrador: completa o que falta e agendado só mexe no saldo no dia', () => {
  const rows: any[] = [acc('A', 100), card]
  const { draft, filled } = M.fillDefaults({ kind: 'expense', amount: 400, account_id: 'A' }, rows, TODAY)
  assert.deepEqual(M.missingFields(draft, rows, TODAY), [])
  assert.equal(draft.method, 'Pix'); assert.equal(draft.counterpart, M.UNKNOWN); assert.equal(draft.category, 'Outros'); assert.equal(draft.period, 'agora')
  assert.ok(filled.some((f) => f.startsWith('forma')))
  const past = M.fillDefaults({ kind: 'expense', amount: 6, title: 'x', category: 'Outros', card_id: 'cc', counterpart: 'y', day: '2026-12-09' }, rows, TODAY).draft
  assert.equal(past.installments, 1); assert.equal(past.period, 'nao_lembro')
  assert.deepEqual(M.missingFields(past, rows, TODAY), [])
  const sched = M.draftToRow({ kind: 'expense', amount: 50, title: 'x', category: 'Outros', account_id: 'A', method: 'Pix', counterpart: 'y', day: '2099-01-10', period: 'nao_lembro' }, rows)
  assert.equal(sched.data.scheduled, true)
  assert.equal(M.accountBalance([...rows, { ...sched, id: 's1' }] as any, rows[0]), 100, 'agendado não mexe no saldo antes do dia')
})
console.log(`${ok} testes passaram`)
