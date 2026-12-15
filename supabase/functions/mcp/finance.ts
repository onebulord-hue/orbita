// Ferramentas MCP de Finanças, Assinaturas e Gastos fixos.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  accountBalance, addMonths, cardInvoices, cardUsed, dayOf, findByName, invoiceFor, monthOf, monthSummary, monthlyCost, nextCharge,
  type Card, type Row,
} from '../_shared/money.ts'

const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
const N = (description: string) => ({ type: 'number', description })
const BANKS = 'Nubank, Inter, Santander, Mercado Pago, Itaú, Bradesco, Caixa, Banco do Brasil, C6 Bank, PicPay, PagBank, Neon, Will Bank, Sicredi, Carteira, Outro'
const REC = { tipo: S('assinatura (streaming, planos de celular como TIM, apps) ou gasto_fixo (aluguel, luz, água, financiamento…)', { enum: ['assinatura', 'gasto_fixo'] }) }
const SUB_CATS = 'Streaming, Música, Celular / Internet, Apps / Software, Nuvem, Jogos, Academia, Educação, Clube / Delivery, Outros'
const FIX_CATS = 'Moradia, Energia, Água, Gás, Internet / TV, Transporte, Educação, Saúde, Seguros, Empréstimo / Financiamento, Impostos, Outros'
const FIN_CAT: Record<string, string> = {
  Streaming: 'Assinaturas', Música: 'Assinaturas', 'Celular / Internet': 'Contas', 'Apps / Software': 'Assinaturas', Nuvem: 'Assinaturas', Jogos: 'Lazer',
  Academia: 'Saúde', Educação: 'Educação', 'Clube / Delivery': 'Assinaturas', Moradia: 'Moradia', Energia: 'Contas', Água: 'Contas', Gás: 'Contas',
  'Internet / TV': 'Contas', Transporte: 'Transporte', Saúde: 'Saúde', Seguros: 'Contas', 'Empréstimo / Financiamento': 'Contas', Impostos: 'Contas',
}

