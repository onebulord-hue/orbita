// Ferramentas MCP de Finanças, Assinaturas e Gastos fixos — mesmas regras do app (../_shared/money.ts).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  EXPENSE_METHODS, INCOME_METHODS, UNKNOWN, accountBalance, addDays, addMonths, analyze, budgetStatus, cardAvailable, cardInvoices, cardUsed, dayOf,
  draftToRow, findByName, invoiceDates, invoiceOf, missingFields, monthName, monthOf, monthSummary, nextCharge, openInvoiceKey, overview,
  pendings, r2, recurringState, todayBRT, whenLabel, FIN_CAT, isUSD, itemBRL, itemMonthlyBRL, type Card, type Draft, type Invoice, type Row,
} from '../_shared/money.ts'
import { usdRate } from '../_shared/fx.ts'

const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
const N = (description: string) => ({ type: 'number', description })
const B = (description: string) => ({ type: 'boolean', description })
const BANKS = 'Nubank, Inter, Santander, Mercado Pago, Itaú, Bradesco, Caixa, Banco do Brasil, C6 Bank, PicPay, PagBank, Neon, Will Bank, Sicredi, Carteira, Outro'
const EXP_CATS = 'Alimentação, Mercado, Transporte, Moradia, Contas, Saúde, Lazer, Compras, Educação, Assinaturas, Juros e tarifas, Outros'
const INC_CATS = 'Salário, Freela, Vendas, Investimentos, Presente, Outros'
const SUB_CATS = 'Streaming, Música, Celular / Internet, Apps / Software, Nuvem, Jogos, Academia, Educação, Clube / Delivery, Outros'
const FIX_CATS = 'Moradia, Energia, Água, Gás, Internet / TV, Transporte, Educação, Saúde, Seguros, Empréstimo / Financiamento, Impostos, Outros'
const WHEN = {
  data: S('Dia: "hoje", "ontem", "anteontem" ou YYYY-MM-DD (ano-mês-dia). Só compra no CARTÃO DE CRÉDITO pode ter data futura: ela cai na fatura certa pelo dia de fechamento do cartão e vale só para aquela fatura, com 1 parcela.'),
  turno: S('"agora" (só para hoje, acabou de acontecer), "madrugada" (0-6h), "manha" (6-12h), "tarde" (12-18h), "noite" (18-24h) ou "nao_lembro". Se o usuário não disse e não foi agora, PERGUNTE (dia passado). Data futura não precisa de turno.', { enum: ['agora', 'madrugada', 'manha', 'tarde', 'noite', 'nao_lembro'] }),
  hora: S('Hora exata HH:MM, se o usuário souber (opcional)'),
}
const REC = { tipo: S('assinatura (streaming, plano de celular como TIM, apps) ou gasto_fixo (aluguel, luz, água, financiamento…)', { enum: ['assinatura', 'gasto_fixo'] }) }
const LANC = {
  valor: N('Valor TOTAL em reais (no parcelado, o total da compra). Positivo.'),
  descricao: S('O que foi comprado/pago, ou o que é a entrada. Ex.: "Almoço", "Gasolina", "Salário de dezembro".'),
  categoria: S(`Gasto e estorno: ${EXP_CATS}. Entrada: ${INC_CATS}.`),
  conta_ou_cartao: S('Exatamente de onde saiu / para onde foi, com o nome de listar_contas_e_cartoes. Use "Cartão X" para crédito e o nome da conta para Pix/débito/boleto/dinheiro. Se o usuário só disse o banco e ele tem conta E cartão nesse banco, PERGUNTE qual.'),
  forma: S('Obrigatório quando é CONTA (não cartão; na Carteira é sempre dinheiro). Gasto: Pix, Débito, Boleto, Dinheiro. Entrada: Pix, Transferência, Depósito, Dinheiro.'),
  parcelas: N('Só no cartão: número de parcelas (1 = à vista). Obrigatório no cartão, exceto com data futura ou fatura (aí é sempre 1).'),
  fatura: S('Só compra no cartão: YYYY-MM do VENCIMENTO da fatura onde o valor entra exato, numa parcela só (ex.: lançar o valor de cada fatura mês a mês sem parcelar). Sem data, usa um dia dentro do ciclo dessa fatura.'),
  quem: S('Gasto: onde comprou / para quem pagou. Entrada: quem mandou. Estorno: quem devolveu. Se o usuário não souber, use "Não sei" (vira pendência). PERGUNTE se ele não disse.'),
  ...WHEN,
  confirmar_repetido: B('Só true depois que o usuário confirmar que NÃO é repetido, quando o servidor avisar que parece repetido.'),
}

