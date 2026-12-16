import { useMemo, useState } from 'react'
import type { Entry } from '../../lib/entries'
import { brl, dayLabel, monthLabel } from '../../lib/format'
import { Empty, Sheet, Stat } from '../../shell/ui'
import { Ico, catIcon } from '../../shell/icons'
import { UNKNOWN, addDays, addMonths, shortDay, statement, statementTotals, todayBRT, type Row, type StatementLine } from '../../../supabase/functions/_shared/money.ts'
import { BankBadge } from './banks'
import { TxRow } from './TxRow'

type PeriodMode = 'mes' | '7' | '30' | '90' | 'ano' | 'datas'
type Kind = 'tudo' | 'gastos' | 'entradas' | 'outros'
const PERIOD_CHIPS: [PeriodMode, string][] = [['mes', 'Mês'], ['7', '7 dias'], ['30', '30 dias'], ['90', '3 meses'], ['ano', 'Ano'], ['datas', 'Escolher datas']]
const KINDS: [Kind, string][] = [['tudo', 'Tudo'], ['gastos', 'Gastos'], ['entradas', 'Entradas'], ['outros', 'Outros']]
const lastDay = (k: string) => addDays(`${addMonths(k, 1)}-01`, -1)
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const PAGE = 120

export function Statement({ rows, byId, sources, month: initMonth, onOpen }: {
  rows: Row[]; byId: Map<string, Entry>; sources: Entry[]; month: string; onOpen: (e: Entry) => void
}) {
  const today = todayBRT()
  const [mode, setMode] = useState<PeriodMode>('mes')
  const [month, setMonth] = useState(initMonth)
  const [year, setYear] = useState(Number(today.slice(0, 4)))
  const [from, setFrom] = useState(addDays(today, -29))
  const [to, setTo] = useState(today)
  const [kind, setKind] = useState<Kind>('tudo')
  const [q, setQ] = useState('')
  const [cats, setCats] = useState<string[]>([])
  const [srcs, setSrcs] = useState<string[]>([])
  const [onlyPending, setOnlyPending] = useState(false)
  const [sort, setSort] = useState<'data' | 'valor'>('data')
  const [filters, setFilters] = useState(false)
  const [allCats, setAllCats] = useState(false)
  const [limit, setLimit] = useState(PAGE)

  const range = useMemo(() => {
    if (mode === 'mes') return { from: `${month}-01`, to: lastDay(month), label: monthLabel(month) }
    if (mode === 'ano') return { from: `${year}-01-01`, to: `${year}-12-31`, label: String(year) }
    if (mode === 'datas') { const [a, b] = from <= to ? [from, to] : [to, from]; return { from: a, to: b, label: `${shortDay(a)} a ${shortDay(b)}` } }
    const n = Number(mode)
    return { from: addDays(today, -(n - 1)), to: today, label: n === 90 ? 'Últimos 3 meses' : `Últimos ${n} dias` }
  }, [mode, month, year, from, to, today])

  // tudo do período (antes dos filtros): base para as listas de escolha
  const base = useMemo(() => statement(rows, range.from, range.to), [rows, range])
  const lines = useMemo(() => {
    const words = norm(q.trim()).split(/\s+/).filter(Boolean)
    const out = base.filter((l) => {
      const r = l.row, d = r.data || {}
      if (kind === 'gastos' && r.kind !== 'expense' && r.kind !== 'refund') return false
      if (kind === 'entradas' && r.kind !== 'income') return false
      if (kind === 'outros' && l.flow !== 'neutral') return false
      if (cats.length && !cats.includes(d.category || 'Outros')) return false
      if (srcs.length && ![d.card_id, d.account_id, d.from_account_id, d.to_account_id].some((id) => id && srcs.includes(id))) return false
      if (onlyPending && (l.flow === 'neutral' || (d.counterpart && d.counterpart !== UNKNOWN && (d.card_id || d.account_id)))) return false
      if (words.length) {
        const hay = norm([r.title, d.category, d.counterpart, d.method, byId.get(d.card_id || d.account_id)?.title, byId.get(d.from_account_id)?.title, byId.get(d.to_account_id)?.title, brl(l.amount)].filter(Boolean).join(' '))
        if (!words.every((w) => hay.includes(w))) return false
      }
      return true
    })
    return sort === 'valor' ? [...out].sort((a, b) => b.amount - a.amount) : out
  }, [base, kind, cats, srcs, onlyPending, q, sort, byId])
  const tot = useMemo(() => statementTotals(lines), [lines])
  const catRank = Object.entries(tot.byCat).sort((a, b) => b[1] - a[1])
  const maxCat = catRank[0]?.[1] || 1
  const catOptions = useMemo(() => {
    const count: Record<string, number> = {}
    for (const l of base) if (l.flow !== 'neutral') { const c = l.row.data?.category || 'Outros'; count[c] = (count[c] || 0) + 1 }
    return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([c]) => c)
  }, [base])
  const groups = useMemo(() => {
    const g = new Map<string, StatementLine[]>()
    for (const l of lines.slice(0, limit)) { if (!g.has(l.day)) g.set(l.day, []); g.get(l.day)!.push(l) }
    return [...g.entries()]
  }, [lines, limit])
  const dayNet = (ls: StatementLine[]) => ls.reduce((s, l) => s + (l.flow === 'in' ? l.amount : l.flow === 'out' ? -l.amount : 0), 0)

  const nFilters = cats.length + srcs.length + (onlyPending ? 1 : 0) + (sort === 'valor' ? 1 : 0)
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => { set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]); setLimit(PAGE) }
  const clearAll = () => { setCats([]); setSrcs([]); setOnlyPending(false); setSort('data'); setQ(''); setKind('tudo'); setLimit(PAGE) }
  const step = (d: number) => { if (mode === 'mes') setMonth(addMonths(month, d)); else if (mode === 'ano') setYear(year + d); setLimit(PAGE) }

  return (
    <>
      <div className="st-period">
        <div className="st-chips">
          {PERIOD_CHIPS.map(([m, l]) => (
            <button key={m} className={`chip ${mode === m ? 'on' : ''}`} onClick={() => { setMode(m); setLimit(PAGE) }}>{l}</button>
          ))}
        </div>
        {(mode === 'mes' || mode === 'ano') && (
          <div className="month-nav compact">
            <button className="icon-btn" onClick={() => step(-1)} aria-label="Anterior"><Ico name="back" size={18} stroke={2} /></button>
            <strong>{range.label}</strong>
            <button className="icon-btn" onClick={() => step(1)} aria-label="Próximo"><Ico name="chevron" size={18} stroke={2} /></button>
          </div>
        )}
        {mode === 'datas' && (
          <div className="two">
            <label className="st-date">De<input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
            <label className="st-date">Até<input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          </div>
        )}
      </div>

      <div className="hero-card finance st-sum">
        <span className="muted small">{range.label} · {lines.length} lançamento{lines.length === 1 ? '' : 's'}{nFilters || q || kind !== 'tudo' ? ' (filtrado)' : ''}</span>
        <div className="stats-row three">
          <Stat label="Entrou" value={brl(tot.income)} tone="pos" />
          <Stat label="Saiu" value={brl(tot.expense)} tone="neg" />
          <Stat label="Saldo" value={brl(tot.balance)} tone={tot.balance < 0 ? 'neg' : undefined} />
        </div>
        {tot.refunds > 0 && <span className="muted small">"Saiu" já desconta {brl(tot.refunds)} de estornos</span>}
      </div>

      <div className="st-search">
        <label className="st-q">
          <Ico name="search" size={18} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }} placeholder="Buscar lançamento, loja, valor…" />
          {q && <button onClick={() => setQ('')} aria-label="Limpar busca"><Ico name="close" size={16} /></button>}
        </label>
        <button className={`st-filter-btn ${nFilters ? 'on' : ''}`} onClick={() => setFilters(true)} aria-label="Filtros">
          <Ico name="filter" size={19} />{nFilters > 0 && <i className="badge">{nFilters}</i>}
        </button>
      </div>

      <div className="seg">
        {KINDS.map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setLimit(PAGE) }}>{l}</button>)}
      </div>

      {(cats.length > 0 || srcs.length > 0 || onlyPending || sort === 'valor') && (
        <div className="st-active">
          {cats.map((c) => <button key={c} className="chip on" onClick={() => toggle(cats, setCats, c)}><Ico name={catIcon(c)} size={15} /> {c} <Ico name="close" size={14} /></button>)}
          {srcs.map((id) => <button key={id} className="chip on" onClick={() => toggle(srcs, setSrcs, id)}>{byId.get(id)?.title || 'Conta'} <Ico name="close" size={14} /></button>)}
          {onlyPending && <button className="chip on" onClick={() => setOnlyPending(false)}>Falta informação <Ico name="close" size={14} /></button>}
          {sort === 'valor' && <button className="chip on" onClick={() => setSort('data')}>Maior valor primeiro <Ico name="close" size={14} /></button>}
          <button className="link small" onClick={clearAll}>Limpar tudo</button>
        </div>
      )}

      {kind !== 'entradas' && kind !== 'outros' && catRank.length > 0 && (
        <section className="card">
          <div className="card-head"><h4>Para onde foi o dinheiro</h4><span className="muted small">toque para filtrar</span></div>
          {(allCats ? catRank : catRank.slice(0, 5)).map(([c, v]) => (
            <button className={`bar-row st-cat ${cats.includes(c) ? 'on' : ''}`} key={c} onClick={() => toggle(cats, setCats, c)}>
              <span className="bar-label"><Ico name={catIcon(c)} size={16} /> {c}</span>
              <div className="bar"><div style={{ width: `${(v / maxCat) * 100}%` }} /></div>
              <span className="bar-val">{brl(v)}<small> {tot.expense > 0 ? Math.round((v / tot.expense) * 100) : 0}%</small></span>
            </button>
          ))}
          {catRank.length > 5 && <button className="link small" onClick={() => setAllCats(!allCats)}>{allCats ? 'Mostrar menos' : `Ver todas (${catRank.length})`}</button>}
        </section>
      )}

      <section>
        {lines.length === 0 && (
          <Empty icon="list" text={base.length === 0 ? 'Nenhum lançamento neste período.' : 'Nada com esses filtros. Tente limpar a busca ou os filtros.'} />
        )}
        {sort === 'valor' ? (
          <div className="group">
            {lines.slice(0, limit).map((l) => <TxRow compact key={l.row.id + l.index} p={l} byId={byId} day={l.day} onClick={() => onOpen(l.row as unknown as Entry)} />)}
          </div>
        ) : groups.map(([d, ls]) => {
          const net = dayNet(ls)
          return (
            <div key={d} className="group">
              <div className="group-head split"><span>{dayLabel(d)}{d > today ? ' · agendado' : ''}</span>{net !== 0 && <span className={net > 0 ? 'pos' : ''}>{net > 0 ? '+ ' : '− '}{brl(Math.abs(net))}</span>}</div>
              {ls.map((l) => <TxRow compact key={l.row.id + l.index} p={l} byId={byId} onClick={() => onOpen(l.row as unknown as Entry)} />)}
            </div>
          )
        })}
        {lines.length > limit && <button className="btn block" onClick={() => setLimit(limit + PAGE)}>Mostrar mais ({lines.length - limit})</button>}
      </section>

      <Sheet open={filters} title="Filtros" onClose={() => setFilters(false)}>
        <div className="form">
          <span className="field-label">Ordenar</span>
          <div className="seg">
            <button className={sort === 'data' ? 'on' : ''} onClick={() => setSort('data')}>Mais recentes</button>
            <button className={sort === 'valor' ? 'on' : ''} onClick={() => setSort('valor')}>Maior valor</button>
          </div>
          {catOptions.length > 0 && <>
            <span className="field-label">Categoria</span>
            <div className="chips">
              {catOptions.map((c) => <button key={c} className={`chip ${cats.includes(c) ? 'on' : ''}`} onClick={() => toggle(cats, setCats, c)}><Ico name={catIcon(c)} size={16} /> {c}</button>)}
            </div>
          </>}
          {sources.length > 0 && <>
            <span className="field-label">Conta ou cartão</span>
            <div className="chips">
              {sources.map((s) => (
                <button key={s.id} className={`chip src ${srcs.includes(s.id) ? 'on' : ''}`} onClick={() => toggle(srcs, setSrcs, s.id)}>
                  <BankBadge e={s} size={22} icon={s.kind === 'card' ? 'card' : undefined} /> {s.title}
                </button>
              ))}
            </div>
          </>}
          <span className="field-label">Outros</span>
          <div className="chips">
            <button className={`chip ${onlyPending ? 'on' : ''}`} onClick={() => setOnlyPending(!onlyPending)}><Ico name="help" size={16} /> Só com informação faltando</button>
          </div>
          <button className="btn primary block" onClick={() => setFilters(false)}>Ver {lines.length} lançamento{lines.length === 1 ? '' : 's'}</button>
          {nFilters > 0 && <button className="btn block" onClick={() => { setCats([]); setSrcs([]); setOnlyPending(false); setSort('data') }}>Limpar filtros</button>}
        </div>
      </Sheet>
    </>
  )
}
