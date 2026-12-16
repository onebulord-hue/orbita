import { useRef, useState } from 'react'
import type { Entry } from '../../lib/entries'
import { supabase } from '../../lib/supabase'
import { brl } from '../../lib/format'
import { Sheet } from '../../shell/ui'
import { Ico } from '../../shell/icons'
import { DOC_CATS, addMonthsDay, brDate, catOf, dayOfISO, todayBR, type DocData } from '../../../supabase/functions/_shared/docs.ts'
import { moneyInput, parseMoney } from '../finance/cats'
import { MAX_FILE, fileSize, removeDocFile, uploadDocFile } from '../../lib/docfiles'
import type { DocsApi } from './Docs'

const MONTHS = [3, 6, 12, 24]

/** Novo documento / editar. Arquivo (foto ou PDF) é opcional: dá para anexar depois. */
export function DocForm({ value, holders, api, onClose, onSaved }: {
  value: Partial<Entry>; holders: string[]; api: DocsApi; onClose: () => void; onSaved: (id: string) => void
}) {
  const d0 = (value.data || {}) as Partial<DocData>
  const w0 = d0.warranty || {}
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState(value.title || '')
  const [category, setCategory] = useState<string>(d0.category || 'outros')
  const [type, setType] = useState(d0.type || '')
  const [holder, setHolder] = useState(d0.holder || '')
  const [number, setNumber] = useState(d0.number || '')
  const [issuer, setIssuer] = useState(d0.issuer || '')
  const [date, setDate] = useState(value.occurred_at ? dayOfISO(value.occurred_at) : todayBR())
  const [expires, setExpires] = useState(d0.expires || '')
  const [amount, setAmount] = useState(moneyInput(value.amount))
  const [notes, setNotes] = useState(d0.notes || '')
  const [hasW, setHasW] = useState(!!d0.warranty)
  const [product, setProduct] = useState(w0.product || '')
  const store = w0.store || ''
  const [months, setMonths] = useState(w0.months ? String(w0.months) : '12')
  const [ext, setExt] = useState(w0.ext_months ? String(w0.ext_months) : '')
  const [extValue, setExtValue] = useState(moneyInput(w0.ext_value))
  const [serial, setSerial] = useState(w0.serial || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const cat = catOf(category)
  const wEnd = hasW && (Number(months) > 0 || Number(ext) > 0) ? addMonthsDay(addMonthsDay(date, Number(months) || 0), Number(ext) || 0) : ''

  const onFile = (f?: File | null) => {
    if (!f) return
    if (f.size > MAX_FILE) { setErr('Arquivo maior que 25 MB.'); return }
    setErr(''); setFile(f)
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) { setErr('Falta: nome do documento'); return }
    setBusy(true); setErr('')
    try {
      const data: DocData = {
        ...(d0 as DocData), category, type: type.trim() || undefined, holder: holder.trim() || undefined, number: number.trim() || undefined,
        issuer: issuer.trim() || undefined, expires: expires || undefined, notes: notes.trim() || undefined,
        warranty: hasW ? {
          product: product.trim() || title.trim(), store: store.trim() || issuer.trim() || undefined, months: Number(months) || undefined,
          ext_months: Number(ext) || undefined, ext_value: parseMoney(extValue) || undefined, serial: serial.trim() || undefined,
        } : undefined,
      }
      const row = { title: title.trim(), amount: parseMoney(amount) || null, occurred_at: new Date(`${date}T12:00:00-03:00`).toISOString(), data: JSON.parse(JSON.stringify(data)) }
      let id = value.id
      if (id) await api.update(id, row)
      else {
        const { data: saved, error } = await supabase.from('entries').insert({ app: 'docs', kind: 'doc', source: 'app', ...row }).select('id').single()
        if (error) throw error
        id = saved.id as string
      }
      if (file) {
        const f = await uploadDocFile(id!, file)
        await api.update(id!, { data: { ...row.data, file: f } })
        if (d0.file?.path) await removeDocFile(d0.file.path)
      }
      await api.reload()
      onSaved(id!)
    } catch (x) {
      setErr((x as Error).message || 'Não deu para salvar')
    } finally { setBusy(false) }
  }

  return (
    <Sheet open title={value.id ? 'Editar documento' : 'Novo documento'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <input ref={pick} type="file" hidden accept="image/*,application/pdf,.pdf,.xml,.doc,.docx,.xls,.xlsx,.txt" onChange={(e) => onFile(e.target.files?.[0])} />
        <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={(e) => onFile(e.target.files?.[0])} />
        {file ? (
          <div className="file-chip"><Ico name="clip" size={18} /><span className="row-main"><b>{file.name}</b><small className="muted">{fileSize(file.size)}</small></span><button type="button" onClick={() => setFile(null)} aria-label="Tirar arquivo"><Ico name="close" size={16} /></button></div>
        ) : (
          <div className="quick-row">
            <button type="button" className="btn soft" onClick={() => cam.current?.click()}><Ico name="camera" size={18} /> Tirar foto</button>
            <button type="button" className="btn soft" onClick={() => pick.current?.click()}><Ico name="upload" size={18} /> {d0.file ? 'Trocar arquivo' : 'Escolher arquivo'}</button>
          </div>
        )}
        {d0.file && !file && <p className="muted small">Arquivo atual: {d0.file.name}</p>}

        <label>Nome<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: CNH, Nota fiscal da geladeira, Exame de sangue" autoFocus={!value.id} /></label>

        <span className="field-label">Pasta</span>
        <div className="chips">
          {DOC_CATS.map((c) => <button type="button" key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => { setCategory(c.id); if (c.id === 'notas' && !value.id) setHasW(true) }}><Ico name={c.icon} size={16} /> {c.name}</button>)}
        </div>
        {cat.types.length > 0 && (
          <>
            <span className="field-label">Tipo</span>
            <div className="chips">{cat.types.map((t) => <button type="button" key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => setType(type === t ? '' : t)}>{t}</button>)}</div>
          </>
        )}
        {!(cat.types as readonly string[]).includes(type) && <label>Tipo (escreva se não estiver acima)<input value={type} onChange={(e) => setType(e.target.value)} placeholder="Opcional" /></label>}

        <label>De quem é<input value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Ex.: Eu, Maria, Pedro (opcional)" list="doc-holders" /></label>
        <datalist id="doc-holders">{holders.map((h) => <option key={h} value={h} />)}</datalist>

        <div className="two">
          <label>{category === 'notas' ? 'Data da compra' : 'Data de emissão'}<input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <label>Validade<input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
        </div>
        <div className="two">
          <label>Número<input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Opcional" /></label>
          <label>{category === 'notas' ? 'Valor da nota' : 'Valor'}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="R$ (opcional)" /></label>
        </div>
        <label>{category === 'notas' ? 'Loja' : 'Emitido por'}<input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder={category === 'notas' ? 'Ex.: Magazine Luiza' : 'Ex.: Detran-SP, Hospital… (opcional)'} /></label>

        <label className="switch-row auto">
          <span><b><Ico name="shield" size={15} stroke={2.2} /> Tem garantia</b><small className="muted">O Órbita mostra até quando vale e avisa 30 dias antes de acabar.</small></span>
          <input type="checkbox" checked={hasW} onChange={(e) => setHasW(e.target.checked)} />
        </label>
        {hasW && (
          <div className="fx-box">
            <label>Produto<input value={product} onChange={(e) => setProduct(e.target.value)} placeholder={title || 'Ex.: Geladeira Brastemp 400L'} /></label>
            <span className="field-label">Garantia do fabricante / loja</span>
            <div className="chips">
              {MONTHS.map((m) => <button type="button" key={m} className={`chip ${Number(months) === m ? 'on' : ''}`} onClick={() => setMonths(String(m))}>{m < 12 ? `${m} meses` : m === 12 ? '1 ano' : `${m / 12} anos`}</button>)}
              <input className="chip-input" inputMode="numeric" value={MONTHS.includes(Number(months)) ? '' : months} onChange={(e) => setMonths(e.target.value)} placeholder="outro (meses)" />
            </div>
            <div className="two">
              <label>Estendida (meses)<input inputMode="numeric" value={ext} onChange={(e) => setExt(e.target.value)} placeholder="0" /></label>
              <label>Valor pago na estendida<input inputMode="decimal" value={extValue} onChange={(e) => setExtValue(e.target.value)} placeholder="R$ 0,00" /></label>
            </div>
            <label>Nº de série<input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Opcional" /></label>
            {wEnd && <p className="small">Garantia até <b className="pos">{brDate(wEnd)}</b>{Number(ext) > 0 ? ' (com a estendida)' : ''}{parseMoney(amount) > 0 ? ` · cobre ${brl(parseMoney(amount))}` : ''}</p>}
          </div>
        )}
        <textarea rows={2} placeholder="Observação (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? (file ? 'Enviando arquivo…' : 'Salvando…') : 'Salvar'}</button>
      </form>
    </Sheet>
  )
}
