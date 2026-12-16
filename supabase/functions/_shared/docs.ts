// Regras do app Documentos (documentos + garantias), usadas pelo app E pelo MCP — mude aqui, nunca duplique.
// Registro: entries { app: 'docs', kind: 'doc', title, amount (valor da nota/produto), occurred_at (emissão/compra), data: DocData }

export type DocFile = { path: string; name: string; mime?: string; size?: number }
export type Warranty = {
  product?: string // produto coberto
  store?: string // loja
  months?: number // garantia do fabricante/loja (meses)
  ext_months?: number // garantia estendida (meses, somada depois da normal)
  ext_value?: number // valor pago pela garantia estendida
  serial?: string // número de série
  notes?: string
}
export type DocData = {
  category: string // id de DOC_CATS
  type?: string // subtipo: CNH, Nota fiscal, Exame…
  holder?: string // de quem é (titular)
  number?: string // número do documento / chave da nota
  issuer?: string // órgão emissor / loja / empresa
  expires?: string // validade AAAA-MM-DD
  notes?: string
  tags?: string[]
  text?: string // conteúdo/resumo lido do arquivo (para busca)
  file?: DocFile
  warranty?: Warranty
}
export type Doc = { id: string; title: string | null; amount: number | null; occurred_at: string; data: DocData; source?: string; created_at?: string }

export const DOC_CATS = [
  { id: 'pessoais', name: 'Pessoais', icon: 'user', types: ['RG', 'CPF', 'CNH', 'Passaporte', 'Título de eleitor', 'Certidão', 'Reservista'] },
  { id: 'notas', name: 'Notas fiscais', icon: 'receipt', types: ['Nota fiscal', 'Cupom fiscal', 'Recibo', 'Orçamento'] },
  { id: 'saude', name: 'Saúde', icon: 'health', types: ['Exame', 'Receita', 'Laudo', 'Carteirinha do plano', 'Vacina', 'Atestado'] },
  { id: 'casa', name: 'Casa', icon: 'house', types: ['Contrato de aluguel', 'Escritura', 'IPTU', 'Condomínio', 'Conta de consumo', 'Manual'] },
  { id: 'veiculo', name: 'Veículo', icon: 'car', types: ['CRLV', 'IPVA', 'Seguro', 'Multa', 'Revisão', 'Manual'] },
  { id: 'trabalho', name: 'Trabalho', icon: 'briefcase', types: ['Contrato', 'Holerite', 'Carteira de trabalho', 'Rescisão', 'Férias'] },
  { id: 'estudos', name: 'Estudos', icon: 'education', types: ['Diploma', 'Certificado', 'Histórico', 'Matrícula', 'Boleto'] },
  { id: 'financeiro', name: 'Financeiro', icon: 'bank', types: ['Comprovante', 'Contrato', 'Extrato', 'Boleto', 'Quitação'] },
  { id: 'impostos', name: 'Impostos', icon: 'percent', types: ['Declaração de IR', 'Recibo do IR', 'Informe de rendimentos', 'DARF', 'DAS'] },
  { id: 'seguros', name: 'Seguros', icon: 'shield', types: ['Apólice', 'Sinistro', 'Boleto'] },
  { id: 'outros', name: 'Outros', icon: 'file', types: [] as string[] },
] as const
export type DocCatId = (typeof DOC_CATS)[number]['id']
export const catOf = (id?: string) => DOC_CATS.find((c) => c.id === id) || DOC_CATS[DOC_CATS.length - 1]
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** aceita id ou nome ("Notas fiscais", "nota fiscal", "saúde") */
export function parseCat(v?: string): DocCatId | null {
  if (!v) return null
  const t = norm(v)
  const exact = DOC_CATS.find((x) => x.id === t || norm(x.name) === t)
  if (exact) return exact.id
  const byType = DOC_CATS.find((x) => (x.types as readonly string[]).some((y) => norm(y) === t))
  if (byType) return byType.id
  const stem = t.split(/\s+/)[0].slice(0, 4)
  const byStem = stem.length >= 4 ? DOC_CATS.find((x) => norm(x.name).split(/\s+/)[0].startsWith(stem) || x.id.startsWith(stem)) : undefined
  return byStem ? byStem.id : null
}

