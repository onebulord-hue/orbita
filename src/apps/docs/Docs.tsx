import { useEffect, useMemo, useState } from 'react'
import { useEntries, type Entry } from '../../lib/entries'
import { brl } from '../../lib/format'
import { Empty, Fab } from '../../shell/ui'
import { Ico, IconBox } from '../../shell/icons'
import {
  DOC_CATS, brDate, catOf, dayOfISO, docAlerts, expiryStatus, filterDocs, hasWarranty, todayBR, warrantyStatus, type Doc, type WarrantyStatus,
} from '../../../supabase/functions/_shared/docs.ts'
import { DocForm } from './DocForm'
import { DocView } from './DocView'

export type DocsApi = ReturnType<typeof useEntries>
const W_LABEL: Record<WarrantyStatus, { t: string; c: string }> = {
  ativa: { t: 'Ativa', c: 'st-paid' }, acabando: { t: 'Acabando', c: 'st-late' }, vencida: { t: 'Vencida', c: 'st-future' }, sem_prazo: { t: 'Sem prazo', c: 'st-future' },
}

/** Documentos e garantias: arquivos na pasta privada, organizados por pasta, tipo e titular. */
export default function Docs() {
  const api = useEntries('docs', 3000)
  const docs = useMemo(() => api.items.filter((e) => e.kind === 'doc') as unknown as (Doc & Entry)[], [api.items])
  const today = todayBR()
  const [tab, setTab] = useState<'docs' | 'garantias'>('docs')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string>('')
  const [type, setType] = useState('')
  const [holder, setHolder] = useState('')
  const [wf, setWf] = useState<'ativas' | 'acabando' | 'vencidas' | 'todas'>('ativas')
  const [form, setForm] = useState<null | Partial<Entry>>(null)
  const [viewId, setViewId] = useState<string | null>(null)
  const [allAlerts, setAllAlerts] = useState(false)
  const view = docs.find((d) => d.id === viewId) || null

  // link "#doc=<id>" (vindo do Claude) abre o documento
  useEffect(() => {
    const m = location.hash.match(/doc=([0-9a-f-]{36})/)
    if (m) { setViewId(m[1]); history.replaceState(null, '', location.pathname + location.search) }
  }, [])

  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const d of docs) c[d.data?.category] = (c[d.data?.category] || 0) + 1; return c }, [docs])
  const holders = useMemo(() => [...new Set(docs.map((d) => d.data?.holder).filter(Boolean) as string[])].sort(), [docs])
  const types = useMemo(() => [...new Set(docs.filter((d) => !cat || d.data?.category === cat).map((d) => d.data?.type).filter(Boolean) as string[])].sort(), [docs, cat])
  const list = useMemo(() => filterDocs(docs, { q, category: cat || undefined, type: type || undefined, holder: holder || undefined }, today)
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)), [docs, q, cat, type, holder, today])
  const alerts = useMemo(() => docAlerts(docs, today), [docs, today])
  const missing = alerts.filter((a) => a.kind === 'sem_arquivo')
  const shownAlerts = alerts.filter((a) => a.kind !== 'sem_arquivo')

  const warr = useMemo(() => docs.filter(hasWarranty).map((d) => ({ d, w: warrantyStatus(d, today) })).sort((a, b) => String(a.w.end).localeCompare(String(b.w.end))), [docs, today])
  const wList = warr.filter(({ w }) => wf === 'todas' || (wf === 'ativas' ? w.status === 'ativa' || w.status === 'acabando' : wf === 'acabando' ? w.status === 'acabando' : w.status === 'vencida'))
    .filter(({ d }) => !q || filterDocs([d], { q }).length)
  const active = warr.filter(({ w }) => w.status === 'ativa' || w.status === 'acabando')
  const covered = active.reduce((s, { d }) => s + Number(d.amount || 0), 0)
  const extPaid = warr.reduce((s, { d }) => s + Number(d.data?.warranty?.ext_value || 0), 0)

  const pickCat = (c: string) => { setCat(cat === c ? '' : c); setType('') }
  const newDoc = (preset: Partial<Entry['data']> = {}) => setForm({ title: '', amount: null, data: { category: cat || 'outros', ...preset } })

  return (
    <div className="app-page docs">
      <nav className="fin-tabs two">
        <button className={tab === 'docs' ? 'on' : ''} onClick={() => setTab('docs')}><Ico name="folder" size={17} />Documentos<i className="cnt">{docs.length}</i></button>
        <button className={tab === 'garantias' ? 'on' : ''} onClick={() => setTab('garantias')}><Ico name="shield" size={17} />Garantias{active.length > 0 && <i className="cnt">{active.length}</i>}</button>
      </nav>

      <label className="st-q">
        <Ico name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'docs' ? 'Buscar: CNH, nota da geladeira, exame…' : 'Buscar produto, loja, nº de série…'} />
        {q && <button onClick={() => setQ('')} aria-label="Limpar busca"><Ico name="close" size={16} /></button>}
      </label>

      {tab === 'docs' && (
        <>
          {shownAlerts.length > 0 && !q && (
            <section className="card pend">
              <h4 className="sec-h">Atenção <span className="count">{shownAlerts.length}</span></h4>
              {(allAlerts ? shownAlerts : shownAlerts.slice(0, 3)).map((a) => (
                <button key={a.kind + a.id} className="row plain" onClick={() => setViewId(a.id)}>
                  <IconBox name={a.kind === 'garantia' ? 'shieldAlert' : 'alert'} tone={a.kind === 'vencido' ? 'neg' : 'warn'} />
                  <span className="row-main"><span className="row-title">{a.title}</span><span className="row-sub">{a.detail}</span></span>
                  <span className="chev"><Ico name="chevron" size={18} /></span>
                </button>
              ))}
              {shownAlerts.length > 3 && <button className="link small" onClick={() => setAllAlerts(!allAlerts)}>{allAlerts ? 'Mostrar menos' : `Ver todos (${shownAlerts.length})`}</button>}
            </section>
          )}

          <div className="doc-cats">
            {DOC_CATS.filter((c) => counts[c.id] || c.id === cat).map((c) => (
              <button key={c.id} className={`doc-cat ${cat === c.id ? 'on' : ''}`} onClick={() => pickCat(c.id)}>
                <Ico name={c.icon} size={20} /><span>{c.name}</span><b>{counts[c.id] || 0}</b>
              </button>
            ))}
          </div>

          {(types.length > 1 || holders.length > 1) && (
            <div className="st-chips">
              {types.length > 1 && types.map((t) => <button key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => setType(type === t ? '' : t)}>{t}</button>)}
              {holders.length > 1 && holders.map((h) => <button key={h} className={`chip ${holder === h ? 'on' : ''}`} onClick={() => setHolder(holder === h ? '' : h)}><Ico name="user" size={14} /> {h}</button>)}
            </div>
          )}

          {(cat || type || holder) && (
            <div className="st-active">
              <span className="muted small">{list.length} documento{list.length === 1 ? '' : 's'}{cat ? ` em ${catOf(cat).name}` : ''}</span>
              <button className="link small" onClick={() => { setCat(''); setType(''); setHolder('') }}>Limpar filtros</button>
            </div>
          )}

          {!api.loading && docs.length === 0 && <Empty icon="folder" text="Guarde aqui RG, CNH, notas fiscais, exames, contratos… Toque em + ou mande o arquivo para o Claude: “guarda essa nota fiscal da geladeira, garantia de 1 ano”." />}
          {docs.length > 0 && list.length === 0 && <Empty icon="search" text="Nada encontrado com essa busca ou filtro." />}
          <div className="group"><div className="card list">{list.map((d) => <DocRow key={d.id} d={d} today={today} onClick={() => setViewId(d.id)} />)}</div></div>
          {missing.length > 0 && !q && !cat && <p className="muted small center"><Ico name="clip" size={13} /> {missing.length} documento{missing.length === 1 ? '' : 's'} ainda sem arquivo</p>}
          <Fab onClick={() => newDoc()} />
        </>
      )}

      {tab === 'garantias' && (
        <>
          <div className="hero-card">
            <span className="muted small">Garantias valendo</span>
            <div className="hero-value">{active.length}<small className="muted"> de {warr.length}</small></div>
            <div className="stats-row">
              <div className="stat"><span className="stat-label">Valor protegido</span><span className="stat-value">{brl(covered)}</span></div>
              <div className="stat"><span className="stat-label">Pago em garantia estendida</span><span className="stat-value">{brl(extPaid)}</span></div>
            </div>
          </div>
          <div className="seg">
            {([['ativas', 'Valendo'], ['acabando', 'Acabando'], ['vencidas', 'Vencidas'], ['todas', 'Todas']] as const).map(([k, l]) => (
              <button key={k} className={wf === k ? 'on' : ''} onClick={() => setWf(k)}>{l}</button>
            ))}
          </div>
          {warr.length === 0 && <Empty icon="shield" text="Cadastre a nota fiscal com o tempo de garantia e o Órbita avisa antes de acabar. Toque em + ou mande a nota para o Claude." />}
          {warr.length > 0 && wList.length === 0 && <Empty icon="shield" text="Nenhuma garantia nesse filtro." />}
          <div className="warr-list">
            {wList.map(({ d, w }) => (
              <button key={d.id} className="warr" onClick={() => setViewId(d.id)}>
                <div className="warr-top">
                  <IconBox name="shield" tone={w.status === 'acabando' ? 'warn' : w.status === 'vencida' ? undefined : 'accent'} />
                  <span className="row-main">
                    <span className="row-title">{d.data.warranty?.product || d.title}</span>
                    <span className="row-sub">{[d.data.warranty?.store || d.data.issuer, `comprado em ${brDate(dayOfISO(d.occurred_at))}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  {Number(d.amount) > 0 && <span className="row-amount">{brl(Number(d.amount))}</span>}
                </div>
                {w.end && <div className={`warr-bar ${w.status}`}><div style={{ width: `${w.pct}%` }} /></div>}
                <div className="warr-foot">
                  <span className={`status ${W_LABEL[w.status].c}`}>{W_LABEL[w.status].t}{w.inExtended ? ' · estendida' : ''}</span>
                  <span className="muted small">{w.status === 'vencida' ? `Acabou em ${brDate(w.end)}` : w.end ? `Até ${brDate(w.end)} · ${w.daysLeft} dia${w.daysLeft === 1 ? '' : 's'}` : ''}</span>
                  {!d.data.file && <span className="status st-late"><Ico name="clip" size={11} /> sem nota</span>}
                </div>
              </button>
            ))}
          </div>
          <Fab onClick={() => newDoc({ category: 'notas', type: 'Nota fiscal', warranty: { months: 12 } })} />
        </>
      )}

      {form && <DocForm value={form} holders={holders} api={api} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); setViewId(id) }} />}
      {view && !form && <DocView d={view} api={api} onClose={() => setViewId(null)} onEdit={() => setForm(view)} />}
    </div>
  )
}

function DocRow({ d, today, onClick }: { d: Doc; today: string; onClick: () => void }) {
  const c = catOf(d.data?.category)
  const e = expiryStatus(d, today)
  const w = hasWarranty(d) ? warrantyStatus(d, today) : null
  const sub = [d.data?.type, d.data?.holder, d.data?.issuer].filter(Boolean).join(' · ')
  return (
    <button className="row sub" onClick={onClick}>
      <IconBox name={c.icon} />
      <span className="row-main">
        <span className="row-title">{d.title}</span>
        <span className="row-sub">
          {sub && <span>{sub}</span>}
          {e.status === 'vencido' && <span className="status st-late">Vencido</span>}
          {e.status === 'vencendo' && <span className="status st-open">Vence em {e.daysLeft} dia{e.daysLeft === 1 ? '' : 's'}</span>}
          {w && w.status !== 'sem_prazo' && <span className={`status ${W_LABEL[w.status].c}`}><Ico name="shield" size={11} /> Garantia {w.status === 'vencida' ? 'vencida' : `até ${brDate(w.end)}`}</span>}
          {!d.data?.file && <span className="status st-future"><Ico name="clip" size={11} /> sem arquivo</span>}
        </span>
      </span>
      <span className="chev"><Ico name="chevron" size={18} /></span>
    </button>
  )
}
