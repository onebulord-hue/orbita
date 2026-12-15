// Servidor MCP do Órbita (Streamable HTTP, sem estado).
// URL do conector: https://<projeto>.supabase.co/functions/v1/mcp/<token-pessoal>
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json } from '../_shared/cors.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const TZ = 'America/Sao_Paulo'

async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** "2026-12-15" ou "2026-12-15T10:00" → ISO; vazio → agora. Datas sem hora viram meio-dia de Brasília. */
function when(d?: string) {
  if (!d) return new Date().toISOString()
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T12:00:00-03:00`).toISOString()
  const x = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(d) ? d : `${d}-03:00`)
  return isNaN(+x) ? new Date().toISOString() : x.toISOString()
}
const localDate = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ })
const monthRange = (m?: string) => {
  const key = m || localDate(new Date().toISOString()).slice(0, 7)
  const [y, mo] = key.split('-').map(Number)
  const start = new Date(`${key}-01T00:00:00-03:00`)
  const next = new Date(`${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, '0')}-01T00:00:00-03:00`)
  return { key, start: start.toISOString(), end: next.toISOString() }
}
const slim = (e: any) => ({ id: e.id, app: e.app, tipo: e.kind, titulo: e.title, valor: e.amount, dados: e.data, data: localDate(e.occurred_at), quando: e.occurred_at, concluido: e.done, origem: e.source })

const HEALTH_UNITS: Record<string, string> = { agua: 'water', água: 'water', peso: 'weight', sono: 'sleep', humor: 'mood', treino: 'workout', passos: 'steps', remedio: 'meds', remédio: 'meds' }

const TOOLS = [
  {
    name: 'registrar_transacao',
    description: 'Registra uma despesa (gasto) ou receita (entrada de dinheiro) no app Finanças. Valores em reais (BRL).',
    inputSchema: { type: 'object', properties: {
      tipo: { type: 'string', enum: ['despesa', 'receita'] },
      valor: { type: 'number', description: 'Valor positivo em reais, ex.: 45.9' },
      categoria: { type: 'string', description: 'Despesa: Alimentação, Mercado, Transporte, Moradia, Contas, Saúde, Lazer, Compras, Educação, Assinaturas, Outros. Receita: Salário, Freela, Vendas, Investimentos, Presente, Outros' },
      descricao: { type: 'string' },
      data: { type: 'string', description: 'YYYY-MM-DD (padrão: hoje)' },
    }, required: ['tipo', 'valor', 'categoria'] },
  },
  {
    name: 'resumo_financeiro',
    description: 'Resumo de um mês: total de receitas, despesas, saldo e gastos por categoria.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'YYYY-MM (padrão: mês atual)' } } },
  },
  {
    name: 'registrar_saude',
    description: 'Registra algo de saúde: agua (ml), peso (kg), sono (horas), humor (1 a 5), treino (minutos), passos, remedio.',
    inputSchema: { type: 'object', properties: {
      tipo: { type: 'string', enum: ['agua', 'peso', 'sono', 'humor', 'treino', 'passos', 'remedio'] },
      valor: { type: 'number' },
      observacao: { type: 'string', description: 'Ex.: tipo de treino, nome do remédio' },
      data: { type: 'string', description: 'YYYY-MM-DD ou YYYY-MM-DDTHH:mm (padrão: agora)' },
    }, required: ['tipo'] },
  },
  {
    name: 'resumo_saude',
    description: 'Resumo de saúde dos últimos N dias: água por dia, último peso, média de sono, humor e treinos.',
    inputSchema: { type: 'object', properties: { dias: { type: 'number', description: 'padrão 7' } } },
  },
  {
    name: 'criar_tarefa',
    description: 'Cria uma tarefa no app Tarefas.',
    inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, prazo: { type: 'string', description: 'YYYY-MM-DD opcional' } }, required: ['titulo'] },
  },
  {
    name: 'concluir_tarefa',
    description: 'Marca uma tarefa como concluída (ou reabre). Use listar_registros com app="tasks" para achar o id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, concluida: { type: 'boolean', description: 'padrão true' } }, required: ['id'] },
  },
  {
    name: 'criar_nota',
    description: 'Cria uma nota no app Notas.',
    inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, conteudo: { type: 'string' } }, required: ['titulo', 'conteudo'] },
  },
  {
    name: 'marcar_habito',
    description: 'Marca um hábito como feito em um dia. Se o hábito não existir, ele é criado.',
    inputSchema: { type: 'object', properties: { habito: { type: 'string', description: 'Nome do hábito' }, data: { type: 'string', description: 'YYYY-MM-DD (padrão: hoje)' } }, required: ['habito'] },
  },
  {
    name: 'listar_registros',
    description: 'Lista/busca registros de qualquer app. Apps: finance, health, tasks, notes, habits (ou outros futuros).',
    inputSchema: { type: 'object', properties: {
      app: { type: 'string' }, tipo: { type: 'string', description: 'kind interno: expense, income, water, weight, sleep, mood, workout, task, note, habit, check…' },
      desde: { type: 'string', description: 'YYYY-MM-DD' }, ate: { type: 'string', description: 'YYYY-MM-DD' },
      busca: { type: 'string', description: 'texto no título' }, pendentes: { type: 'boolean', description: 'só tarefas não concluídas' },
      limite: { type: 'number', description: 'padrão 50, máx 500' },
    } },
  },
  {
    name: 'atualizar_registro',
    description: 'Altera um registro existente pelo id.',
    inputSchema: { type: 'object', properties: {
      id: { type: 'string' }, titulo: { type: 'string' }, valor: { type: 'number' }, data: { type: 'string' },
      dados: { type: 'object', description: 'campos extras (mesclados), ex.: {"category":"Lazer"}' }, concluido: { type: 'boolean' },
    }, required: ['id'] },
  },
  {
    name: 'apagar_registro',
    description: 'Apaga um registro pelo id. Confirme com o usuário antes.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'registro_livre',
    description: 'Cria um registro genérico em qualquer app (inclusive apps novos do Órbita). Use quando nenhuma ferramenta específica servir.',
    inputSchema: { type: 'object', properties: {
      app: { type: 'string' }, tipo: { type: 'string' }, titulo: { type: 'string' }, valor: { type: 'number' },
      dados: { type: 'object' }, data: { type: 'string' },
    }, required: ['app', 'tipo'] },
  },
]

async function insert(user_id: string, row: Record<string, unknown>) {
  const { data, error } = await db.from('entries').insert({ user_id, source: 'claude', ...row }).select().single()
  if (error) throw new Error(error.message)
  return slim(data)
}

async function runTool(user_id: string, name: string, a: any): Promise<unknown> {
  switch (name) {
    case 'registrar_transacao': {
      const kind = a.tipo === 'receita' ? 'income' : 'expense'
      const valor = Math.abs(Number(a.valor))
      if (!valor) throw new Error('valor inválido')
      return { ok: true, registro: await insert(user_id, { app: 'finance', kind, amount: valor, title: a.descricao || a.categoria, data: { category: a.categoria || 'Outros' }, occurred_at: when(a.data) }) }
    }
    case 'resumo_financeiro': {
      const r = monthRange(a.mes)
      const { data, error } = await db.from('entries').select('kind,amount,data').eq('user_id', user_id).eq('app', 'finance').gte('occurred_at', r.start).lt('occurred_at', r.end)
      if (error) throw new Error(error.message)
      let receitas = 0, despesas = 0
      const por_categoria: Record<string, number> = {}
      for (const e of data!) {
        const v = Number(e.amount) || 0
        if (e.kind === 'income') receitas += v
        else if (e.kind === 'expense') { despesas += v; const c = e.data?.category || 'Outros'; por_categoria[c] = +((por_categoria[c] || 0) + v).toFixed(2) }
      }
      return { mes: r.key, receitas: +receitas.toFixed(2), despesas: +despesas.toFixed(2), saldo: +(receitas - despesas).toFixed(2), lancamentos: data!.length, por_categoria }
    }
    case 'registrar_saude': {
      const kind = HEALTH_UNITS[String(a.tipo).toLowerCase()] || a.tipo
      const labels: Record<string, string> = { water: 'Água', weight: 'Peso', sleep: 'Sono', mood: 'Humor', workout: 'Treino', steps: 'Passos', meds: 'Remédio' }
      return { ok: true, registro: await insert(user_id, { app: 'health', kind, amount: a.valor ?? null, title: a.observacao || labels[kind] || kind, data: a.observacao ? { note: a.observacao } : {}, occurred_at: when(a.data) }) }
    }
    case 'resumo_saude': {
      const dias = Math.min(90, Number(a.dias) || 7)
      const since = new Date(Date.now() - dias * 86400000).toISOString()
      const { data, error } = await db.from('entries').select('kind,amount,title,occurred_at').eq('user_id', user_id).eq('app', 'health').gte('occurred_at', since).order('occurred_at', { ascending: false })
      if (error) throw new Error(error.message)
      const agua: Record<string, number> = {}
      const of = (k: string) => data!.filter((e) => e.kind === k)
      for (const e of of('water')) { const d = localDate(e.occurred_at); agua[d] = (agua[d] || 0) + (Number(e.amount) || 0) }
      const avg = (xs: any[]) => (xs.length ? +(xs.reduce((s, e) => s + Number(e.amount || 0), 0) / xs.length).toFixed(2) : null)
      const { data: lastW } = await db.from('entries').select('amount,occurred_at').eq('user_id', user_id).eq('app', 'health').eq('kind', 'weight').order('occurred_at', { ascending: false }).limit(1)
      return {
        periodo_dias: dias, agua_ml_por_dia: agua, meta_agua_ml: 2500,
        ultimo_peso_kg: lastW?.[0] ? { valor: lastW[0].amount, data: localDate(lastW[0].occurred_at) } : null,
        sono_medio_h: avg(of('sleep')), humor_medio: avg(of('mood')),
        treinos: of('workout').map((e) => ({ data: localDate(e.occurred_at), minutos: e.amount, tipo: e.title })),
      }
    }
    case 'criar_tarefa':
      return { ok: true, registro: await insert(user_id, { app: 'tasks', kind: 'task', title: a.titulo, data: a.prazo ? { due: a.prazo } : {} }) }
    case 'concluir_tarefa': {
      const { data, error } = await db.from('entries').update({ done: a.concluida ?? true }).eq('id', a.id).eq('user_id', user_id).select().single()
      if (error) throw new Error('tarefa não encontrada')
      return { ok: true, registro: slim(data) }
    }
    case 'criar_nota':
      return { ok: true, registro: await insert(user_id, { app: 'notes', kind: 'note', title: a.titulo, data: { body: a.conteudo } }) }
    case 'marcar_habito': {
      const nome = String(a.habito).trim()
      let { data: h } = await db.from('entries').select('id,title').eq('user_id', user_id).eq('app', 'habits').eq('kind', 'habit').ilike('title', nome).limit(1).maybeSingle()
      if (!h) h = (await db.from('entries').insert({ user_id, app: 'habits', kind: 'habit', title: nome, source: 'claude' }).select('id,title').single()).data
      return { ok: true, habito: h, registro: await insert(user_id, { app: 'habits', kind: 'check', title: h!.title, data: { habit_id: h!.id }, occurred_at: when(a.data || localDate(new Date().toISOString())) }) }
    }
    case 'listar_registros': {
      let q = db.from('entries').select('*').eq('user_id', user_id).order('occurred_at', { ascending: false }).limit(Math.min(500, Number(a.limite) || 50))
      if (a.app) q = q.eq('app', a.app)
      if (a.tipo) q = q.eq('kind', a.tipo)
      if (a.desde) q = q.gte('occurred_at', new Date(`${a.desde}T00:00:00-03:00`).toISOString())
      if (a.ate) q = q.lte('occurred_at', new Date(`${a.ate}T23:59:59-03:00`).toISOString())
      if (a.busca) q = q.ilike('title', `%${a.busca}%`)
      if (a.pendentes) q = q.eq('done', false)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return { total: data!.length, registros: data!.map(slim) }
    }
    case 'atualizar_registro': {
      const patch: Record<string, unknown> = {}
      if (a.titulo !== undefined) patch.title = a.titulo
      if (a.valor !== undefined) patch.amount = a.valor
      if (a.data !== undefined) patch.occurred_at = when(a.data)
      if (a.concluido !== undefined) patch.done = a.concluido
      if (a.dados) {
        const { data: cur } = await db.from('entries').select('data').eq('id', a.id).eq('user_id', user_id).single()
        patch.data = { ...(cur?.data || {}), ...a.dados }
      }
      const { data, error } = await db.from('entries').update(patch).eq('id', a.id).eq('user_id', user_id).select().single()
      if (error) throw new Error('registro não encontrado')
      return { ok: true, registro: slim(data) }
    }
    case 'apagar_registro': {
      const { data, error } = await db.from('entries').delete().eq('id', a.id).eq('user_id', user_id).select()
      if (error) throw new Error(error.message)
      return { ok: true, apagados: data?.length || 0 }
    }
    case 'registro_livre':
      return { ok: true, registro: await insert(user_id, { app: a.app, kind: a.tipo, title: a.titulo ?? null, amount: a.valor ?? null, data: a.dados || {}, occurred_at: when(a.data) }) }
  }
  throw new Error(`ferramenta desconhecida: ${name}`)
}

const INSTRUCTIONS = `Órbita é a central de apps pessoal do usuário (Finanças, Saúde, Tarefas, Hábitos, Notas).
Use as ferramentas para registrar e consultar dados quando o usuário falar de gastos, ganhos, água, peso, sono, humor, treinos, tarefas, hábitos ou anotações.
Valores em reais. Fuso horário: America/Sao_Paulo. Depois de registrar, confirme em uma frase curta o que foi salvo.`

async function handle(user_id: string, msg: any) {
  const { id, method, params } = msg
  if (id === undefined || id === null) return null // notificação
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  switch (method) {
    case 'initialize':
      return ok({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'orbita', title: 'Órbita', version: '1.0.0' }, instructions: INSTRUCTIONS })
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: TOOLS })
    case 'tools/call':
      try {
        const out = await runTool(user_id, params?.name, params?.arguments || {})
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `Erro: ${(e as Error).message}` }], isError: true })
      }
    case 'resources/list': return ok({ resources: [] })
    case 'prompts/list': return ok({ prompts: [] })
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${method}` } }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = new URL(req.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const i = parts.lastIndexOf('mcp')
  const token = (i >= 0 ? parts[i + 1] : undefined) || url.searchParams.get('token') || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token || !token.startsWith('orb_')) return json({ error: 'Token ausente. Gere seu link no app Órbita → Claude.' }, 401)

  const { data: tok } = await db.from('mcp_tokens').select('id,user_id').eq('token_hash', await sha256(token)).maybeSingle()
  if (!tok) return json({ error: 'Token inválido ou revogado.' }, 401)

  if (req.method === 'GET') return new Response('SSE não suportado', { status: 405, headers: { ...cors, Allow: 'POST' } })
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'método não permitido' }, 405)

  db.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', tok.id).then(() => {})

  let body: any
  try { body = await req.json() } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, 400) }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(tok.user_id, m)))).filter(Boolean)
    return out.length ? json(out) : new Response(null, { status: 202, headers: cors })
  }
  const out = await handle(tok.user_id, body)
  return out ? json(out) : new Response(null, { status: 202, headers: cors })
})
