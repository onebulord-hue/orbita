import type { Entry } from '../../lib/entries'
import { brl } from '../../lib/format'
import { SourceTag } from '../../shell/ui'
import { IconBox, catIcon } from '../../shell/icons'
import { UNKNOWN, dayOf, shortDay, todayBRT, type Parcel } from '../../../supabase/functions/_shared/money.ts'
import { colorOf } from './banks'

const iconOf = (e: Entry, plus: boolean) => (e.kind === 'refund' ? 'undo' : e.data?.category ? catIcon(e.data.category) : plus ? 'cash' : 'package')

/** linha de lançamento (resumo e extrato); `day` mostra a data na linha */
export function TxRow({ p, byId, onClick, day, compact }: { p: Parcel; byId: Map<string, Entry>; onClick: () => void; day?: string; compact?: boolean }) {
  const e = p.row as unknown as Entry
  const d = e.data || {}
  const when = day ? `${shortDay(day)} · ` : ''
  const sched = !!d.scheduled && !d.card_id && dayOf(e.occurred_at) > todayBRT() // agendado na conta: ainda não mexeu no saldo
  const schedTag = sched ? <span className="status st-auto">agendado {shortDay(dayOf(e.occurred_at))}</span> : null
  if (e.kind === 'transfer' || e.kind === 'invoice_payment' || e.kind === 'adjust') {
    const title = e.kind === 'transfer' ? `${byId.get(d.from_account_id)?.title || '?'} → ${byId.get(d.to_account_id)?.title || '?'}`
      : e.kind === 'invoice_payment' ? `Fatura ${byId.get(d.card_id)?.title || 'do cartão'}` : `Ajuste · ${byId.get(d.account_id)?.title || 'conta'}`
    const sub = e.kind === 'transfer' ? 'Transferência' : e.kind === 'invoice_payment' ? `Pago com ${byId.get(d.account_id)?.title || 'conta'}` : 'Correção de saldo'
    const sign = e.kind === 'adjust' ? (Number(e.amount) > 0 ? '+ ' : '− ') : ''
    return (
      <button className="row" onClick={onClick}>
        <IconBox name={e.kind === 'transfer' ? 'transfer' : e.kind === 'invoice_payment' ? 'bill' : 'scale'} />
        <span className="row-main">
          <span className="row-title">{title}</span>
          <span className="row-sub">{when}{sub} · não conta no mês {schedTag}{!compact && <SourceTag source={e.source} />}</span>
        </span>
        <span className="row-amount muted">{sign}{brl(p.amount)}</span>
      </button>
    )
  }
  const src = byId.get(d.card_id || d.account_id)
  const plus = e.kind === 'income' || e.kind === 'refund'
  const pending = !d.counterpart || d.counterpart === UNKNOWN || (!d.card_id && !d.account_id)
  return (
    <button className="row" onClick={onClick}>
      <IconBox name={iconOf(e, plus)} />
      <span className="row-main">
        <span className="row-title">{e.title || d.category}{p.total > 1 && <span className="muted"> · {p.index}/{p.total}</span>}</span>
        <span className="row-sub">
          {when}
          {src ? <span className="src-tag" style={{ ['--bank' as any]: colorOf(src) }}>{src.title}</span> : null}
          {d.counterpart && d.counterpart !== UNKNOWN && <>{src ? ' · ' : ''}{e.kind === 'income' ? 'de ' : e.kind === 'refund' ? 'estorno · ' : ''}{d.counterpart}</>}
          {schedTag}
          {pending && <span className="status st-late">falta info</span>}
          {!compact && <SourceTag source={e.source} />}
        </span>
      </span>
      <span className={`row-amount ${plus ? 'pos' : 'neg'}`}>{plus ? '+' : '−'} {brl(p.amount)}</span>
    </button>
  )
}