export const FIN_TOOLS = [
  {
    name: 'registrar_transacao',
    description: 'Registra um GASTO (despesa), uma ENTRADA (receita) ou um ESTORNO (dinheiro de uma compra que voltou). Todas as informações são obrigatórias: se faltar algo, PERGUNTE ao usuário antes (o servidor recusa e lista o que falta). Compra no cartão entra na hora na fatura certa. No cartão de crédito dá para lançar compra ou fatura FUTURA: use data futura (cai na fatura pelo dia de fechamento) ou fatura=AAAA-MM com o valor exato daquela fatura; vale só para aquela fatura, com 1 parcela. Para dinheiro entre contas do próprio usuário use transferir_entre_contas (não é entrada nem gasto). Depois de salvar, conte ao usuário os "efeitos" e os "avisos".',
    inputSchema: { type: 'object', properties: { tipo: S('despesa, receita ou estorno', { enum: ['despesa', 'receita', 'estorno'] }), ...LANC }, required: ['tipo', 'valor', 'descricao', 'categoria', 'conta_ou_cartao', 'quem'] },
  },
  {
    name: 'transferir_entre_contas',
    description: 'Dinheiro entre duas contas DO PRÓPRIO usuário (ex.: Nubank → Inter, saque para a Carteira). Não conta como entrada nem como gasto do mês.',
    inputSchema: { type: 'object', properties: { valor: N('Valor'), de: S('Conta de origem'), para: S('Conta de destino'), ...WHEN, confirmar_repetido: LANC.confirmar_repetido }, required: ['valor', 'de', 'para', 'data', 'turno'] },
  },
  {
    name: 'editar_lancamento',
    description: 'Corrige ou completa um lançamento de Finanças (ex.: preencher o "Não sei" de uma pendência, trocar o cartão, a data ou o valor). Passe só o que muda. Também move uma compra de cartão para a fatura anterior/próxima.',
    inputSchema: { type: 'object', properties: { id: S('id do lançamento (de listar_lancamentos ou pendencias)'), ...LANC, mover_fatura: S('anterior ou proxima', { enum: ['anterior', 'proxima'] }) }, required: ['id'] },
  },
  {
    name: 'listar_lancamentos',
    description: 'Lista lançamentos de Finanças com id (para editar ou apagar). Filtros opcionais.',
    inputSchema: { type: 'object', properties: { mes: S('YYYY-MM (padrão: mês atual)'), conta_ou_cartao: S('Filtrar por conta/cartão'), categoria: S('Filtrar por categoria'), busca: S('Texto na descrição ou em quem'), limite: N('Máximo (padrão 40)') } },
  },
  {
    name: 'listar_contas_e_cartoes',
    description: 'Contas com saldo, cartões com fatura aberta, faturas a pagar, limite livre, "livre de verdade" e previsão do fim do mês. Chame antes de registrar para usar os nomes certos.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pendencias',
    description: 'O que precisa de atenção: faturas a pagar, cobranças do dia ("a cobrança já saiu?"), contas negativas, lançamentos com "Não sei" e limites estourados. Use para lembrar o usuário e resolver uma a uma.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'cadastrar_conta',
    description: `Cadastra uma conta/carteira. Bancos: ${BANKS}.`,
    inputSchema: { type: 'object', properties: { nome: S('Ex.: "Nubank", "Inter PJ", "Carteira"'), banco: S(`Um de: ${BANKS}`), saldo_atual: N('Saldo de hoje, como está no app do banco (pode ser 0 ou negativo)') }, required: ['nome', 'banco', 'saldo_atual'] },
  },
  {
    name: 'cadastrar_cartao',
    description: 'Cadastra um cartão de crédito.',
    inputSchema: { type: 'object', properties: {
      nome: S('Ex.: "Cartão Nubank"'), banco: S(`Um de: ${BANKS}`), dia_fechamento: N('Dia em que a fatura fecha'), dia_vencimento: N('Dia em que a fatura vence'),
      limite: N('Limite total (opcional)'), conta_pagamento: S('Conta que paga a fatura'),
    }, required: ['nome', 'banco', 'dia_fechamento', 'dia_vencimento', 'conta_pagamento'] },
  },
  {
    name: 'ajustar_saldo',
    description: 'Corrige o saldo de uma conta para o valor real do app do banco (cria um ajuste com a diferença; não conta como entrada nem gasto).',
    inputSchema: { type: 'object', properties: { conta: S('Nome da conta'), saldo_real: N('Saldo correto agora') }, required: ['conta', 'saldo_real'] },
  },
  {
    name: 'ver_fatura',
    description: 'Fatura de um cartão num mês (mês do VENCIMENTO): compras, parcelas, estornos, total, pago, crédito, status.',
    inputSchema: { type: 'object', properties: { cartao: S('Nome do cartão'), mes: S('YYYY-MM do vencimento (padrão: a aberta)') }, required: ['cartao'] },
  },
  {
    name: 'pagar_fatura',
    description: 'Registra o pagamento (total, parcial ou a mais) de uma fatura, saindo de uma conta. Não é gasto (os gastos foram as compras). Pagar a mais vira crédito na próxima.',
    inputSchema: { type: 'object', properties: {
      cartao: S('Nome do cartão'), conta: S('Conta de onde saiu (padrão: a conta de pagamento do cartão)'),
      valor: N('Valor pago (padrão: o que falta)'), mes: S('YYYY-MM do vencimento (padrão: a mais antiga em aberto)'),
    }, required: ['cartao'] },
  },
  {
    name: 'resumo_financeiro',
    description: 'Resumo do mês: entrou (só dinheiro novo), saiu (compras − estornos), sobrou, por categoria, por conta/cartão, limites, saldos, livre de verdade e previsão.',
    inputSchema: { type: 'object', properties: { mes: S('YYYY-MM (padrão: mês atual)') } },
  },
  {
    name: 'definir_limite',
    description: `Define o limite de gasto mensal de uma categoria (0 remove). Categorias: ${EXP_CATS}.`,
    inputSchema: { type: 'object', properties: { categoria: S('Categoria'), valor: N('Limite por mês em reais (0 para remover)') }, required: ['categoria', 'valor'] },
  },
  {
    name: 'cadastrar_recorrente',
    description: `Cadastra uma assinatura ou um gasto fixo. Tudo obrigatório. Categorias de assinatura: ${SUB_CATS}. De gasto fixo: ${FIX_CATS}.`,
    inputSchema: { type: 'object', properties: {
      ...REC, nome: S('Ex.: Netflix, Plano TIM, Aluguel'), valor: N('Valor por cobrança'), categoria: S('Uma das categorias'),
      ciclo: S('mensal ou anual', { enum: ['mensal', 'anual'] }), dia: N('Dia da cobrança/vencimento'), mes: N('Mês (1-12), se for anual'),
      cobrado_em: S('Cartão ou conta onde é cobrado'),
      moeda: S('BRL (padrão) ou USD, para assinaturas cobradas em dólar (ex.: Claude US$ 20). Em USD o valor é em dólar.', { enum: ['BRL', 'USD'] }),
      automatico: B('true = no dia da cobrança o Órbita lança o gasto sozinho no cartão/conta (em USD, com a cotação do dólar do dia). Padrão: false.'),
      iof: B('Só para USD: somar IOF de compra internacional (3,5%) ao valor em reais. Padrão: false.'),
    }, required: ['tipo', 'nome', 'valor', 'categoria', 'ciclo', 'dia', 'cobrado_em'] },
  },
  {
    name: 'listar_recorrentes',
    description: 'Assinaturas ou gastos fixos com valor (em dólar: valor em US$ e em reais pela cotação de hoje), se é automático, onde é cobrado, situação no mês (pago, atrasado, vence hoje, não cobrado), próxima cobrança e totais.',
    inputSchema: { type: 'object', properties: { ...REC, incluir_cancelados: { type: 'boolean' } }, required: ['tipo'] },
  },
  {
    name: 'confirmar_cobranca',
    description: 'Responde "a cobrança já saiu?" de uma assinatura/gasto fixo neste mês. "pago" lança o gasto em Finanças (no cartão entra na fatura); "nao_cobrado" marca que não houve cobrança este mês. Um pagamento por mês por item.',
    inputSchema: { type: 'object', properties: {
      ...REC, nome: S('Nome do item'), situacao: S('pago ou nao_cobrado', { enum: ['pago', 'nao_cobrado'] }),
      valor: N('Valor real cobrado (padrão: o cadastrado; em luz/água pergunte o valor real)'), pago_com: S('Conta/cartão (padrão: o cadastrado)'),
      forma: LANC.forma, data: S('Dia da cobrança (padrão: dia do vencimento, ou hoje)'),
    }, required: ['tipo', 'nome', 'situacao'] },
  },
  {
    name: 'alterar_recorrente',
    description: 'Altera, cancela/pausa (ativo=false) ou reativa uma assinatura/gasto fixo.',
    inputSchema: { type: 'object', properties: {
      ...REC, nome: S('Nome atual'), ativo: { type: 'boolean' }, novo_valor: N('Novo valor (na moeda do item)'), novo_dia: N('Novo dia'), cobrado_em: S('Novo cartão/conta'), novo_nome: S('Novo nome'),
      moeda: S('BRL (padrão) ou USD, para assinaturas cobradas em dólar (ex.: Claude US$ 20). Em USD o valor é em dólar.', { enum: ['BRL', 'USD'] }),
      automatico: B('true = no dia da cobrança o Órbita lança o gasto sozinho no cartão/conta (em USD, com a cotação do dólar do dia). Padrão: false.'),
      iof: B('Só para USD: somar IOF de compra internacional (3,5%) ao valor em reais. Padrão: false.'),
    }, required: ['tipo', 'nome'] },
  },
]