/* ---------------- datas ---------------- */
const pad = (n: number) => String(n).padStart(2, '0')
export const todayBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
export const dayOfISO = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10)
export function addMonthsDay(day: string, months: number) {
  const [y, m, d] = day.split('-').map(Number)
  const t = y * 12 + (m - 1) + months
  const ny = Math.floor(t / 12), nm = (t % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400e3)
export const brDate = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')
/** "AAAA-MM-DD", "DD/MM/AAAA", "hoje" → AAAA-MM-DD (ou undefined) */
export function parseDate(v?: string): string | undefined {
  if (!v) return undefined
  const t = norm(v)
  if (t === 'hoje') return todayBR()
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(+m[2])}-${pad(+m[1])}`
  return undefined
}

/* ---------------- garantia ---------------- */
export const hasWarranty = (d: Doc) => !!d.data?.warranty && (Number(d.data.warranty.months) > 0 || Number(d.data.warranty.ext_months) > 0)
/** Regra: a garantia começa no dia da compra (occurred_at); estendida soma depois da normal. */
export function warrantyEnds(d: Doc) {
  const w = d.data?.warranty
  if (!w) return null
  const start = dayOfISO(d.occurred_at)
  const normal = Number(w.months) > 0 ? addMonthsDay(start, Number(w.months)) : start
  const end = Number(w.ext_months) > 0 ? addMonthsDay(normal, Number(w.ext_months)) : normal
  return { start, normal, end, extended: Number(w.ext_months) > 0 }
}
export type WarrantyStatus = 'ativa' | 'acabando' | 'vencida' | 'sem_prazo'
/** acabando = termina em até 30 dias */
export function warrantyStatus(d: Doc, today = todayBR()): { status: WarrantyStatus; end?: string; daysLeft?: number; pct?: number; inExtended?: boolean } {
  const e = warrantyEnds(d)
  if (!e || e.end === e.start) return { status: 'sem_prazo' }
  const left = daysBetween(today, e.end)
  const total = Math.max(1, daysBetween(e.start, e.end))
  const pct = Math.min(100, Math.max(0, Math.round(((total - Math.max(0, left)) / total) * 100)))
  const inExtended = e.extended && today > e.normal && left >= 0
  return { status: left < 0 ? 'vencida' : left <= 30 ? 'acabando' : 'ativa', end: e.end, daysLeft: left, pct, inExtended }
}

/* ---------------- validade de documento ---------------- */
export type ExpiryStatus = 'ok' | 'vencendo' | 'vencido' | 'sem_validade'
/** vencendo = vence em até 60 dias (dá tempo de renovar CNH, passaporte…) */
export function expiryStatus(d: Doc, today = todayBR()): { status: ExpiryStatus; daysLeft?: number } {
  const x = d.data?.expires
  if (!x) return { status: 'sem_validade' }
  const left = daysBetween(today, x)
  return { status: left < 0 ? 'vencido' : left <= 60 ? 'vencendo' : 'ok', daysLeft: left }
}

/* ---------------- busca e filtros ---------------- */
export function searchText(d: Doc) {
  const x = d.data || ({} as DocData), w = x.warranty || {}
  return norm([d.title, catOf(x.category).name, x.type, x.holder, x.number, x.issuer, x.notes, ...(x.tags || []), x.text, w.product, w.store, w.serial, x.file?.name].filter(Boolean).join(' '))
}
export type DocFilter = { q?: string; category?: string; holder?: string; type?: string; onlyWarranty?: boolean; attention?: boolean; missingFile?: boolean }
export function filterDocs<T extends Doc>(docs: T[], f: DocFilter, today = todayBR()): T[] {
  const words = norm(f.q).split(/\s+/).filter(Boolean)
  return docs.filter((d) => {
    if (f.category && d.data?.category !== f.category) return false
    if (f.holder && norm(d.data?.holder) !== norm(f.holder)) return false
    if (f.type && norm(d.data?.type) !== norm(f.type)) return false
    if (f.onlyWarranty && !hasWarranty(d)) return false
    if (f.missingFile && d.data?.file) return false
    if (f.attention) {
      const e = expiryStatus(d, today).status, w = hasWarranty(d) ? warrantyStatus(d, today).status : null
      if (!(e === 'vencendo' || e === 'vencido' || w === 'acabando')) return false
    }
    if (words.length) { const h = searchText(d); if (!words.every((w) => h.includes(w))) return false }
    return true
  })
}

/** o que pede atenção: documento vencendo/vencido, garantia acabando, documento sem arquivo */
export function docAlerts(docs: Doc[], today = todayBR()) {
  const out: { id: string; kind: 'vencido' | 'vencendo' | 'garantia' | 'sem_arquivo'; title: string; detail: string; date?: string }[] = []
  for (const d of docs) {
    const e = expiryStatus(d, today)
    if (e.status === 'vencido') out.push({ id: d.id, kind: 'vencido', title: `${d.title} venceu`, detail: `Venceu em ${brDate(d.data.expires)}`, date: d.data.expires })
    else if (e.status === 'vencendo') out.push({ id: d.id, kind: 'vencendo', title: `${d.title} vence em ${e.daysLeft} dia${e.daysLeft === 1 ? '' : 's'}`, detail: `Validade ${brDate(d.data.expires)}`, date: d.data.expires })
    if (hasWarranty(d)) {
      const w = warrantyStatus(d, today)
      if (w.status === 'acabando') out.push({ id: d.id, kind: 'garantia', title: `Garantia de ${d.data.warranty?.product || d.title} acaba em ${w.daysLeft} dia${w.daysLeft === 1 ? '' : 's'}`, detail: `Até ${brDate(w.end)}`, date: w.end })
    }
    if (!d.data?.file) out.push({ id: d.id, kind: 'sem_arquivo', title: `${d.title}: falta o arquivo`, detail: 'Toque para anexar a foto ou o PDF' })
  }
  const order = { vencido: 0, garantia: 1, vencendo: 2, sem_arquivo: 3 }
  return out.sort((a, b) => order[a.kind] - order[b.kind] || String(a.date || '').localeCompare(String(b.date || '')))
}

/** nome de arquivo seguro para o Storage */
export function safeName(name: string) {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) : ''
  const base = norm(dot > 0 ? name.slice(0, dot) : name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'arquivo'
  return ext ? `${base}.${ext}` : base
}
export const filePath = (userId: string, docId: string, name: string) => `${userId}/${docId}/${Date.now().toString(36)}-${safeName(name)}`
