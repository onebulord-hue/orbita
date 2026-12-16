// Ferramentas MCP do app Documentos (documentos + garantias) — mesmas regras do app (../_shared/docs.ts).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  DOC_CATS, brDate, catOf, dayOfISO, docAlerts, expiryStatus, filePath, filterDocs, hasWarranty, parseCat, parseDate, safeName, todayBR,
  warrantyEnds, warrantyStatus, type Doc, type DocData, type DocFile,
} from '../_shared/docs.ts'

const SITE = 'https://onebulord-hue.github.io/orbita/'
const MAX = 25 * 1024 * 1024
const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
const N = (description: string) => ({ type: 'number', description })
const B = (description: string) => ({ type: 'boolean', description })
const PASTAS = DOC_CATS.map((c) => `${c.id} (${c.name}${c.types.length ? ': ' + c.types.join(', ') : ''})`).join('; ')

const FIELDS = {
  titulo: S('Nome claro do documento. Ex.: "CNH do Luiz", "Nota fiscal - Geladeira Brastemp", "Hemograma nov/2026"'),
  pasta: S(`Pasta: ${PASTAS}`, { enum: DOC_CATS.map((c) => c.id) }),
  tipo: S('Tipo dentro da pasta (ex.: CNH, Nota fiscal, Exame). Use os da lista da pasta quando servir.'),
  titular: S('De quem é o documento (nome da pessoa). Opcional.'),
  numero: S('Número do documento, da nota ou chave de acesso. Opcional.'),
  emitido_por: S('Órgão emissor, empresa ou LOJA (na nota fiscal, a loja). Opcional.'),
  data: S('Data de emissão; na nota fiscal, a DATA DA COMPRA (a garantia conta a partir dela). AAAA-MM-DD ou DD/MM/AAAA.'),
  validade: S('Data de validade/vencimento (CNH, passaporte, contrato…). AAAA-MM-DD. Opcional.'),
  valor: N('Valor em reais (valor total da nota/produto, do contrato…). Opcional.'),
  observacao: S('Observação curta. Opcional.'),
  etiquetas: { type: 'array', items: { type: 'string' }, description: 'Palavras para achar depois (ex.: ["cozinha","eletrodoméstico"]). Opcional.' },
  conteudo: S('Texto/resumo do que está escrito no arquivo (dados principais, itens da nota, resultado do exame…). Serve para a busca. Leia o arquivo e preencha.'),
  garantia: {
    type: 'object', description: 'Só se tiver garantia (nota fiscal de produto, serviço…). A garantia começa na data da compra.',
    properties: {
      produto: S('Produto coberto'), loja: S('Loja (se diferente de emitido_por)'), meses: N('Garantia do fabricante/loja em meses (padrão comum: 12; 3 para serviços)'),
      meses_estendida: N('Garantia estendida em meses (soma depois da normal)'), valor_estendida: N('Quanto foi pago pela garantia estendida (R$)'),
      numero_serie: S('Número de série'),
    },
  },
  arquivo_base64: S('Conteúdo do arquivo em base64 (só se você tiver os bytes do arquivo; até 25 MB). Se não tiver, deixe vazio: o servidor devolve um link para o usuário anexar.'),
  arquivo_nome: S('Nome do arquivo com extensão (ex.: nota-geladeira.pdf)'),
  arquivo_tipo: S('Tipo MIME (ex.: application/pdf, image/jpeg)'),
  arquivo_url: S('Link público direto para baixar o arquivo (alternativa ao base64)'),
}