/** erro que o Claude deve transformar em pergunta ao usuário */
class Ask extends Error {}
const norm = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

function parseDay(v?: string) {
  if (!v) return undefined
  const t = norm(String(v)), today = todayBRT()
  if (t === 'hoje') return today
  if (t === 'ontem') return addDays(today, -1)
  if (t === 'anteontem') return addDays(today, -2)
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/)
  if (m) { const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4); return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }
  throw new Ask(`Data "${v}" não entendida. Use hoje, ontem, anteontem ou AAAA-MM-DD.`)
}
function parseInvoice(v?: string) {
  if (!v) return undefined
  const t = String(v).trim()
  const a = t.match(/^(\d{4})-(\d{1,2})$/), b = t.match(/^(\d{1,2})\/(\d{4})$/)
  const [y, m] = a ? [a[1], a[2]] : b ? [b[2], b[1]] : []
  if (!y || Number(m) < 1 || Number(m) > 12) throw new Ask(`Fatura "${v}" não entendida. Use AAAA-MM do mês do vencimento (ex.: 2027-03).`)
  return `${y}-${m.padStart(2, '0')}`
}
function parsePeriod(v?: string) {
  if (!v) return undefined
  const t = norm(String(v)).replace(/\s+/g, '_')
  const map: Record<string, string> = { agora: 'agora', madrugada: 'madrugada', manha: 'manha', tarde: 'tarde', noite: 'noite', nao_lembro: 'nao_lembro', nao_sei: 'nao_lembro' }
  if (!map[t]) throw new Ask(`Turno "${v}" inválido. Use agora, madrugada, manha, tarde, noite ou nao_lembro.`)
  return map[t]
}
function parseMethod(v: string | undefined, kind: string) {
  if (!v) return undefined
  const list = kind === 'income' ? INCOME_METHODS : EXPENSE_METHODS
  return list.find((m) => norm(m) === norm(v) || norm(m).startsWith(norm(v))) || (/ted|doc/.test(norm(v)) ? 'Transferência' : v)
}

