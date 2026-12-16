import { useEffect, useRef, useState } from 'react'
import { brl } from '../../lib/format'
import { Sheet } from '../../shell/ui'
import { Ico } from '../../shell/icons'
import { brDate, catOf, dayOfISO, expiryStatus, hasWarranty, warrantyEnds, warrantyStatus, type Doc } from '../../../supabase/functions/_shared/docs.ts'
import { docFileUrl, fileSize, isImage, isPdf, removeDocFile, uploadDocFile } from '../../lib/docfiles'
import type { DocsApi } from './Docs'

export function DocView({ d, api, onClose, onEdit }: { d: Doc; api: DocsApi; onClose: () => void; onEdit: () => void }) {
  const x = d.data || ({} as Doc['data'])
  const f = x.file
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  useEffect(() => { setUrl(null); if (f?.path) docFileUrl(f.path).then(setUrl).catch((e) => setErr(e.message)) }, [f?.path])

  const attach = async (file?: File | null) => {
    if (!file) return
    setBusy(true); setErr('')
    try {
      const nf = await uploadDocFile(d.id, file)
      await api.update(d.id, { data: { ...x, file: nf } })
      if (f?.path) await removeDocFile(f.path)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const open = async (download?: boolean) => {
    if (!f) return
    try { window.open(download ? await docFileUrl(f.path, f.name) : url || await docFileUrl(f.path), '_blank') } catch (e) { setErr((e as Error).message) }
  }
  const del = async () => {
    if (!confirm('Apagar este documento e o arquivo dele? Não dá para desfazer.')) return
    await removeDocFile(f?.path)
    await api.remove(d.id)
    onClose()
  }

  const e = expiryStatus(d)
  const w = hasWarranty(d) ? warrantyStatus(d) : null
  const we = warrantyEnds(d)
  const c = catOf(x.category)

  return (
    <Sheet open title={d.title || 'Documento'} onClose={onClose}>
      <div className="form">
        <input ref={pick} type="file" hidden accept="image/*,application/pdf,.pdf,.xml,.doc,.docx,.xls,.xlsx,.txt" onChange={(ev) => attach(ev.target.files?.[0])} />
        <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={(ev) => attach(ev.target.files?.[0])} />
        {f ? (
          <>
            {isImage(f) && url ? (
              <button className="doc-preview" onClick={() => open()}><img src={url} alt={d.title || ''} /></button>
            ) : (
              <button className="doc-file" onClick={() => open()}>
                <Ico name={isPdf(f) ? 'file' : 'clip'} size={26} />
                <span className="row-main"><b>{f.name}</b><small className="muted">{[isPdf(f) ? 'PDF' : f.mime, fileSize(f.size)].filter(Boolean).join(' · ')}</small></span>
                <Ico name="external" size={18} />
              </button>
            )}
            <div className="quick-row">
              <button className="btn soft" onClick={() => open()}><Ico name="external" size={17} /> Abrir</button>
              <button className="btn soft" onClick={() => open(true)}><Ico name="download" size={17} /> Baixar</button>
            </div>
          </>
        ) : (
          <div className="doc-missing">
            <Ico name="clip" size={22} />
            <p>Este documento ainda não tem arquivo. Anexe a foto ou o PDF.</p>
            <div className="quick-row">
              <button className="btn primary" disabled={busy} onClick={() => cam.current?.click()}><Ico name="camera" size={17} /> Tirar foto</button>
              <button className="btn soft" disabled={busy} onClick={() => pick.current?.click()}><Ico name="upload" size={17} /> Escolher</button>
            </div>
          </div>
        )}
        {busy && <p className="muted small center">Enviando arquivo…</p>}
        {err && <div className="error">{err}</div>}

        {w && we && (
          <div className={`warr-box ${w.status}`}>
            <div className="warr-foot"><b><Ico name="shield" size={16} /> Garantia {w.status === 'vencida' ? 'vencida' : w.status === 'sem_prazo' ? 'sem prazo' : 'valendo'}</b>
              {w.daysLeft != null && w.daysLeft >= 0 && <span className="muted small">{w.daysLeft} dia{w.daysLeft === 1 ? '' : 's'} restantes</span>}</div>
            {w.end && <div className={`warr-bar ${w.status}`}><div style={{ width: `${w.pct}%` }} /></div>}
            <div className="kv">
              {x.warranty?.product && <><span>Produto</span><b>{x.warranty.product}</b></>}
              <span>Comprado em</span><b>{brDate(we.start)}</b>
              {Number(x.warranty?.months) > 0 && <><span>Fabricante / loja</span><b>{x.warranty!.months} meses · até {brDate(we.normal)}</b></>}
              {we.extended && <><span>Estendida</span><b>+{x.warranty!.ext_months} meses · até {brDate(we.end)}</b></>}
              {Number(x.warranty?.ext_value) > 0 && <><span>Pago na estendida</span><b>{brl(Number(x.warranty!.ext_value))}</b></>}
              {x.warranty?.serial && <><span>Nº de série</span><b>{x.warranty.serial}</b></>}
            </div>
          </div>
        )}

        <div className="kv">
          <span>Pasta</span><b><Ico name={c.icon} size={14} /> {c.name}</b>
          {x.type && <><span>Tipo</span><b>{x.type}</b></>}
          {x.holder && <><span>De quem é</span><b>{x.holder}</b></>}
          {x.number && <><span>Número</span><b className="sel">{x.number}</b></>}
          {(x.issuer || x.warranty?.store) && <><span>{x.category === 'notas' ? 'Loja' : 'Emitido por'}</span><b>{x.issuer || x.warranty?.store}</b></>}
          <span>{x.category === 'notas' ? 'Data da compra' : 'Emissão'}</span><b>{brDate(dayOfISO(d.occurred_at))}</b>
          {x.expires && <><span>Validade</span><b className={e.status === 'vencido' ? 'neg' : e.status === 'vencendo' ? 'warn' : ''}>{brDate(x.expires)}{e.status === 'vencido' ? ' · vencido' : e.status === 'vencendo' ? ` · faltam ${e.daysLeft} dias` : ''}</b></>}
          {Number(d.amount) > 0 && <><span>Valor</span><b>{brl(Number(d.amount))}</b></>}
          {d.source === 'claude' && <><span>Guardado por</span><b>Claude</b></>}
        </div>
        {x.notes && <p className="rule-note">{x.notes}</p>}
        {x.text && <details className="doc-text"><summary>Conteúdo lido do arquivo</summary><p>{x.text}</p></details>}
        {f && <button className="btn block" disabled={busy} onClick={() => pick.current?.click()}><Ico name="upload" size={17} /> Trocar arquivo</button>}
        <button className="btn primary block" onClick={onEdit}>Editar informações</button>
        <button className="btn danger block" onClick={del}>Apagar documento</button>
      </div>
    </Sheet>
  )
}