export const DOC_TOOLS = [
  {
    name: 'guardar_documento',
    description: 'Guarda um documento no app Documentos (RG, CNH, nota fiscal, exame, contrato…), com pasta, tipo, datas e, se houver, garantia. ' +
      'Quando o usuário mandar um arquivo: LEIA o arquivo, preencha tudo que der (titulo, pasta, tipo, data, valor, emitido_por, numero, validade, conteudo, garantia) e salve. ' +
      'Nota fiscal de produto: pergunte o tempo de garantia se não estiver na nota (padrão de fábrica costuma ser 12 meses) e se comprou garantia estendida. ' +
      'Se não puder enviar os bytes do arquivo, o servidor devolve link_para_anexar: mande ao usuário para ele tocar e escolher o arquivo (vale 2 horas, não pede login).',
    inputSchema: { type: 'object', properties: { ...FIELDS, confirmar_repetido: B('true só depois do usuário confirmar que não é repetido') }, required: ['titulo', 'pasta'] },
  },
  {
    name: 'buscar_documentos',
    description: 'Busca e lista documentos e garantias (busca sem acento em nome, tipo, loja, número, conteúdo, produto…). Mostra o que pede atenção (validade vencendo, garantia acabando, sem arquivo).',
    inputSchema: { type: 'object', properties: {
      busca: S('Texto livre'), pasta: S('Id da pasta', { enum: DOC_CATS.map((c) => c.id) }), tipo: S('Tipo exato'), titular: S('De quem'),
      so_garantias: B('Só o que tem garantia'), situacao_garantia: S('ativa, acabando, vencida', { enum: ['ativa', 'acabando', 'vencida'] }),
      atencao: B('Só o que pede atenção'), sem_arquivo: B('Só documentos sem arquivo anexado'), limite: N('Padrão 30'),
    } },
  },
  {
    name: 'ver_documento',
    description: 'Detalhes de um documento e um link temporário (1 hora) para abrir/baixar o arquivo. Use o id (de buscar_documentos) ou o nome.',
    inputSchema: { type: 'object', properties: { id: S('Id do documento'), nome: S('Nome (se não tiver o id)') } },
  },
  {
    name: 'atualizar_documento',
    description: 'Altera um documento (campos enviados substituem; garantia é mesclada), anexa/troca o arquivo (arquivo_base64/arquivo_url) ou gera um novo link para o usuário anexar (gerar_link_anexo=true).',
    inputSchema: { type: 'object', properties: {
      id: S('Id do documento'), nome: S('Nome atual (se não tiver o id)'), ...FIELDS,
      remover_garantia: B('Tira a garantia'), gerar_link_anexo: B('Devolve link para o usuário anexar/trocar o arquivo'),
    } },
  },
  {
    name: 'apagar_documento',
    description: 'Apaga um documento e o arquivo dele. Confirme com o usuário antes.',
    inputSchema: { type: 'object', properties: { id: S('Id'), nome: S('Nome (se não tiver o id)') } },
  },
]

class Ask extends Error {}
const MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif', xml: 'application/xml', txt: 'text/plain', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip' }
const mimeOf = (name: string, given?: string) => given || MIME[name.split('.').pop()?.toLowerCase() || ''] || 'application/octet-stream'

export async function runDocs(db: SupabaseClient, user_id: string, name: string, a: any): Promise<unknown> {
  if (!DOC_TOOLS.some((t) => t.name === name)) return undefined
  try {
    return await run(db, user_id, name, a)
  } catch (e) {
    if (e instanceof Ask) return { ok: false, mensagem: `PERGUNTE AO USUÁRIO: ${e.message}` }
    throw e
  }
}