export const FIN_TOOLS = [
  {
    name: 'registrar_transacao',
    description: 'Registra um gasto (despesa) ou uma entrada (receita) em Finanças, dizendo de onde saiu / para onde foi o dinheiro. Compras no crédito vão para a fatura do cartão certo (com parcelas). Use os nomes que aparecem em listar_contas_e_cartoes.',
    inputSchema: { type: 'object', properties: {
      tipo: S('despesa ou receita', { enum: ['despesa', 'receita'] }),
      valor: N('Valor TOTAL positivo em reais, ex.: 45.9 (no parcelado, o total da compra)'),
      categoria: S('Despesa: Alimentação, Mercado, Transporte, Moradia, Contas, Saúde, Lazer, Compras, Educação, Assinaturas, Outros. Receita: Salário, Freela, Vendas, Investimentos, Reembolso, Presente, Outros'),
      conta: S('Conta de onde saiu (pix/débito/boleto/dinheiro) ou onde entrou o dinheiro. Ex.: "Nubank", "Inter", "Carteira"'),
      cartao: S('Cartão de crédito usado na compra. Ex.: "Cartão Santander". Não use junto com conta.'),
      parcelas: N('Número de parcelas no cartão (padrão 1)'),
      forma: S('pix, débito, boleto ou dinheiro (quando não é cartão de crédito)'),
      onde: S('Onde comprou / para quem pagou (despesa) ou de quem veio o dinheiro (receita). Ex.: "iFood", "Empresa X"'),
      descricao: S('Descrição curta'),
      data: S('YYYY-MM-DD (padrão: hoje)'),
    }, required: ['tipo', 'valor', 'categoria'] },
  },
  {
    name: 'listar_contas_e_cartoes',
    description: 'Mostra todas as contas com saldo atual e todos os cartões com fatura aberta, faturas a pagar, vencimentos e limite. Use antes de registrar para saber os nomes.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'cadastrar_conta',
    description: `Cadastra uma conta/carteira onde o usuário guarda dinheiro. Bancos conhecidos: ${BANKS}.`,
    inputSchema: { type: 'object', properties: { nome: S('Ex.: "Nubank", "Inter PJ", "Carteira"'), banco: S(`Um de: ${BANKS}`), saldo_atual: N('Saldo de hoje') }, required: ['nome'] },
  },
  {
    name: 'cadastrar_cartao',
    description: 'Cadastra um cartão de crédito com dia de fechamento e de vencimento da fatura.',
    inputSchema: { type: 'object', properties: {
      nome: S('Ex.: "Cartão Nubank"'), banco: S(`Um de: ${BANKS}`), dia_fechamento: N('Dia do mês em que a fatura fecha'),
      dia_vencimento: N('Dia do mês em que a fatura vence'), limite: N('Limite total (opcional)'), conta_pagamento: S('Conta que costuma pagar a fatura (opcional)'),
    }, required: ['nome', 'dia_fechamento', 'dia_vencimento'] },
  },
  {
    name: 'transferir_entre_contas',
    description: 'Registra transferência de dinheiro entre duas contas do usuário (não é gasto).',
    inputSchema: { type: 'object', properties: { valor: N('Valor'), de: S('Conta de origem'), para: S('Conta de destino'), data: S('YYYY-MM-DD') }, required: ['valor', 'de', 'para'] },
  },
  {
    name: 'ajustar_saldo',
    description: 'Corrige o saldo de uma conta para o valor real informado pelo usuário (cria um ajuste com a diferença).',
    inputSchema: { type: 'object', properties: { conta: S('Nome da conta'), saldo_real: N('Saldo correto agora') }, required: ['conta', 'saldo_real'] },
  },
  {
    name: 'ver_fatura',
    description: 'Mostra a fatura de um cartão em um mês (mês do VENCIMENTO), com compras, parcelas, total, pago e status.',
    inputSchema: { type: 'object', properties: { cartao: S('Nome do cartão'), mes: S('YYYY-MM do vencimento (padrão: fatura aberta)') }, required: ['cartao'] },
  },
  {
    name: 'pagar_fatura',
    description: 'Registra o pagamento (total ou parcial) de uma fatura de cartão, saindo de uma conta.',
    inputSchema: { type: 'object', properties: {
      cartao: S('Nome do cartão'), conta: S('Conta usada para pagar (padrão: a cadastrada no cartão)'),
      valor: N('Valor pago (padrão: o que falta da fatura)'), mes: S('YYYY-MM do vencimento (padrão: a fatura mais antiga em aberto)'),
    }, required: ['cartao'] },
  },
  {
    name: 'resumo_financeiro',
    description: 'Resumo de um mês: entradas, gastos, saldo, por categoria, de onde saiu o dinheiro (conta/cartão), saldos das contas e faturas.',
    inputSchema: { type: 'object', properties: { mes: S('YYYY-MM (padrão: mês atual)') } },
  },
  {
    name: 'cadastrar_recorrente',
    description: `Cadastra uma assinatura ou um gasto fixo mensal/anual. Categorias de assinatura: ${SUB_CATS}. De gasto fixo: ${FIX_CATS}.`,
    inputSchema: { type: 'object', properties: {
      ...REC, nome: S('Ex.: Netflix, Plano TIM, Aluguel'), valor: N('Valor por cobrança'), categoria: S('Uma das categorias'),
      ciclo: S('mensal ou anual', { enum: ['mensal', 'anual'] }), dia: N('Dia da cobrança/vencimento'), mes: N('Mês (1-12) se for anual'),
      cobrado_em: S('Cartão ou conta onde é cobrado'),
    }, required: ['tipo', 'nome', 'valor'] },
  },
  {
    name: 'listar_recorrentes',
    description: 'Lista assinaturas ou gastos fixos com valor, onde é cobrado, próximo vencimento, se já foi pago este mês e totais por cartão/conta.',
    inputSchema: { type: 'object', properties: { ...REC, incluir_cancelados: { type: 'boolean' } }, required: ['tipo'] },
  },
  {
    name: 'pagar_recorrente',
    description: 'Marca uma assinatura/gasto fixo como pago neste mês (lança o gasto em Finanças, na conta ou fatura certa).',
    inputSchema: { type: 'object', properties: { ...REC, nome: S('Nome do item'), valor: N('Valor real pago (padrão: valor cadastrado)'), pago_com: S('Conta/cartão (padrão: o cadastrado)') }, required: ['tipo', 'nome'] },
  },
  {
    name: 'alterar_recorrente',
    description: 'Altera, cancela/pausa (ativo=false) ou reativa uma assinatura/gasto fixo.',
    inputSchema: { type: 'object', properties: {
      ...REC, nome: S('Nome atual'), ativo: { type: 'boolean' }, novo_valor: N('Novo valor'), novo_dia: N('Novo dia'), cobrado_em: S('Novo cartão/conta'), novo_nome: S('Novo nome'),
    }, required: ['tipo', 'nome'] },
  },
]