export async function runFinance(db: SupabaseClient, user_id: string, name: string, a: any): Promise<unknown | undefined> {
  if (!FIN_TOOLS.some((t) => t.name === name)) return undefined
  try {
    return await run(db, user_id, name, a)
  } catch (e) {
    if (e instanceof Ask) throw new Error(`PERGUNTE AO USUÁRIO antes de tentar de novo: ${e.message}`)
    throw e
  }
}

async function run(db: SupabaseClient, user_id: string, name: string, a: any): Promise<unknown> {
  const load = async (app = 'finance') => {
    const { data, error } = await db.from('entries').select('*').eq('user_id', user_id).eq('app', app).order('occurred_at', { ascending: false }).limit(20000)
    if (error) throw new Error(error.message)
    return (data as Row[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) }))
  }
  const insert = async (app: string, row: Record<string, unknown>) => {
    const { data, error } = await db.from('entries').insert({ user_id, app, source: 'claude', ...row }).select().single()
    if (error) throw new Error(error.message)
    return data as Row
  }
  const update = async (id: string, patch: Record<string, unknown>) => {
    const { data, error } = await db.from('entries').update(patch).eq('id', id).eq('user_id', user_id).select().single()
    if (error) throw new Error(error.message)
    return data as Row
  }
  const rows = await load()
  const recItems = async () => [...(await load('subscriptions')), ...(await load('fixed'))].filter((r) => r.kind === 'item')
  const accounts = rows.filter((r) => r.kind === 'account' && !r.data?.archived)
  const cards = rows.filter((r) => r.kind === 'card' && !r.data?.archived) as Card[]
  const names = () => `Contas: ${accounts.map((x) => x.title).join(', ') || 'nenhuma cadastrada'}. Cartões: ${cards.map((x) => x.title).join(', ') || 'nenhum cadastrado'}.`
  const title = (id?: string) => rows.find((r) => r.id === id)?.title || null
  const wallet = () => accounts.find((r) => r.data?.bank === 'Carteira')
  const needAccount = (n?: string) => {
    const x = findByName(accounts, n) || (n && /dinheiro|especie/.test(norm(n)) ? wallet() : undefined)
    if (!x) throw new Ask(`Conta "${n}" não encontrada. ${names()}`)
    return x
  }
  const needCard = (n?: string) => { const x = findByName(cards, n); if (!x) throw new Ask(`Cartão "${n}" não encontrado. ${names()}`); return x }
  /** Regra: "Nubank" com conta E cartão Nubank é ambíguo → perguntar. */
  const resolve = (n: string, allowCards = true): { account_id?: string; card_id?: string } => {
    const t = norm(n)
    const wantsCard = /cartao|credito/.test(t), wantsAcct = /\bconta\b|debito|pix|carteira|dinheiro|boleto/.test(t)
    const c = allowCards && !wantsAcct ? findByName(cards, n) : undefined
    const ac = !wantsCard ? findByName(accounts, n) || (/dinheiro|especie/.test(t) ? wallet() : undefined) : undefined
    if (c && ac) throw new Ask(`"${n}" pode ser a CONTA ${ac.title} (Pix/débito) ou o ${c.title} (crédito). Pergunte qual foi e use conta_ou_cartao "${ac.title}" ou "${c.title}".`)
    if (c) return { card_id: c.id }
    if (ac) return { account_id: ac.id }
    throw new Ask(`"${n}" não encontrado. ${names()} Se for uma conta ou cartão novo, cadastre antes (cadastrar_conta / cadastrar_cartao).`)
  }
  const invoiceView = (inv: Invoice) => ({ mes_vencimento: inv.key, nome: monthName(inv.key), fecha: inv.closes, vence: inv.due, status: inv.status, total: inv.total, pago: inv.paid, credito_anterior: inv.credit || undefined, falta: inv.remaining })
  const brief = (r: Row) => ({
    id: r.id, tipo: ({ expense: 'gasto', income: 'entrada', refund: 'estorno', transfer: 'transferência', invoice_payment: 'pagamento de fatura', adjust: 'ajuste' } as Record<string, string>)[r.kind] || r.kind,
    quando: whenLabel(r), data: dayOf(r.occurred_at), valor: Number(r.amount), descricao: r.title, categoria: r.data?.category, quem: r.data?.counterpart,
    conta_ou_cartao: title(r.data?.card_id || r.data?.account_id) || undefined, forma: r.data?.method, parcelas: r.data?.installments > 1 ? r.data.installments : undefined,
    fatura: r.data?.card_id && r.kind !== 'invoice_payment' ? invoiceOf(r, rows.find((c) => c.id === r.data.card_id) as Card) : r.data?.invoice,
    de: title(r.data?.from_account_id) || undefined, para: title(r.data?.to_account_id) || undefined, registrado_por: r.source,
  })
  /** valida, checa repetido, salva e devolve os efeitos */
  const saveDraft = async (d: Draft, confirm: boolean, editId?: string, keep: Record<string, unknown> = {}) => {
    const miss = missingFields(d, rows)
    if (d.period === 'agora' && d.day && d.day !== todayBRT()) miss.push('turno ("agora" só vale para hoje)')
    if (miss.length) throw new Ask(`Faltam informações: ${miss.join('; ')}.`)
    const row = draftToRow(d, rows)
    const orig = editId ? rows.find((r) => r.id === editId) : undefined
    if (orig && !d.invoice && row.data.card_id && row.data.card_id === orig.data?.card_id && dayOf(row.occurred_at) === dayOf(orig.occurred_at) && orig.data?.invoice) row.data.invoice = orig.data.invoice
    row.data = { ...keep, ...row.data }
    const fx = analyze(rows, row, editId)
    if (fx.duplicates.length && !confirm) {
      throw new Ask(`Parece repetido: já existe ${fx.duplicates.map((x) => `"${x.title || x.data?.category}" de R$ ${x.amount} em ${whenLabel(x)}${x.data?.invoice ? ` (fatura ${x.data.invoice})` : ''}`).join(', ')}. Confirme com o usuário se é outro lançamento; se for, repita com confirmar_repetido=true.`)
    }
    const saved = editId ? await update(editId, row) : await insert('finance', row)
    return { ok: true, id: saved.id, salvo: brief(saved), efeitos: fx.effects, avisos: fx.warnings }
  }
  const draftFrom = (x: any, base: Partial<Draft> = {}): Draft => {
    const kind = (x.tipo ? ({ despesa: 'expense', gasto: 'expense', receita: 'income', entrada: 'income', estorno: 'refund' } as Record<string, any>)[norm(x.tipo)] : base.kind) || 'expense'
    const src = x.conta_ou_cartao ? resolve(String(x.conta_ou_cartao), kind !== 'income') : { account_id: base.account_id, card_id: base.card_id }
    const invoice = x.fatura !== undefined ? parseInvoice(x.fatura) : base.invoice
    let day = x.data !== undefined ? parseDay(x.data) : base.day, period = x.turno !== undefined ? parsePeriod(x.turno) : base.period
    const card = cards.find((c) => c.id === src.card_id)
    if (invoice && card && x.fatura !== undefined && x.data === undefined) {
      day = addDays(invoiceDates(invoice, card).closes, -1) // um dia dentro do ciclo dessa fatura
      if (x.turno === undefined) period = 'nao_lembro'
    }
    return {
      ...base, kind,
      amount: x.valor !== undefined ? Math.abs(Number(x.valor)) : base.amount,
      title: x.descricao ?? base.title,
      category: x.categoria ?? base.category,
      account_id: src.account_id, card_id: src.card_id,
      method: x.forma !== undefined ? parseMethod(x.forma, kind) : src.card_id ? undefined : base.method,
      installments: x.parcelas !== undefined ? Number(x.parcelas) : src.card_id ? base.installments : undefined,
      counterpart: x.quem !== undefined ? (/^n[aã]o sei$/i.test(String(x.quem).trim()) ? UNKNOWN : String(x.quem)) : base.counterpart,
      day, period, invoice,
      time: x.hora ?? (x.turno !== undefined ? undefined : base.time),
    }
  }

  switch (name) {
    case 'registrar_transacao':
      return saveDraft(draftFrom(a), !!a.confirmar_repetido)

    case 'transferir_entre_contas': {
      const de = needAccount(a.de), para = needAccount(a.para)
      return saveDraft({ kind: 'transfer', amount: Math.abs(Number(a.valor)), from_account_id: de.id, to_account_id: para.id, day: parseDay(a.data), period: parsePeriod(a.turno), time: a.hora }, !!a.confirmar_repetido)
    }

    case 'editar_lancamento': {
      const r = rows.find((x) => x.id === a.id)
      if (!r) throw new Error('Lançamento não encontrado. Use listar_lancamentos ou pendencias para pegar o id.')
      if (a.mover_fatura) {
        const c = rows.find((x) => x.id === r.data?.card_id) as Card | undefined
        if (!c || r.kind !== 'expense') throw new Error('Só compras no cartão podem mudar de fatura.')
        const k = addMonths(invoiceOf(r, c), a.mover_fatura === 'anterior' ? -1 : 1)
        await update(r.id, { data: { ...r.data, invoice: k, invoice_moved: true } })
        return { ok: true, mensagem: `Compra movida para a fatura de ${monthName(k)} do ${c.title}.` }
      }
      if (!['expense', 'income', 'refund', 'transfer'].includes(r.kind)) throw new Error('Esse tipo de registro não é editado por aqui.')
      const p = r.data || {}
      const base: Draft = {
        kind: r.kind as Draft['kind'], amount: Number(r.amount), title: r.title || undefined, category: p.category, account_id: p.account_id, card_id: p.card_id,
        method: p.method && !/cr[eé]dito/i.test(p.method) ? p.method : undefined, installments: p.installments, counterpart: p.counterpart,
        day: dayOf(r.occurred_at), period: p.period, time: p.time || (p.period ? undefined : whenLabel(r).split(' · ')[1]),
        from_account_id: p.from_account_id, to_account_id: p.to_account_id,
      }
      const keep = Object.fromEntries(['recurring_app', 'recurring_id', 'ref_month'].filter((k) => p[k] !== undefined).map((k) => [k, p[k]]))
      if (r.kind === 'transfer') {
        const d: Draft = { ...base, amount: a.valor !== undefined ? Math.abs(Number(a.valor)) : base.amount, day: a.data ? parseDay(a.data) : base.day, period: a.turno ? parsePeriod(a.turno) : base.period, time: a.hora ?? (a.turno ? undefined : base.time) }
        return saveDraft(d, true, r.id, keep)
      }
      return saveDraft(draftFrom({ ...a, tipo: undefined }, base), true, r.id, keep)
    }

    case 'listar_lancamentos': {
      const mes = a.mes || monthOf(new Date().toISOString())
      let list = rows.filter((r) => ['expense', 'income', 'refund', 'transfer', 'invoice_payment', 'adjust'].includes(r.kind) && monthOf(r.occurred_at) === mes)
      if (a.conta_ou_cartao) { const s = resolve(a.conta_ou_cartao); const id = s.card_id || s.account_id; list = list.filter((r) => [r.data?.card_id, r.data?.account_id, r.data?.from_account_id, r.data?.to_account_id].includes(id)) }
      if (a.categoria) list = list.filter((r) => norm(r.data?.category || '') === norm(a.categoria))
      if (a.busca) list = list.filter((r) => norm(`${r.title} ${r.data?.counterpart}`).includes(norm(a.busca)))
      return { mes, total: list.length, lancamentos: list.slice(0, Math.min(200, Number(a.limite) || 40)).map(brief) }
    }

    case 'listar_contas_e_cartoes': {
      const ov = overview(rows, await recItems())
      return {
        contas: accounts.map((x) => ({ nome: x.title, banco: x.data?.bank, saldo: accountBalance(rows, x) })),
        saldo_total: ov.inAccounts, deve_nos_cartoes: ov.owed, livre_de_verdade: ov.free, parcelas_futuras: ov.future,
        previsao_fim_do_mes: { faturas_que_vencem: ov.forecast.invoices, fixos_e_assinaturas_na_conta: ov.forecast.recurring, deve_sobrar: ov.forecast.end },
        cartoes: cards.map((c) => {
          const invs = cardInvoices(rows, c)
          return {
            nome: c.title, banco: c.data?.bank, fecha_dia: c.data.closing_day, vence_dia: c.data.due_day, limite: c.data.limit || null,
            limite_usado: cardUsed(rows, c), limite_livre: cardAvailable(rows, c), conta_que_paga: title(c.data.pay_account_id),
            fatura_aberta: invoiceView(invs.find((i) => i.key === openInvoiceKey(c))!),
            faturas_a_pagar: invs.filter((i) => i.status === 'fechada' || i.status === 'vencida').map(invoiceView),
          }
        }),
      }
    }

    case 'pendencias': {
      const list = pendings(rows, await recItems())
      return {
        total: list.length, pendencias: list.map((p) => ({ tipo: p.type, id: p.id, pergunta: p.title, detalhe: p.detail, valor: p.amount })),
        como_resolver: { quem: 'editar_lancamento com id e quem', origem: 'editar_lancamento com id e conta_ou_cartao (+ forma)', fatura: 'pagar_fatura', cobranca: 'confirmar_cobranca (pago ou nao_cobrado)', negativo: 'ajustar_saldo ou transferir_entre_contas', orcamento: 'só avisar o usuário' },
      }
    }

    case 'cadastrar_conta': {
      if (a.saldo_atual === undefined || a.saldo_atual === null || isNaN(Number(a.saldo_atual))) throw new Ask('Qual é o saldo de hoje dessa conta (como está no app do banco)?')
      const same = accounts.find((x) => norm(x.title || '') === norm(a.nome))
      if (same) throw new Ask(`Já existe a conta ${same.title}.`)
      const row = await insert('finance', { kind: 'account', title: a.nome, data: { bank: a.banco || a.nome, initial: Number(a.saldo_atual) } })
      return { ok: true, conta: { nome: row.title, saldo: Number(a.saldo_atual) } }
    }
    case 'cadastrar_cartao': {
      const c = Number(a.dia_fechamento), d = Number(a.dia_vencimento)
      if (!(c >= 1 && c <= 31) || !(d >= 1 && d <= 31)) throw new Ask('Quais são o dia de fechamento e o dia de vencimento da fatura (1 a 31)?')
      if (!a.conta_pagamento) throw new Ask('Qual conta paga a fatura desse cartão?')
      const pay = needAccount(a.conta_pagamento)
      const row = await insert('finance', { kind: 'card', title: a.nome, data: { bank: a.banco || String(a.nome).replace(/cart[aã]o\s*/i, ''), closing_day: c, due_day: d, limit: Number(a.limite) || null, pay_account_id: pay.id } })
      return { ok: true, cartao: row.title, regra: 'Compras no dia do fechamento ou depois vão para a fatura seguinte.' }
    }
    case 'ajustar_saldo': {
      const ac = needAccount(a.conta)
      const diff = r2(Number(a.saldo_real) - accountBalance(rows, ac))
      if (diff) await insert('finance', { kind: 'adjust', amount: diff, title: 'Ajuste de saldo', data: { account_id: ac.id } })
      return { ok: true, conta: ac.title, ajuste: diff, saldo: Number(a.saldo_real), regra: 'Ajuste não conta como entrada nem gasto.' }
    }
    case 'ver_fatura': {
      const c = needCard(a.cartao)
      const invs = cardInvoices(rows, c)
      const k = a.mes || openInvoiceKey(c)
      const inv = invs.find((i) => i.key === k)
      if (!inv) return { cartao: c.title, mes_vencimento: k, total: 0, lancamentos: [], meses_com_fatura: invs.map((i) => i.key) }
      return {
        cartao: c.title, ...invoiceView(inv),
        lancamentos: inv.items.map((p) => ({ id: p.row.id, quando: whenLabel(p.row), descricao: p.row.title, quem: p.row.data?.counterpart, categoria: p.row.data?.category, parcela: p.total > 1 ? `${p.index}/${p.total}` : undefined, valor: p.amount, estorno: p.amount < 0 || undefined })),
        meses_com_fatura: invs.map((i) => `${i.key} (${i.status})`),
      }
    }
    case 'pagar_fatura': {
      const c = needCard(a.cartao)
      const invs = cardInvoices(rows, c)
      const inv = a.mes ? invs.find((i) => i.key === a.mes) : invs.find((i) => i.status === 'vencida' || i.status === 'fechada') || invs.find((i) => i.key === openInvoiceKey(c))
      if (!inv) throw new Error('Fatura não encontrada')
      const ac = a.conta ? needAccount(a.conta) : accounts.find((x) => x.id === c.data.pay_account_id)
      if (!ac) throw new Ask(`De qual conta saiu o pagamento da fatura do ${c.title}? ${names()}`)
      const valor = Number(a.valor) || inv.remaining
      if (!valor) return { ok: false, mensagem: 'Essa fatura não tem nada a pagar.', fatura: invoiceView(inv) }
      await insert('finance', { kind: 'invoice_payment', amount: valor, title: `Fatura ${c.title}`, occurred_at: new Date().toISOString(), data: { card_id: c.id, invoice: inv.key, account_id: ac.id } })
      const after = await load()
      const list2 = cardInvoices(after, c)
      const inv2 = list2.find((i) => i.key === inv.key)!
      const next = list2.find((i) => i.key === addMonths(inv.key, 1))
      return {
        ok: true, pago: valor, fatura: monthName(inv.key), status: inv2.status, falta: inv2.remaining,
        credito_na_proxima: next?.credit || undefined, saldo_da_conta: { [ac.title!]: accountBalance(after, ac) },
        regra: 'Pagamento de fatura não conta como gasto do mês.',
      }
    }
    case 'resumo_financeiro': {
      const mes = a.mes || monthOf(new Date().toISOString())
      const s = monthSummary(rows, mes)
      const ov = overview(rows, await recItems())
      return {
        mes, entrou: s.income, saiu: s.expense, sobrou: s.balance,
        nao_contam: { transferencias_entre_contas: s.transfers, faturas_pagas: s.invoicePaid, estornos_ja_abatidos: s.refunds },
        gastos_por_categoria: s.byCat,
        gastos_por_conta_ou_cartao: Object.fromEntries(Object.entries(s.bySource).map(([k, v]) => [title(k) || 'não informado', v])),
        limites: budgetStatus(rows, mes, s).map((b) => ({ categoria: b.category, gasto: b.spent, limite: b.limit, uso: `${b.pct}%`, situacao: b.level })),
        saldos: Object.fromEntries(accounts.map((x) => [x.title, accountBalance(rows, x)])),
        livre_de_verdade: ov.free, previsao_fim_do_mes: ov.forecast.end,
      }
    }
    case 'definir_limite': {
      const cat = String(a.categoria)
      const cur = rows.find((r) => r.kind === 'budget' && norm(r.data?.category || '') === norm(cat))
      const v = Number(a.valor) || 0
      if (v <= 0) { if (cur) await db.from('entries').delete().eq('id', cur.id).eq('user_id', user_id); return { ok: true, removido: cat } }
      if (cur) await update(cur.id, { data: { category: cur.data.category, limit: v } })
      else await insert('finance', { kind: 'budget', title: `Limite ${cat}`, data: { category: cat, limit: v } })
      const b = budgetStatus(await load(), monthOf(new Date().toISOString())).find((x) => norm(x.category) === norm(cat))
      return { ok: true, categoria: cat, limite: v, ja_gasto_no_mes: b?.spent || 0, uso: `${b?.pct || 0}%` }
    }
  }

  // ----- recorrentes -----
  const app = a.tipo === 'gasto_fixo' ? 'fixed' : 'subscriptions'
  const recs = (await load(app)).filter((r) => r.kind === 'item')
  const mes = monthOf(new Date().toISOString())
  const needRec = (n: string) => { const x = findByName(recs, n); if (!x) throw new Ask(`"${n}" não encontrado. Itens: ${recs.map((r) => r.title).join(', ') || 'nenhum'}`); return x }

  switch (name) {
    case 'cadastrar_recorrente': {
      const miss = [!a.nome && 'nome', !(Number(a.valor) > 0) && 'valor', !a.categoria && 'categoria', !a.ciclo && 'ciclo (mensal/anual)', !(Number(a.dia) >= 1 && Number(a.dia) <= 31) && 'dia da cobrança', !a.cobrado_em && 'onde é cobrado (conta ou cartão)', a.ciclo === 'anual' && !a.mes && 'mês da cobrança anual'].filter(Boolean)
      if (miss.length) throw new Ask(`Faltam informações: ${miss.join('; ')}.`)
      const usd = a.moeda === 'USD'
      const fx = usd ? await usdRate() : null
      const row = await insert(app, { kind: 'item', title: a.nome, amount: Math.abs(Number(a.valor)), data: {
        category: a.categoria, cycle: a.ciclo, day: Number(a.dia), month: a.ciclo === 'anual' ? Number(a.mes) : undefined, active: true, ...resolve(a.cobrado_em),
        ...(usd ? { currency: 'USD', iof: !!a.iof, ...(fx ? { fx_rate: fx.rate, fx_day: todayBRT() } : {}) } : {}),
        ...(a.automatico ? { auto: true, auto_since: todayBRT() } : {}),
      } })
      return {
        ok: true, item: row.title, cobrado_em: title(row.data.card_id || row.data.account_id), proxima_cobranca: nextCharge(row.data.day, row.data.cycle, row.data.month),
        automatico: !!a.automatico, ...(usd ? { valor_usd: row.amount, cotacao_hoje: fx?.rate, valor_em_reais_hoje: fx ? itemBRL(row, fx.rate) : undefined, iof: !!a.iof } : {}),
      }
    }
    case 'listar_recorrentes': {
      const list = recs.filter((r) => a.incluir_cancelados || r.data?.active !== false)
      const fx = list.some(isUSD) ? await usdRate() : null
      const porFonte: Record<string, number> = {}
      for (const r of list.filter((x) => x.data?.active !== false)) { const k = title(r.data?.card_id || r.data?.account_id) || 'não informado'; porFonte[k] = r2((porFonte[k] || 0) + itemMonthlyBRL(r, fx?.rate)) }
      return {
        total_mensal_em_reais: r2(list.filter((x) => x.data?.active !== false).reduce((s, r) => s + itemMonthlyBRL(r, fx?.rate), 0)),
        cotacao_dolar_hoje: fx?.rate,
        por_cartao_ou_conta: porFonte,
        itens: list.map((r) => {
          const st = recurringState(r, rows, mes)
          return {
            nome: r.title, valor: r.amount, moeda: isUSD(r) ? 'USD' : 'BRL', valor_em_reais: itemBRL(r, fx?.rate), automatico: !!r.data?.auto, iof: isUSD(r) ? !!r.data?.iof : undefined, ciclo: r.data?.cycle, categoria: r.data?.category, dia: r.data?.day, ativo: r.data?.active !== false,
            cobrado_em: title(r.data?.card_id || r.data?.account_id), situacao_no_mes: st.state, vencimento_no_mes: st.dueThisMonth ? st.dueDate : undefined,
            proxima_cobranca: nextCharge(Number(r.data?.day) || 1, r.data?.cycle, r.data?.month), valor_pago_no_mes: st.paid ? Number(st.paid.amount) : undefined,
          }
        }),
      }
    }
    case 'confirmar_cobranca': {
      const r = needRec(a.nome)
      const st = recurringState(r, rows, mes)
      if (st.paid) return { ok: false, mensagem: `${r.title} já tem pagamento registrado este mês (R$ ${st.paid.amount}). Um por mês.` }
      if (a.situacao === 'nao_cobrado') {
        await update(r.id, { data: { ...r.data, skipped: [...new Set([...(r.data?.skipped || []), mes])] } })
        return { ok: true, mensagem: `${r.title}: marcado como não cobrado em ${monthName(mes)}.` }
      }
      const src = a.pago_com ? resolve(a.pago_com) : { account_id: r.data?.account_id, card_id: r.data?.card_id }
      const fxc = isUSD(r) && !a.valor ? await usdRate() : null
      const today = todayBRT()
      const day = a.data ? parseDay(a.data)! : st.dueDate < today ? st.dueDate : today
      return saveDraft({
        kind: 'expense', amount: Math.abs(Number(a.valor) || itemBRL(r, fxc?.rate)), title: r.title || '', category: FIN_CAT[r.data?.category] || 'Outros',
        account_id: src.account_id, card_id: src.card_id, method: parseMethod(a.forma, 'expense'), installments: 1, counterpart: r.title || '',
        day, period: day === today ? 'agora' : 'nao_lembro',
      }, true, undefined, { recurring_app: app, recurring_id: r.id, ref_month: mes, ...(fxc ? { fx: { currency: 'USD', amount: Number(r.amount), rate: fxc.rate, iof: !!r.data?.iof } } : {}) })
    }
    case 'alterar_recorrente': {
      const r = needRec(a.nome)
      const data = { ...r.data }
      if (a.ativo !== undefined) data.active = !!a.ativo
      if (a.novo_dia) data.day = Number(a.novo_dia)
      if (a.cobrado_em) { delete data.card_id; delete data.account_id; Object.assign(data, resolve(a.cobrado_em)) }
      if (a.moeda === 'USD') data.currency = 'USD'
      if (a.moeda === 'BRL') { delete data.currency; delete data.iof; delete data.fx_rate; delete data.fx_day }
      if (a.iof !== undefined && data.currency === 'USD') data.iof = !!a.iof
      if (a.automatico === true && !data.auto) { data.auto = true; data.auto_since = todayBRT() }
      if (a.automatico === false) { delete data.auto; delete data.auto_since }
      if (data.currency === 'USD' && !data.fx_rate) { const fx = await usdRate(); if (fx) { data.fx_rate = fx.rate; data.fx_day = todayBRT() } }
      const patch: Record<string, unknown> = { data }
      if (a.novo_valor) patch.amount = Number(a.novo_valor)
      if (a.novo_nome) patch.title = a.novo_nome
      await update(r.id, patch)
      return { ok: true, item: a.novo_nome || r.title, ativo: data.active !== false, moeda: data.currency || 'BRL', automatico: !!data.auto }
    }
  }
  return undefined
}
