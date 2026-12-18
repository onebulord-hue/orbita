// Faturas mês a mês: um cartão sozinho ou todos juntos (barras empilhadas na cor de cada cartão).
// Mês = mês do VENCIMENTO da fatura (mesma regra do resto do app). Meses depois do atual = parcelas já lançadas.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Entry } from '../../lib/entries'
import { brl } from '../../lib/format'
import { addMonths, cardInvoices, monthOf, r2, todayBRT, type Card, type Row } from '../../../supabase/functions/_shared/money.ts'
import { colorOf } from './banks'
import { Ico } from '../../shell/icons'

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const mShort = (k: string) => MES[Number(k.slice(5, 7)) - 1]
const mLong = (k: string) => `${MES_LONGO[Number(k.slice(5, 7)) - 1]} de ${k.slice(0, 4)}`
const FUTURE = 3
const brl0 = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`)

/** escala "redonda" para o eixo: 3 linhas de grade */
function niceMax(v: number) {
  if (v <= 0) return 100
  const step = 10 ** Math.floor(Math.log10(v / 3))
  const s = [1, 2, 2.5, 5, 10].map((m) => m * step).find((x) => x * 3 >= v) || step * 10
  return s * 3
}

export function InvoiceChart({ rows, cards }: { rows: Row[]; cards: Card[] }) {
  const today = todayBRT()
  const now = monthOf(`${today}T12:00:00-03:00`)
  const [sel, setSel] = useState<string>('all')
  const [range, setRange] = useState<6 | 12>(6)
  const [pick, setPick] = useState<string>(now)
  const [list, setList] = useState(false)
  const [mode, setMode] = useState<'barras' | 'linhas'>(() => (localStorage.getItem('orb-inv-mode') as 'linhas') || 'barras')
  const chooseMode = (m: 'barras' | 'linhas') => { setMode(m); localStorage.setItem('orb-inv-mode', m) }
  // o gráfico acompanha a largura do cartão (texto fica do mesmo tamanho no celular e no iPad)
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(340)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const shown = sel === 'all' ? cards : cards.filter((c) => c.id === sel)
  const months = useMemo(() => Array.from({ length: range + FUTURE }, (_, i) => addMonths(now, i - range + 1)), [now, range])
  // total de cada cartão em cada mês (compras − estornos; nunca abaixo de zero na barra)
  const byCard = useMemo(() => {
    const m = new Map<string, Map<string, number>>()
    for (const c of cards) {
      const t = new Map<string, number>()
      for (const inv of cardInvoices(rows, c, today)) t.set(inv.key, Math.max(0, r2(inv.total)))
      m.set(c.id, t)
    }
    return m
  }, [rows, cards, today])
  const val = (cid: string, k: string) => byCard.get(cid)?.get(k) || 0
  const total = (k: string) => r2(shown.reduce((s, c) => s + val(c.id, k), 0))

  const past = months.filter((k) => k < now)
  const withValue = past.filter((k) => total(k) > 0)
  const avg = withValue.length ? r2(withValue.reduce((s, k) => s + total(k), 0) / withValue.length) : 0
  const top = [...months.filter((k) => k <= now)].sort((a, b) => total(b) - total(a))[0]
  // nas linhas cada cartão é uma linha própria; o total aparece como mais uma linha quando são vários
  const max = niceMax(Math.max(...months.map(total), avg))

  // geometria (viewBox; a largura acompanha a tela)
  const H = W > 600 ? 220 : 170, L = 48, B = 22, T = 10
  const plotW = W - L - 4, plotH = H - B - T
  const slot = plotW / months.length
  const bw = Math.min(W > 600 ? 40 : 26, slot * 0.62)
  const y = (v: number) => T + plotH - (v / max) * plotH

  const pk = months.includes(pick) ? pick : now
  const prev = addMonths(pk, -1)
  const diff = r2(total(pk) - total(prev))
  const pct = total(prev) > 0 ? Math.round((diff / total(prev)) * 100) : null

  return (
    <section className="card inv-chart">
      <div className="inv-head">
        <div>
          <h4>Faturas mês a mês</h4>
          <span className="muted small">pelo mês em que a fatura vence</span>
        </div>
        <div className="inv-ctrls">
          <div className="seg mini icons" aria-label="Tipo de gráfico">
            <button className={mode === 'barras' ? 'on' : ''} onClick={() => chooseMode('barras')} title="Barras"><Ico name="bars" size={16} /> Barras</button>
            <button className={mode === 'linhas' ? 'on' : ''} onClick={() => chooseMode('linhas')} title="Linhas"><Ico name="lines" size={16} /> Linhas</button>
          </div>
          <div className="seg mini">
            <button className={range === 6 ? 'on' : ''} onClick={() => setRange(6)}>6 meses</button>
            <button className={range === 12 ? 'on' : ''} onClick={() => setRange(12)}>12 meses</button>
          </div>
        </div>
      </div>

      {/* seletor = legenda: cada cartão com a sua cor */}
      <div className="chips inv-pick">
        {cards.length > 1 && <button className={`chip ${sel === 'all' ? 'on' : ''}`} onClick={() => setSel('all')}>Todos juntos</button>}
        {cards.map((c) => (
          <button key={c.id} className={`chip ${sel === c.id ? 'on' : ''}`} onClick={() => setSel(sel === c.id && cards.length > 1 ? 'all' : c.id)}>
            <i className="dot" style={{ background: colorOf(c as unknown as Entry) }} /> {c.title}
          </button>
        ))}
      </div>

      <div ref={box}>
      <svg className="inv-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Faturas de ${shown.map((c) => c.title).join(' e ')} nos últimos ${range} meses`}>
        {[0, 1, 2, 3].map((i) => {
          const v = (max / 3) * i, yy = y(v)
          return (
            <g key={i}>
              <line x1={L} x2={W - 2} y1={yy} y2={yy} className={i === 0 ? 'axis' : 'grid'} />
              <text x={L - 6} y={yy + 3.5} className="tick" textAnchor="end">{i === 0 ? '0' : brl0(v)}</text>
            </g>
          )
        })}
        {avg > 0 && (
          <g>
            <line x1={L} x2={W - 2} y1={y(avg)} y2={y(avg)} className="avg" />
            <text x={W - 4} y={y(avg) - 4} className="tick avg-t" textAnchor="end">média {brl0(avg)}</text>
          </g>
        )}
        {months.map((k, i) => {
          const cx = L + slot * i + slot / 2
          let acc = 0
          const segs = shown.map((c) => ({ c, v: val(c.id, k) })).filter((s) => s.v > 0)
          const fut = k > now
          return (
            <g key={k} className={`bar ${fut ? 'fut' : ''} ${k === pk ? 'sel' : ''}`} onClick={() => setPick(k)} onMouseEnter={() => setPick(k)}>
              <rect x={cx - slot / 2} y={T} width={slot} height={plotH + B} className="hit" />
              {mode === 'barras' && segs.map((s, j) => {
                const y0 = y(acc), y1 = y(acc + s.v)
                acc += s.v
                const last = j === segs.length - 1
                const h = Math.max(1, y0 - y1 - (j > 0 ? 2 : 0)) // 2px de respiro entre os cartões
                return last
                  ? <path key={s.c.id} d={roundTop(cx - bw / 2, y0 - (j > 0 ? 2 : 0) - h, bw, h, Math.min(4, h))} fill={colorOf(s.c as unknown as Entry)} />
                  : <rect key={s.c.id} x={cx - bw / 2} y={y0 - (j > 0 ? 2 : 0) - h} width={bw} height={h} fill={colorOf(s.c as unknown as Entry)} />
              })}
              <text x={cx} y={H - 6} className={`tick x ${k === now ? 'now' : ''}`} textAnchor="middle">{mShort(k)}</text>
            </g>
          )
        })}
        {mode === 'linhas' && (() => {
          const xs = months.map((_, i) => L + slot * i + slot / 2)
          const series = [
            ...shown.map((c) => ({ id: c.id, color: colorOf(c as unknown as Entry), v: (k: string) => val(c.id, k), total: false })),
            ...(shown.length > 1 ? [{ id: 'total', color: 'var(--text)', v: total, total: true }] : []),
          ]
          const nowIdx = months.indexOf(now)
          const pts = (f: (k: string) => number, from: number, to: number) => months.slice(from, to + 1).map((k, j) => `${xs[from + j]},${y(f(k))}`).join(' ')
          return series.map((s) => (
            <g key={s.id} className={`line ${s.total ? 'total' : ''}`} pointerEvents="none">
              <polyline points={pts(s.v, 0, nowIdx)} stroke={s.color} />
              <polyline points={pts(s.v, nowIdx, months.length - 1)} stroke={s.color} className="fut" />
              {months.map((k, i) => (
                <circle key={k} cx={xs[i]} cy={y(s.v(k))} r={k === pk ? 5.5 : 4} fill={s.color} className={k > now ? 'fut' : ''} />
              ))}
            </g>
          ))
        })()}
      </svg>
      </div>
      <div className="inv-key muted small">
        <span><i className={`sw fut ${mode}`} /> a vencer: parcelas já lançadas</span>
        {mode === 'linhas' && shown.length > 1 && <span><i className="sw total" /> total dos cartões</span>}
        <span><i className="sw avg" /> média dos meses fechados</span>
      </div>

      {/* mês escolhido (toque numa barra) */}
      <div className="inv-detail">
        <div className="inv-detail-top">
          <b>Fatura de {mLong(pk)}</b>
          <span className="inv-total">{brl(total(pk))}</span>
        </div>
        {shown.length > 1 && shown.map((c) => (
          <div key={c.id} className="inv-line">
            <span><i className="dot" style={{ background: colorOf(c as unknown as Entry) }} /> {c.title}</span>
            <span>{brl(val(c.id, pk))}</span>
          </div>
        ))}
        <div className="inv-cmp">
          {total(prev) === 0 && total(pk) === 0 ? <span className="muted">Nada lançado neste mês.</span>
            : total(prev) === 0 ? <span className="muted">Sem fatura no mês anterior para comparar.</span>
            : diff === 0 ? <span className="muted">Igual a {mShort(prev)}.</span>
            : (
              <span className={diff > 0 ? 'up' : 'down'}>
                <Ico name={diff > 0 ? 'up' : 'down'} size={14} /> {brl(Math.abs(diff))} {diff > 0 ? 'a mais' : 'a menos'} que {mShort(prev)}{pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}
              </span>
            )}
          {avg > 0 && pk <= now && total(pk) > 0 && (
            <span className="muted"> · {total(pk) > avg ? `${brl(r2(total(pk) - avg))} acima da média` : `${brl(r2(avg - total(pk)))} abaixo da média`}</span>
          )}
        </div>
      </div>

      <div className="inv-stats">
        <div><span className="muted small">Média por mês</span><b>{avg ? brl(avg) : '—'}</b></div>
        <div><span className="muted small">Maior fatura</span><b>{top && total(top) ? `${brl(total(top))}` : '—'}</b>{top && total(top) ? <span className="muted small">{mShort(top)}/{top.slice(2, 4)}</span> : null}</div>
        <div><span className="muted small">A vencer</span><b>{brl(r2(months.filter((k) => k > now).reduce((s, k) => s + total(k), 0)))}</b><span className="muted small">próximos {FUTURE} meses</span></div>
      </div>

      <button className="link small" onClick={() => setList(!list)}>{list ? 'Esconder lista' : 'Ver em lista'}</button>
      {list && (
        <table className="inv-table">
          <thead><tr><th>Mês</th>{shown.length > 1 && shown.map((c) => <th key={c.id}>{(c.title || '').replace(/^Cart[aã]o\s+/i, '')}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {[...months].reverse().map((k) => (
              <tr key={k} className={k > now ? 'fut' : ''} onClick={() => setPick(k)}>
                <td>{mShort(k)}/{k.slice(2, 4)}</td>
                {shown.length > 1 && shown.map((c) => <td key={c.id}>{brl(val(c.id, k))}</td>)}
                <td><b>{brl(total(k))}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** barra com só o topo arredondado (a base fica reta, encostada no eixo) */
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}
