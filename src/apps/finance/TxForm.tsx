import { useMemo, useState, type ReactNode } from 'react'
import type { Entry } from '../../lib/entries'
import { brl } from '../../lib/format'
import { Sheet } from '../../shell/ui'
import {
  EXPENSE_METHODS, INCOME_METHODS, PERIODS, UNKNOWN, addDays, addMonths, analyze, brt, dayOf, draftToRow, fillDefaults, invoiceDates, missingFields, monthName, openInvoiceKey, pad, todayBRT,
  type Card, type Draft, type NewRow, type Row, type TxKind,
} from '../../../supabase/functions/_shared/money.ts'
import { SourcePicker, sourceOf, type Source } from './banks'
import { EXPENSE_CATS, INCOME_CATS, moneyInput, parseMoney } from './cats'
import { Ico, catIcon } from '../../shell/icons'

type WhenSel = 'agora' | 'hoje' | 'ontem' | 'anteontem' | 'outro'
const TITLES: Record<TxKind, string> = { expense: 'Novo gasto', income: 'Nova entrada', transfer: 'Transferência entre contas', refund: 'Estorno / devolução' }
const KEEP = ['recurring_app', 'recurring_id', 'ref_month']

function Field({ label, need, hint, children }: { label: string; need?: boolean; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className={`field ${need ? 'need' : ''}`}>
      <span className="field-label">{label}{need && <b> · obrigatório</b>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

/**
 * Formulário único de lançamento (novo ou edição). Aplica as regras de money.ts:
 * tudo obrigatório, "Não sei" para quem, dia + turno, prévia do efeito e aviso de repetido.
 */
export function TxForm({ rows, accounts, cards, init = 'expense', edit, presetCard, presetInvoice, onClose, onSave }: {
  rows: Row[]; accounts: Entry[]; cards: Entry[]; init?: TxKind; edit?: Entry; presetCard?: string; presetInvoice?: string
  onClose: () => void; onSave: (row: NewRow, id?: string) => Promise<void>
}) {
  const e = edit
  const today = todayBRT()
  const eDay = e ? dayOf(e.occurred_at) : today
  const [kind, setKind] = useState<TxKind>((e?.kind as TxKind) || init)
  const [amount, setAmount] = useState(e ? moneyInput(Number(e.amount)) : '')
  const [title, setTitle] = useState(e?.title && e.kind !== 'transfer' ? e.title : '')
  const [category, setCategory] = useState<string>(e?.data?.category || '')
  const [src, setSrc] = useState<Source>(e ? sourceOf(e.data) : presetCard ? { type: 'card', id: presetCard } : null)
  const [invoice, setInvoice] = useState(presetInvoice || '') // '' = pela data da compra
  const [from, setFrom] = useState<Source>(e?.data?.from_account_id ? { type: 'account', id: e.data.from_account_id } : null)
  const [to, setTo] = useState<Source>(e?.data?.to_account_id ? { type: 'account', id: e.data.to_account_id } : null)
  const [method, setMethod] = useState<string>(e?.data?.method && !/cr[eé]dito/i.test(e.data.method) ? e.data.method : '')
  const [inst, setInst] = useState(Number(e?.data?.installments) || 1)
  const [who, setWho] = useState<string>(e?.data?.counterpart || '')
  const [whenSel, setWhenSel] = useState<WhenSel>(
    !e ? 'agora' : eDay === today ? 'hoje' : eDay === addDays(today, -1) ? 'ontem' : eDay === addDays(today, -2) ? 'anteontem' : 'outro')
  const [otherDay, setOtherDay] = useState(eDay)
  const [period, setPeriod] = useState<string>(e?.data?.period || '')
  const [time, setTime] = useState<string>(() => {
    if (!e) return ''
    if (e.data?.time) return e.data.time
    if (e.data?.period) return ''
    const p = brt(e.occurred_at) // lançamento antigo sem turno: mantém a hora que já tinha
    return `${pad(p.h)}:${pad(p.min)}`
  })
  const [tried, setTried] = useState(false)
  const [dupOk, setDupOk] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const acct = accounts.find((a) => a.id === src?.id)
  const isWallet = acct?.data?.bank === 'Carteira'
  const card = src?.type === 'card' ? (cards.find((c) => c.id === src.id) as unknown as Card | undefined) : undefined
  const cardExpense = kind === 'expense' && !!card
  const inv = cardExpense ? invoice : ''
  // fatura escolhida: a compra fica num dia dentro do ciclo dela (véspera do fechamento)
  const invDay = inv && card ? addDays(invoiceDates(inv, card).closes, -1) : ''
  const pickedDay = whenSel === 'agora' || whenSel === 'hoje' ? today : whenSel === 'ontem' ? addDays(today, -1) : whenSel === 'anteontem' ? addDays(today, -2) : otherDay
  const day = invDay || pickedDay
  const future = cardExpense && (!!inv || day > today) // vale só para uma fatura, com uma parcela
  const v = parseMoney(amount)
  const invOptions = card ? Array.from({ length: 25 }, (_, i) => addMonths(openInvoiceKey(card, today), i)) : []
  if (inv && !invOptions.includes(inv)) invOptions.unshift(inv)

  const draft: Draft = kind === 'transfer'
    ? { kind, amount: v, from_account_id: from?.id, to_account_id: to?.id, day, period: whenSel === 'agora' ? 'agora' : period || undefined, time: whenSel === 'agora' ? undefined : time || undefined }
    : {
      kind, amount: v, title, category: category || undefined,
      account_id: src?.type === 'account' ? src.id : undefined, card_id: src?.type === 'card' ? src.id : undefined,
      method: method || undefined, installments: cardExpense ? (future ? 1 : inst) : undefined,
      counterpart: who, day, invoice: inv || undefined,
      period: future ? (inv ? 'nao_lembro' : period || undefined) : whenSel === 'agora' ? 'agora' : period || undefined,
      time: future || whenSel === 'agora' ? (future && !inv ? time || undefined : undefined) : time || undefined,
    }
  // só valor e conta/cartão são obrigatórios; o resto vem com padrão (forma Pix, 1x, quem "Não sei", turno "não lembro", categoria Outros)
  const final = fillDefaults(draft, rows, today).draft
  const miss = missingFields(final, rows, today)

  const build = (d: Draft): NewRow => {
    const row = draftToRow(d, rows)
    if (e) {
      const keep = Object.fromEntries(KEEP.filter((k) => e.data?.[k] !== undefined).map((k) => [k, e.data[k]]))
      // mesma compra, mesmo cartão e mesmo dia: continua na fatura em que já estava (inclusive se foi movida)
      if (row.data.card_id && row.data.card_id === e.data?.card_id && dayOf(row.occurred_at) === eDay && e.data?.invoice) row.data.invoice = e.data.invoice
      row.data = { ...keep, ...row.data }
    }
    return row
  }

  // prévia: aparece assim que há valor e conta/cartão
  const preview = useMemo(() => {
    const ready = v > 0 && (kind === 'transfer' ? from && to && from.id !== to.id : src)
    if (!ready) return null
    return analyze(rows, build({ ...final, day }), e?.id, today)
  }, [JSON.stringify(final), rows])

  const switchKind = (k: TxKind) => {
    setKind(k)
    setCategory('')
    setMethod(src?.type === 'account' && k !== 'transfer' ? 'Pix' : '')
    setDupOk(false)
    if ((k === 'income' || k === 'transfer') && src?.type === 'card') setSrc(null)
  }

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setTried(true)
    setErr('')
    if (miss.length) return
    if (preview?.duplicates.length && !dupOk) { setDupOk(true); return }
    setBusy(true)
    try {
      await onSave(build(final), e?.id)
      onClose()
    } catch (x: any) {
      setErr(x?.message || 'Não foi possível salvar')
    }
    setBusy(false)
  }

  const recent = useMemo(() => {
    const seen = new Set<string>()
    for (const r of rows) {
      const c = r.data?.counterpart
      if (r.kind === kind && c && c !== UNKNOWN && !seen.has(c)) seen.add(c)
      if (seen.size >= 6) break
    }
    return [...seen]
  }, [rows, kind])

  const need = (cond: boolean) => tried && cond
  const cats = kind === 'income' ? INCOME_CATS : EXPENSE_CATS
  const methods = kind === 'income' ? INCOME_METHODS : EXPENSE_METHODS
  const has = (s: string) => miss.some((m) => m.includes(s))

  return (
    <Sheet open title={e ? 'Editar lançamento' : TITLES[kind]} onClose={onClose}>
      <form className="form tx-form" onSubmit={save}>
        <div className="seg four">
          <button type="button" className={kind === 'expense' ? 'on neg' : ''} onClick={() => switchKind('expense')}>Gasto</button>
          <button type="button" className={kind === 'income' ? 'on pos' : ''} onClick={() => switchKind('income')}>Entrada</button>
          <button type="button" className={kind === 'transfer' ? 'on' : ''} onClick={() => switchKind('transfer')}>Transferir</button>
          <button type="button" className={kind === 'refund' ? 'on pos' : ''} onClick={() => switchKind('refund')}>Estorno</button>
        </div>
        {kind === 'transfer' && <p className="rule-note">Dinheiro entre as suas contas (inclui saque e depósito na Carteira). Não conta como entrada nem como gasto.</p>}
        {kind === 'refund' && <p className="rule-note">Dinheiro de uma compra que voltou (loja devolveu, amigo pagou a parte dele). Abate do gasto; não conta como entrada.</p>}

        <Field label="Valor" need={need(!(v > 0))}>
          <input className="big-input" inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(x) => { setAmount(x.target.value); setDupOk(false) }} autoFocus={!e} />
        </Field>

        {kind === 'transfer' ? (
          <>
            <Field label="Sai de" need={need(!from)}>
              <SourcePicker label="" accounts={accounts} cards={[]} allowCards={false} value={from} onChange={setFrom} />
            </Field>
            <Field label="Vai para" need={need(!to || to.id === from?.id)}>
              <SourcePicker label="" accounts={accounts.filter((a) => a.id !== from?.id)} cards={[]} allowCards={false} value={to} onChange={setTo} />
            </Field>
          </>
        ) : (
          <>
            <Field label={kind === 'income' ? 'O que é?' : kind === 'refund' ? 'O que foi devolvido?' : 'O que foi?'} hint={!title.trim() ? 'Opcional: se deixar vazio, usa o nome de quem ou a categoria.' : undefined}>
              <input placeholder={kind === 'income' ? 'Ex.: Salário de dezembro, venda do celular' : kind === 'refund' ? 'Ex.: Tênis devolvido, parte da pizza' : 'Ex.: Almoço, gasolina, tênis'} value={title} onChange={(x) => setTitle(x.target.value)} />
            </Field>
            <Field label={kind === 'income' ? 'Entrou em' : kind === 'refund' ? 'Voltou para' : 'Pago com'} need={need(has('conta'))}>
              <SourcePicker label="" accounts={accounts} cards={kind === 'income' ? [] : cards} allowCards={kind !== 'income'} value={src} onChange={(s) => { setSrc(s); setMethod(s?.type === 'account' ? (method || 'Pix') : ''); setDupOk(false) }} />
            </Field>
            {cardExpense && (
              <Field label="Fatura" hint={inv ? 'O valor entra inteiro nesta fatura, numa parcela só.' : 'A compra cai na fatura pelo dia de fechamento do cartão.'}>
                <select value={inv} onChange={(x) => { setInvoice(x.target.value); setDupOk(false) }}>
                  <option value="">Pela data da compra</option>
                  {invOptions.map((k) => <option key={k} value={k}>Fatura de {monthName(k)}</option>)}
                </select>
              </Field>
            )}
            {cardExpense && !future && (
              <Field label="Parcelas">
                <select value={inst} onChange={(x) => setInst(Number(x.target.value))}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i === 1 ? 'À vista (1x)' : `${i}x${v ? ' de ' + brl(v / i) : ''}`}</option>)}
                </select>
              </Field>
            )}
            {(kind === 'expense' || kind === 'income') && src?.type === 'account' && !isWallet && (
              <Field label={kind === 'income' ? 'Como recebeu?' : 'Como pagou?'}>
                <div className="chips">{methods.map((m) => <button type="button" key={m} className={`chip ${method === m ? 'on' : ''}`} onClick={() => setMethod(m)}>{m}</button>)}</div>
              </Field>
            )}
            <Field label={kind === 'refund' ? 'Categoria do gasto devolvido' : 'Categoria'} hint={!category ? 'Sem escolher, fica em Outros.' : undefined}>
              <div className="chips">
                {cats.map((c) => <button type="button" key={c} className={`chip ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}><Ico name={catIcon(c)} size={16} /> {c}</button>)}
              </div>
            </Field>
            <Field label={kind === 'income' ? 'Quem mandou?' : kind === 'refund' ? 'Quem devolveu?' : 'Onde / para quem?'} hint={who === UNKNOWN || !who.trim() ? 'Pode deixar vazio: fica como "Não sei" em Pendências para completar depois.' : undefined}>
              <input placeholder={kind === 'income' ? 'Ex.: Empresa X, cliente João, mãe' : 'Ex.: iFood, Posto Shell, João'} value={who === UNKNOWN ? '' : who} onChange={(x) => setWho(x.target.value)} />
              <div className="chips">
                {recent.map((c) => <button type="button" key={c} className={`chip ${who === c ? 'on' : ''}`} onClick={() => setWho(c)}>{c}</button>)}
                <button type="button" className={`chip unknown ${who === UNKNOWN ? 'on' : ''}`} onClick={() => setWho(UNKNOWN)}><Ico name="help" size={16} /> Não sei</button>
              </div>
            </Field>
          </>
        )}

        {!inv && <Field label="Quando?" need={need(has('dia'))} hint={cardExpense ? 'No cartão de crédito dá para escolher um dia futuro: vale só para aquela fatura, com uma parcela.' : day > today ? 'Agendado: só mexe no saldo da conta nesse dia.' : whenSel !== 'agora' && !period && !time ? 'Turno é opcional.' : undefined}>
          <div className="chips">
            {(['agora', 'hoje', 'ontem', 'anteontem', 'outro'] as WhenSel[]).filter((w) => w !== 'agora' || !e).map((w) => (
              <button type="button" key={w} className={`chip ${whenSel === w ? 'on' : ''}`} onClick={() => { setWhenSel(w); setDupOk(false) }}>
                {w === 'agora' && <Ico name="zap" size={15} />}{w === 'outro' && <Ico name="calendar" size={15} />} {{ agora: 'Agora', hoje: 'Hoje, mais cedo', ontem: 'Ontem', anteontem: 'Anteontem', outro: 'Outro dia' }[w]}
              </button>
            ))}
          </div>
          {whenSel === 'outro' && <input type="date" value={otherDay} onChange={(x) => { setOtherDay(x.target.value); setDupOk(false) }} />}
          {whenSel !== 'agora' && !(future && day > today) && (
            <>
              <div className="chips periods">
                {PERIODS.map((p) => (
                  <button type="button" key={p.id} className={`chip ${!time && period === p.id ? 'on' : ''}`} onClick={() => { setPeriod(p.id); setTime('') }}>
                    {p.label}{p.range && <small> {p.range}</small>}
                  </button>
                ))}
              </div>
              <label className="inline-field small">Sabe a hora exata?<input type="time" value={time} onChange={(x) => setTime(x.target.value)} /></label>
            </>
          )}
        </Field>}

        {preview && (
          <div className="preview">
            <span className="field-label">O que vai acontecer</span>
            <ul>{preview.effects.map((t, i) => <li key={i}>{t}</li>)}</ul>
            {preview.warnings.length > 0 && <ul className="warns">{preview.warnings.map((t, i) => <li key={i}><Ico name="alert" size={14} /> {t}</li>)}</ul>}
          </div>
        )}
        {tried && miss.length > 0 && <div className="error">Falta: {miss.join(' · ')}</div>}
        {dupOk && preview?.duplicates.length ? <div className="warn-box">Parece repetido: já existe um lançamento igual nesse dia (ou na mesma fatura). Toque de novo em salvar se for outro mesmo.</div> : null}
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Salvando…' : dupOk && preview?.duplicates.length ? 'Salvar mesmo assim' : e ? 'Salvar alterações' : 'Salvar'}</button>
      </form>
    </Sheet>
  )
}