async function run(db: SupabaseClient, uid: string, name: string, a: any) {
  const load = async () => {
    const { data, error } = await db.from('entries').select('*').eq('user_id', uid).eq('app', 'docs').eq('kind', 'doc').order('occurred_at', { ascending: false }).limit(5000)
    if (error) throw new Error(error.message)
    return (data || []) as (Doc & { user_id: string })[]
  }
  const find = async () => {
    const all = await load()
    if (a.id) { const d = all.find((x) => x.id === a.id); if (d) return d }
    if (a.nome) {
      const hits = filterDocs(all, { q: a.nome })
      if (hits.length === 1) return hits[0]
      if (hits.length > 1) throw new Ask(`Mais de um documento com "${a.nome}": ${hits.slice(0, 8).map((h) => `${h.title} (id ${h.id})`).join('; ')}. Qual?`)
    }
    throw new Ask(`Documento não encontrado${a.nome ? ` ("${a.nome}")` : ''}. Use buscar_documentos.`)
  }

  const uploadLink = async (docId: string, title: string) => {
    const path = `${uid}/${docId}/${Date.now().toString(36)}-anexo`
    const { data, error } = await db.storage.from('docs').createSignedUploadUrl(path)
    if (error || !data) return null
    return `${SITE}anexar.html#p=${encodeURIComponent(path)}&t=${encodeURIComponent(data.token)}&n=${encodeURIComponent(title)}`
  }
  const putFile = async (docId: string): Promise<DocFile | null> => {
    let bytes: Uint8Array | null = null
    let fname = a.arquivo_nome || ''
    let mime = a.arquivo_tipo || ''
    if (a.arquivo_base64) {
      const b64 = String(a.arquivo_base64).replace(/^data:([^;]+);base64,/, (_m: string, t: string) => { mime ||= t; return '' }).replace(/\s/g, '')
      try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) } catch { throw new Ask('O arquivo em base64 veio inválido. Mande de novo ou use o link para anexar.') }
    } else if (a.arquivo_url) {
      const r = await fetch(a.arquivo_url, { signal: AbortSignal.timeout(20000) }).catch(() => null)
      if (!r || !r.ok) throw new Ask('Não consegui baixar o arquivo desse link. Use o link para anexar.')
      bytes = new Uint8Array(await r.arrayBuffer())
      mime ||= r.headers.get('content-type')?.split(';')[0] || ''
      fname ||= decodeURIComponent(new URL(a.arquivo_url).pathname.split('/').pop() || '')
    }
    if (!bytes) return null
    if (bytes.length > MAX) throw new Ask('Arquivo maior que 25 MB.')
    fname ||= `${safeName(a.titulo || 'documento')}.${(mime.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '')}`
    const path = filePath(uid, docId, fname)
    const { error } = await db.storage.from('docs').upload(path, bytes, { contentType: mimeOf(fname, mime), upsert: false })
    if (error) throw new Error(`Falha ao enviar o arquivo: ${error.message}`)
    return { path, name: fname, mime: mimeOf(fname, mime), size: bytes.length }
  }

  const applyFields = (cur: Partial<DocData>, row: Record<string, any>) => {
    const data: Partial<DocData> = { ...cur }
    if (a.pasta !== undefined) { const c = parseCat(a.pasta); if (!c) throw new Ask(`Pasta "${a.pasta}" não existe. Pastas: ${DOC_CATS.map((x) => x.id).join(', ')}.`); data.category = c }
    const set = (k: keyof DocData, v: unknown) => { if (v !== undefined) (data as any)[k] = v === '' || v === null ? undefined : v }
    set('type', a.tipo); set('holder', a.titular); set('number', a.numero); set('issuer', a.emitido_por); set('notes', a.observacao); set('text', a.conteudo)
    if (a.etiquetas !== undefined) data.tags = Array.isArray(a.etiquetas) ? a.etiquetas.map(String) : undefined
    if (a.validade !== undefined) { const v = parseDate(a.validade); if (a.validade && !v) throw new Ask(`Validade "${a.validade}" não entendida (use AAAA-MM-DD).`); data.expires = v }
    if (a.remover_garantia) delete data.warranty
    if (a.garantia && typeof a.garantia === 'object') {
      const g = a.garantia, w = { ...(data.warranty || {}) }
      if (g.produto !== undefined) w.product = g.produto
      if (g.loja !== undefined) w.store = g.loja
      if (g.meses !== undefined) w.months = Number(g.meses) || undefined
      if (g.meses_estendida !== undefined) w.ext_months = Number(g.meses_estendida) || undefined
      if (g.valor_estendida !== undefined) w.ext_value = Number(g.valor_estendida) || undefined
      if (g.numero_serie !== undefined) w.serial = g.numero_serie
      data.warranty = w
    }
    if (a.titulo !== undefined) row.title = String(a.titulo).trim()
    if (a.valor !== undefined) row.amount = a.valor === null ? null : Math.abs(Number(a.valor)) || null
    if (a.data !== undefined) { const d = parseDate(a.data); if (!d) throw new Ask(`Data "${a.data}" não entendida (use AAAA-MM-DD).`); row.occurred_at = new Date(`${d}T12:00:00-03:00`).toISOString() }
    return JSON.parse(JSON.stringify(data))
  }

  switch (name) {
    case 'guardar_documento': {
      if (!a.titulo) throw new Ask('Qual o nome do documento?')
      if (!a.pasta) throw new Ask(`Em qual pasta? ${DOC_CATS.map((c) => c.name).join(', ')}.`)
      const row: Record<string, any> = {}
      const data = applyFields({}, row)
      if (data.warranty && !(Number(data.warranty.months) > 0) && !(Number(data.warranty.ext_months) > 0)) throw new Ask('Quantos meses de garantia (do fabricante/loja)? Teve garantia estendida?')
      if (data.warranty && !a.data) throw new Ask('Qual a data da compra? A garantia conta a partir dela.')
      if (!a.confirmar_repetido) {
        const all = await load()
        const day = row.occurred_at ? dayOfISO(row.occurred_at) : null
        const dup = all.find((d) => (data.number && d.data?.number === data.number) || (d.title === row.title && day && dayOfISO(d.occurred_at) === day))
        if (dup) return { ok: false, mensagem: `Parece repetido: já existe "${dup.title}" (${brDate(dayOfISO(dup.occurred_at))}, id ${dup.id}). Confirme com o usuário; se for outro mesmo, chame de novo com confirmar_repetido=true, ou use atualizar_documento.` }
      }
      const { data: saved, error } = await db.from('entries').insert({ user_id: uid, app: 'docs', kind: 'doc', source: 'claude', title: row.title, amount: row.amount ?? null, occurred_at: row.occurred_at || new Date().toISOString(), data }).select().single()
      if (error) throw new Error(error.message)
      const doc = saved as Doc
      let file: DocFile | null = null
      try { file = await putFile(doc.id) } catch (e) { if (!(e instanceof Ask)) throw e }
      if (file) await db.from('entries').update({ data: { ...data, file } }).eq('id', doc.id)
      const link = file ? null : await uploadLink(doc.id, doc.title || 'documento')
      return {
        ok: true, documento: slim({ ...doc, data: { ...data, ...(file ? { file } : {}) } }),
        arquivo: file ? `anexado (${file.name})` : 'ainda sem arquivo',
        ...(link ? { link_para_anexar: link, aviso: 'Mande o link_para_anexar ao usuário: ao tocar, ele escolhe o arquivo e pronto (vale 2 horas, não precisa entrar na conta).' } : {}),
        link_no_app: `${SITE}#doc=${doc.id}`,
      }
    }
    case 'buscar_documentos': {
      const all = await load()
      const today = todayBR()
      let list = filterDocs(all, { q: a.busca, category: a.pasta ? parseCat(a.pasta) || a.pasta : undefined, type: a.tipo, holder: a.titular, onlyWarranty: !!a.so_garantias || !!a.situacao_garantia, attention: !!a.atencao, missingFile: !!a.sem_arquivo }, today)
      if (a.situacao_garantia) list = list.filter((d) => warrantyStatus(d, today).status === a.situacao_garantia)
      const porPasta: Record<string, number> = {}
      for (const d of all) { const n = catOf(d.data?.category).name; porPasta[n] = (porPasta[n] || 0) + 1 }
      return {
        total_encontrado: list.length, total_guardado: all.length, por_pasta: porPasta,
        documentos: list.slice(0, Math.min(200, Number(a.limite) || 30)).map(slim),
        atencao: docAlerts(all, today).filter((x) => x.kind !== 'sem_arquivo').slice(0, 10).map((x) => ({ id: x.id, aviso: x.title, detalhe: x.detail })),
        sem_arquivo: all.filter((d) => !d.data?.file).length,
      }
    }
    case 'ver_documento': {
      const d = await find()
      let url: string | undefined
      if (d.data?.file?.path) { const { data } = await db.storage.from('docs').createSignedUrl(d.data.file.path, 3600); url = data?.signedUrl }
      return { ...slim(d), conteudo: d.data?.text, observacao: d.data?.notes, etiquetas: d.data?.tags, link_arquivo_1h: url, link_no_app: `${SITE}#doc=${d.id}` }
    }
    case 'atualizar_documento': {
      const d = await find()
      const row: Record<string, any> = {}
      const data = applyFields(d.data || {}, row)
      const file = await putFile(d.id)
      if (file) { if (d.data?.file?.path) await db.storage.from('docs').remove([d.data.file.path]); data.file = file }
      const { data: saved, error } = await db.from('entries').update({ ...row, data }).eq('id', d.id).eq('user_id', uid).select().single()
      if (error) throw new Error(error.message)
      const link = a.gerar_link_anexo || (!data.file && !file) ? await uploadLink(d.id, saved.title || 'documento') : null
      return { ok: true, documento: slim(saved as Doc), ...(file ? { arquivo: `anexado (${file.name})` } : {}), ...(link ? { link_para_anexar: link } : {}) }
    }
    case 'apagar_documento': {
      const d = await find()
      const { data: files } = await db.storage.from('docs').list(`${uid}/${d.id}`)
      if (files?.length) await db.storage.from('docs').remove(files.map((f) => `${uid}/${d.id}/${f.name}`))
      await db.from('entries').delete().eq('id', d.id).eq('user_id', uid)
      return { ok: true, apagado: d.title }
    }
  }
  return undefined
}

function slim(d: Doc) {
  const x = d.data || ({} as DocData)
  const e = expiryStatus(d)
  const w = hasWarranty(d) ? warrantyStatus(d) : null
  const we = warrantyEnds(d)
  return {
    id: d.id, titulo: d.title, pasta: catOf(x.category).name, tipo: x.type, titular: x.holder, numero: x.number, emitido_por: x.issuer,
    data: dayOfISO(d.occurred_at), valor: d.amount ?? undefined, validade: x.expires, situacao_validade: e.status === 'sem_validade' ? undefined : e.status,
    garantia: w && we ? {
      produto: x.warranty?.product, loja: x.warranty?.store, meses: x.warranty?.months, meses_estendida: x.warranty?.ext_months,
      valor_estendida: x.warranty?.ext_value, numero_serie: x.warranty?.serial, ate: w.end, situacao: w.status, dias_restantes: w.daysLeft,
    } : undefined,
    arquivo: x.file ? x.file.name : null,
  }
}