const r2 = (v: number) => Math.round(v * 100) / 100
function when(d?: string) {
  if (!d) return new Date().toISOString()
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T12:00:00-03:00`).toISOString()
  const x = new Date(d)
  return isNaN(+x) ? new Date().toISOString() : x.toISOString()
}
const METHOD: Record<string, string> = { pix: 'Pix', debito: 'Débito', débito: 'Débito', boleto: 'Boleto', dinheiro: 'Dinheiro' }

export async function runFinance(db: SupabaseClient, user_id: string, name: string, a: any): Promise<unknown | undefined> {
  if (!FIN_TOOLS.some((t) => t.name === name)) return undefined

  const load = async (app = 'finance') => {
    const { data, error } = await db.from('entries').select('*').eq('user_id', user_id).eq('app', app).order('occurred_at', { ascending: false }).limit(20000)
    if (error) throw new Error(error.message)
    return data as Row[]
  }
  const insert = async (app: string, row: Record<string, unknown>) => {
    const { data, error } = await db.from('entries').insert({ user_id, app, source: 'claude', ...row }).select().single()
    if (error) throw new Error(error.message)
    return data as Row
  }
  const rows = await load()
  const accounts = rows.filter((r) => r.kind === 'account')
  const cards = rows.filter((r) => r.kind === 'card') as Card[]
  const names = () => `Contas: ${accounts.map((x) => x.title).join(', ') || 'nenhuma'}. Cartões: ${cards.map((x) => x.title).join(', ') || 'nenhum'}.`
  const needAccount = (n?: string) => { const x = findByName(accounts, n); if (!x) throw new Error(`Conta "${n}" não encontrada. ${names()}`); return x }
  const needCard = (n?: string) => { const x = findByName(cards, n); if (!x) throw new Error(`Cartão "${n}" não encontrado. ${names()}`); return x }
  const source = (n?: string) => {
    if (!n) return {}
    const c = findByName(cards, n)
    const ac = findByName(accounts, n)
    // "Nubank" = conta; "cartão Nubank" / "crédito Nubank" = cartão
    if (c && (/cart[aã]o|cr[eé]dito/i.test(n) || !ac)) return { card_id: c.id, method: 'credito' }
    if (ac) return { account_id: ac.id }
    throw new Error(`"${n}" não encontrado. ${names()}`)
  }
  const invoiceView = (c: Card, inv: ReturnType<typeof cardInvoices>[number]) => ({
    mes_vencimento: inv.key, fecha: inv.closes, vence: inv.due, status: inv.status, total: inv.total, pago: inv.paid, falta: inv.remaining,
  })

  switch (name) {
    case 'registrar_transacao': {
      const kind = a.tipo === 'receita' ? 'income' : 'expense'
      const valor = Math.abs(Number(a.valor))
      if (!valor) throw new Error('valor inválido')
      const data: Record<string, unknown> = { category: a.categoria || 'Outros' }
      let onde = ''
      if (a.cartao && kind === 'expense') {
        const c = needCard(a.cartao)
        Object.assign(data, { card_id: c.id, method: 'credito', installments: Math.max(1, Math.min(48, Number(a.parcelas) || 1)) })
        onde = `${c.title}, fatura ${invoiceFor(when(a.data), c)}`
      } else if (a.conta) {
        const ac = needAccount(a.conta)
        data.account_id = ac.id
        onde = ac.title || ''
      }
      if (!a.cartao && a.forma) data.method = METHOD[String(a.forma).toLowerCase()] || a.forma
      if (a.onde) data.counterpart = a.onde
      const row = await insert('finance', { kind, amount: valor, title: a.descricao || a.onde || a.categoria, data, occurred_at: when(a.data) })
      return { ok: true, id: row.id, registrado: `${kind === 'income' ? 'Entrada' : 'Gasto'} de R$ ${valor.toFixed(2)} (${a.categoria})${onde ? ' — ' + onde : ''}`, aviso: !a.conta && !a.cartao && (accounts.length || cards.length) ? `Sem conta/cartão informado. ${names()}` : undefined }
    }
    case 'listar_contas_e_cartoes':
      return {
        contas: accounts.map((x) => ({ id: x.id, nome: x.title, banco: x.data?.bank, saldo: accountBalance(rows, x) })),
        saldo_total: r2(accounts.reduce((s, x) => s + accountBalance(rows, x), 0)),
        cartoes: cards.map((c) => {
          const invs = cardInvoices(rows, c)
          const open = invs.find((i) => i.key === invoiceFor(new Date().toISOString(), c))!
          return {
            id: c.id, nome: c.title, banco: c.data?.bank, fecha_dia: c.data.closing_day, vence_dia: c.data.due_day, limite: c.data.limit || null,
            limite_usado: cardUsed(rows, c), fatura_aberta: invoiceView(c, open),
            faturas_a_pagar: invs.filter((i) => i.status === 'fechada' || i.status === 'vencida').map((i) => invoiceView(c, i)),
          }
        }),
      }
    case 'cadastrar_conta': {
      const row = await insert('finance', { kind: 'account', title: a.nome, data: { bank: a.banco || a.nome, initial: Number(a.saldo_atual) || 0 } })
      return { ok: true, conta: { id: row.id, nome: row.title, saldo: Number(a.saldo_atual) || 0 } }
    }
    case 'cadastrar_cartao': {
      const pay = a.conta_pagamento ? findByName(accounts, a.conta_pagamento) : undefined
      const row = await insert('finance', { kind: 'card', title: a.nome, data: {
        bank: a.banco || String(a.nome).replace(/cart[aã]o\s*/i, ''), closing_day: Number(a.dia_fechamento), due_day: Number(a.dia_vencimento),
        limit: Number(a.limite) || null, pay_account_id: pay?.id || null,
      } })
      return { ok: true, cartao: { id: row.id, nome: row.title } }
    }
    case 'transferir_entre_contas': {
      const de = needAccount(a.de), para = needAccount(a.para)
      await insert('finance', { kind: 'transfer', amount: Math.abs(Number(a.valor)), title: 'Transferência', data: { from_account_id: de.id, to_account_id: para.id }, occurred_at: when(a.data) })
      const all = await load()
      return { ok: true, saldos: { [de.title!]: accountBalance(all, de), [para.title!]: accountBalance(all, para) } }
    }
    case 'ajustar_saldo': {
      const ac = needAccount(a.conta)
      const diff = r2(Number(a.saldo_real) - accountBalance(rows, ac))
      if (diff) await insert('finance', { kind: 'adjust', amount: diff, title: 'Ajuste de saldo', data: { account_id: ac.id } })
      return { ok: true, conta: ac.title, ajuste: diff, saldo: Number(a.saldo_real) }
    }
    case 'ver_fatura': {
      const c = needCard(a.cartao)
      const invs = cardInvoices(rows, c)
      const k = a.mes || invoiceFor(new Date().toISOString(), c)
      const inv = invs.find((i) => i.key === k)
      if (!inv) return { cartao: c.title, mes_vencimento: k, total: 0, compras: [], meses_com_fatura: invs.map((i) => i.key) }
      return {
        cartao: c.title, ...invoiceView(c, inv),
        compras: inv.items.map((p) => ({ id: p.row.id, data: dayOf(p.row.occurred_at), descricao: p.row.title, onde: p.row.data?.counterpart, categoria: p.row.data?.category, parcela: p.total > 1 ? `${p.index}/${p.total}` : undefined, valor: p.amount })),
        meses_com_fatura: invs.map((i) => i.key),
      }
    }
    case 'pagar_fatura': {
      const c = needCard(a.cartao)
      const invs = cardInvoices(rows, c)
      const inv = a.mes ? invs.find((i) => i.key === a.mes) : invs.find((i) => i.status === 'vencida' || i.status === 'fechada') || invs.find((i) => i.key === invoiceFor(new Date().toISOString(), c))
      if (!inv) throw new Error('Fatura não encontrada')
      const ac = a.conta ? needAccount(a.conta) : accounts.find((x) => x.id === c.data.pay_account_id)
      const valor = Number(a.valor) || inv.remaining
      if (!valor) return { ok: false, mensagem: 'Essa fatura não tem nada a pagar.', fatura: invoiceView(c, inv) }
      await insert('finance', { kind: 'invoice_payment', amount: valor, title: `Fatura ${c.title}`, data: { card_id: c.id, invoice: inv.key, account_id: ac?.id || null } })
      return { ok: true, pago: valor, fatura: inv.key, saiu_de: ac?.title || 'conta não informada', falta: r2(Math.max(0, inv.remaining - valor)) }
    }
    case 'resumo_financeiro': {
      const mes = a.mes || monthOf(new Date().toISOString())
      const s = monthSummary(rows, mes)
      const nameOf = (id: string) => [...accounts, ...cards].find((x) => x.id === id)?.title || 'não informado'
      return {
        mes, entradas: s.income, gastos: s.expense, resultado: s.balance,
        gastos_por_categoria: Object.fromEntries(Object.entries(s.byCat).map(([k, v]) => [k, r2(v)])),
        gastos_por_conta_ou_cartao: Object.fromEntries(Object.entries(s.bySource).map(([k, v]) => [nameOf(k), r2(v)])),
        saldos_das_contas: Object.fromEntries(accounts.map((x) => [x.title, accountBalance(rows, x)])),
        faturas: Object.fromEntries(cards.map((c) => { const i = cardInvoices(rows, c).find((x) => x.key === addMonths(mes, 0)); return [c.title, i ? invoiceView(c, i) : null] })),
        lancamentos: s.items.length,
      }
    }
  }

  // ----- recorrentes -----
  const app = a.tipo === 'gasto_fixo' ? 'fixed' : 'subscriptions'
  const recs = (await load(app)).filter((r) => r.kind === 'item')
  const mes = monthOf(new Date().toISOString())
  const needRec = (n: string) => { const x = findByName(recs, n); if (!x) throw new Error(`"${n}" não encontrado. Itens: ${recs.map((r) => r.title).join(', ') || 'nenhum'}`); return x }
  const srcName = (d: any) => [...accounts, ...cards].find((x) => x.id === (d?.card_id || d?.account_id))?.title

  switch (name) {
    case 'cadastrar_recorrente': {
      const row = await insert(app, { kind: 'item', title: a.nome, amount: Math.abs(Number(a.valor)), data: {
        category: a.categoria || 'Outros', cycle: a.ciclo || 'mensal', day: Number(a.dia) || 1, month: a.ciclo === 'anual' ? Number(a.mes) || undefined : undefined,
        active: true, ...source(a.cobrado_em),
      } })
      return { ok: true, id: row.id, item: row.title, cobrado_em: srcName(row.data) || 'não informado' }
    }
    case 'listar_recorrentes': {
      const paid = new Map(rows.filter((r) => r.kind === 'expense' && r.data?.recurring_id && r.data?.ref_month === mes).map((r) => [r.data.recurring_id, r]))
      const list = recs.filter((r) => a.incluir_cancelados || r.data?.active !== false)
      const porFonte: Record<string, number> = {}
      for (const r of list.filter((x) => x.data?.active !== false)) { const k = srcName(r.data) || 'não informado'; porFonte[k] = r2((porFonte[k] || 0) + monthlyCost(Number(r.amount), r.data?.cycle)) }
      return {
        total_mensal: r2(list.filter((x) => x.data?.active !== false).reduce((s, r) => s + monthlyCost(Number(r.amount), r.data?.cycle), 0)),
        por_cartao_ou_conta: porFonte,
        itens: list.map((r) => ({
          id: r.id, nome: r.title, valor: r.amount, ciclo: r.data?.cycle, categoria: r.data?.category, dia: r.data?.day, ativo: r.data?.active !== false,
          cobrado_em: srcName(r.data) || null, proxima_cobranca: nextCharge(Number(r.data?.day) || 1, r.data?.cycle, r.data?.month),
          pago_este_mes: paid.has(r.id) ? Number(paid.get(r.id)!.amount) : false,
        })),
      }
    }
    case 'pagar_recorrente': {
      const r = needRec(a.nome)
      const src = a.pago_com ? source(a.pago_com) : { ...(r.data?.card_id ? { card_id: r.data.card_id, method: 'credito' } : {}), ...(r.data?.account_id ? { account_id: r.data.account_id } : {}) }
      const valor = Math.abs(Number(a.valor) || Number(r.amount))
      await insert('finance', { kind: 'expense', amount: valor, title: r.title, data: { category: FIN_CAT[r.data?.category] || 'Outros', ...src, recurring_app: app, recurring_id: r.id, ref_month: mes, counterpart: r.title } })
      return { ok: true, pago: r.title, valor, saiu_de: srcName(src) || 'não informado' }
    }
    case 'alterar_recorrente': {
      const r = needRec(a.nome)
      const data = { ...r.data }
      if (a.ativo !== undefined) data.active = !!a.ativo
      if (a.novo_dia) data.day = Number(a.novo_dia)
      if (a.cobrado_em) { delete data.card_id; delete data.account_id; delete data.method; Object.assign(data, source(a.cobrado_em)) }
      const patch: Record<string, unknown> = { data }
      if (a.novo_valor) patch.amount = Number(a.novo_valor)
      if (a.novo_nome) patch.title = a.novo_nome
      await db.from('entries').update(patch).eq('id', r.id).eq('user_id', user_id)
      return { ok: true, item: a.novo_nome || r.title, ativo: data.active !== false }
    }
  }
  return undefined
}
