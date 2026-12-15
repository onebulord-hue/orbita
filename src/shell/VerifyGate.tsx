import { useEffect, useRef, useState, type ReactNode } from 'react'
import { callAuthed, supabase } from '../lib/supabase'

type Status = { required: boolean; verified: boolean; email: string; mail_ready: boolean }
const SENT_KEY = 'orbita.verify.sent'

/** Regra: com a confirmação ligada, ninguém usa o app sem confirmar o e-mail (contas antigas também). */
export function VerifyGate({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<Status | null>(null)
  const load = () => callAuthed<Status>('verify', { action: 'status' })
    .then(setSt)
    .catch((e) => { if (e.status === 401) supabase.auth.signOut(); else setSt({ required: false, verified: true, email: '', mail_ready: false }) })
  useEffect(() => { load() }, [])
  if (!st) return <div className="splash"><img src="./favicon.svg" alt="" /></div>
  if (!st.required || st.verified) return <>{children}</>
  return <VerifyScreen st={st} onDone={load} />
}

function VerifyScreen({ st, onDone }: { st: Status; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const started = useRef(false)

  const send = async () => {
    setErr('')
    try {
      await callAuthed('verify', { action: 'send' })
      sessionStorage.setItem(SENT_KEY, String(Date.now()))
      setInfo(`Enviamos um código de 6 dígitos para ${st.email}. Olhe também a caixa de spam.`)
      setWait(60)
    } catch (e: any) {
      const m = /Espere (\d+)s/.exec(e.message)
      if (m) { setWait(Number(m[1])); setInfo(`Já enviamos um código para ${st.email}.`) } else setErr(e.message)
    }
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    const last = Number(sessionStorage.getItem(SENT_KEY) || 0)
    if (Date.now() - last > 60e3) send()
    else { setInfo(`Enviamos um código para ${st.email}.`); setWait(60 - Math.floor((Date.now() - last) / 1000)) }
  }, [])
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const check = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.replace(/\D/g, '').length !== 6) return setErr('Digite os 6 números do código')
    setBusy(true)
    setErr('')
    try {
      await callAuthed('verify', { action: 'check', code })
      sessionStorage.removeItem(SENT_KEY)
      onDone()
    } catch (x: any) { setErr(x.message) }
    setBusy(false)
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={check}>
        <div className="auth-logo"><img src="./favicon.svg" alt="" /><h1>Confirme sua conta</h1>
          <p className="muted">Para proteger seus dados, confirme que este e-mail é seu.</p></div>
        {!st.mail_ready ? (
          <div className="warn-box">O envio de e-mails está sendo configurado. Assim que estiver pronto, o código chega no seu e-mail.</div>
        ) : info && <p className="small center">{info}</p>}
        <input className="big-input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000"
          value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))} autoFocus />
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Confirmando…' : 'Confirmar'}</button>
        <button type="button" className="btn block" disabled={wait > 0 || !st.mail_ready} onClick={send}>{wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}</button>
        <button type="button" className="link small center" onClick={() => supabase.auth.signOut()}>Sair e usar outra conta</button>
      </form>
    </div>
  )
}
