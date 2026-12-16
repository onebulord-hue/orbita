import { useMemo } from 'react'
import { addDays, cardInvoices, itemBRL, overview, pendings, recurringState, shortDay, todayBRT, type Card, type Row } from '../../supabase/functions/_shared/money.ts'
import { APPS } from '../apps/registry'
import { SUBS_CFG } from '../apps/Subscriptions'
import { FIXED_CFG } from '../apps/Fixed'
import { useEntries } from '../lib/entries'
import { brDate, dayOfISO, expiryStatus, hasWarranty, warrantyStatus, type Doc } from '../../supabase/functions/_shared/docs.ts'
import { brl, cap, greeting } from '../lib/format'
import { BrandBox, Ico, IconBox } from './icons'

type Due = { key: string; app: string; title: string; sub: string; amount: number; date: string; icon: string; brand?: boolean }

const daysTo = (d: string, today: string) => Math.round((Date.parse(d + 'T12:00:00') - Date.parse(today + 'T12:00:00')) / 86400e3)
const dueLabel = (d: string, today: string) => {
  const n = daysTo(d, today)
  return n < 0 ? { t: 'Atrasada', c: 'bad' } : n === 0 ? { t: 'Hoje', c: 'warn' } : n === 1 ? { t: 'Amanhã', c: 'warn' } : { t: `Em ${n} dias`, c: '' }
}

/** Tela inicial: saldo, apps e o que vence nos próximos dias. */
export function Home({ name, onOpen, wide }: { name: string; onOpen: (id: string) => void; wide?: boolean }) {
  const fin = useEntries('finance', 5000)
  const subs = useEntries('subscriptions')
  const fixed = useEntries('fixed')
  const docs = useEntries('docs', 3000)
  const rows = fin.items as unknown as Row[]
  const rec = useMemo(() => [...subs.items, ...fixed.items].filter((e) => e.kind === 'item') as unknown as Row[], [subs.items, fixed.items])
  const today = todayBRT()
  const ov = useMemo(() => overview(rows, rec, today), [rows, rec, today])
  const pend = useMemo(() => pendings(rows, rec, today).length, [rows, rec, today])
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])

  const dues = useMemo(() => {
    const out: Due[] = []
    const limit = addDays(today, 31)
    for (const r of rec) {
      if (r.data?.active === false) continue
      const st = recurringState(r, rows, today.slice(0, 7), today)
      if (!['atrasado', 'hoje', 'em_breve'].includes(st.state)) continue
      const cfg = r.app === 'fixed' ? FIXED_CFG : SUBS_CFG
      const src = byId.get(r.data?.card_id || r.data?.account_id)
      out.push({
        key: r.id, app: r.app || 'subscriptions', title: r.title || '', amount: itemBRL(r as unknown as Row), date: st.dueDate,
        sub: `${shortDay(st.dueDate)}${src ? ` · ${src.title}` : ''}`,
        icon: cfg.cats.find((c) => c.name === r.data?.category)?.icon || 'package', brand: r.app === 'subscriptions',
      })
    }
    for (const c of rows.filter((x) => x.kind === 'card' && !x.data?.archived) as Card[]) {
      for (const inv of cardInvoices(rows, c, today)) {
        if (inv.remaining <= 0 || inv.status === 'futura' || inv.status === 'paga') continue
        out.push({ key: c.id + inv.key, app: 'finance', title: `Fatura ${c.title?.replace(/^Cart[aã]o\s+/i, '')}`, sub: `${shortDay(inv.due)} · fatura ${inv.status === 'aberta' ? 'aberta' : 'fechada'}`, amount: inv.remaining, date: inv.due, icon: 'card' })
      }
    }
    // documentos que vencem e garantias que acabam no próximo mês
    for (const e of docs.items) {
      const d = e as unknown as Doc
      const x = expiryStatus(d, today)
      if (d.data?.expires && x.status !== 'sem_validade' && (x.daysLeft ?? 99) >= -7) out.push({ key: d.id + 'v', app: 'docs', title: d.title || 'Documento', sub: `Validade ${brDate(d.data.expires)}`, amount: 0, date: d.data.expires, icon: 'file' })
      if (hasWarranty(d)) {
        const w = warrantyStatus(d, today)
        if (w.end && (w.daysLeft ?? -1) >= 0) out.push({ key: d.id + 'g', app: 'docs', title: `Garantia: ${d.data.warranty?.product || d.title}`, sub: `Comprado em ${brDate(dayOfISO(d.occurred_at))}`, amount: 0, date: w.end, icon: 'shield' })
      }
    }
    return out.filter((d) => d.date <= limit).sort((a, b) => a.date.localeCompare(b.date)).slice(0, wide ? 8 : 5)
  }, [rows, rec, today, byId, wide, docs.items])

  const first = name.split(' ')[0] || 'você'

  const hero = (
    <button className="card hero home-hero" onClick={() => onOpen('finance')}>
      <span className="muted small">Saldo nas contas</span>
      <span className={`money-xl ${ov.inAccounts < 0 ? 'neg' : ''}`}>{brl(ov.inAccounts)}</span>
      <span className="split">
        <span><span className="muted small">Faturas a pagar</span><b>{brl(ov.owed)}</b></span>
        <span><span className="muted small">Livre de verdade</span><b className={ov.free < 0 ? 'neg' : 'pos'}>{brl(ov.free)}</b></span>
      </span>
      {pend > 0 && <span className="hero-alert"><Ico name="bell" size={15} /> {pend} pendência{pend === 1 ? '' : 's'} em Finanças <Ico name="chevron" size={15} /></span>}
    </button>
  )
  const apps = (
    <>
      <div className="section-t">Apps</div>
      <div className="apps">
        {APPS.filter((a) => !a.hidden).map((a) => (
          <button key={a.id} className="app" onClick={() => onOpen(a.id)}>
            <span className="app-ic"><Ico name={a.icon} size={27} stroke={1.7} /></span>
            <span>{a.name}</span>
          </button>
        ))}
      </div>
    </>
  )
  const upcoming = (
    <>
      <div className="section-t">Próximos vencimentos</div>
      {dues.length === 0 ? <div className="group empty-line muted small">Nada vencendo nos próximos 30 dias.</div> : (
        <div className="group">
          {dues.map((d) => {
            const l = dueLabel(d.date, today)
            return (
              <button key={d.key} className="row" onClick={() => onOpen(d.app)}>
                {d.brand ? <BrandBox name={d.title} icon={d.icon} /> : <IconBox name={d.icon} />}
                <span className="rm"><b>{d.title}</b><span className="muted small">{d.sub}</span></span>
                <span className="rr">{d.amount > 0 && <b>{brl(d.amount)}</b>}<span className={`pill ${l.c}`}>{l.t}</span></span>
              </button>
            )
          })}
        </div>
      )}
    </>
  )

  return (
    <div className={`home-page ${wide ? 'home-wide' : ''}`}>
      <header className="home-head">
        <div>
          <div className="muted small">{cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          <div className="hello">{greeting()}, {first}</div>
        </div>
        {!wide && <button className="avatar" onClick={() => onOpen('settings')} aria-label="Ajustes">{first[0]?.toUpperCase()}</button>}
      </header>
      {wide ? (
        <div className="home-cols"><div>{hero}{apps}</div><div>{upcoming}</div></div>
      ) : (<>{hero}{apps}{upcoming}</>)}
    </div>
  )
}
