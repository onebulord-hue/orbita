import { useEffect, useState, type ReactNode } from 'react'
import { callAuthed, supabase } from '../lib/supabase'
import { openVerifyPage } from '../lib/google'

type Status = { required: boolean; verified: boolean; email: string; ready: boolean }

/** Regra: com a confirmação ligada, ninguém usa o app sem provar pelo Google que o e-mail é seu (contas antigas também). */
export function VerifyGate({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<Status | null>(null)
  const load = () => callAuthed<Status>('verify', { action: 'status' })
    .then(setSt)
    .catch((e) => { if (e.status === 401) supabase.auth.signOut(); else setSt((s) => s || { required: false, verified: true, email: '', ready: false }) })
  useEffect(() => { load() }, [])
  if (!st) return <div className="splash"><img src="./favicon.svg" alt="" /></div>
  if (!st.required || st.verified) return <>{children}</>
  return <VerifyScreen st={st} reload={load} />
}

function VerifyScreen({ st, reload }: { st: Status; reload: () => void }) {
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState(false)

  // enquanto a página do Google está aberta, confere sozinho se já confirmou
  useEffect(() => {
    if (!opened) return
    const t = setInterval(reload, 3000)
    const back = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [opened])

  const start = async () => {
    setErr('')
    setBusy(true)
    try {
      const { nonce } = await callAuthed<{ nonce: string }>('verify', { action: 'google_start' })
      await openVerifyPage(nonce)
      setOpened(true)
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-logo"><img src="./favicon.svg" alt="" /><h1>Confirme sua conta</h1>
          <p className="muted">Para ninguém criar conta com o e-mail de outra pessoa, prove que <b>{st.email}</b> é seu entrando com o Google.</p></div>
        {!st.ready && <div className="warn-box">A confirmação pelo Google está sendo configurada. Tente de novo daqui a pouco.</div>}
        {opened && <p className="small center">Abrimos a página do Google. Escolha a conta <b>{st.email}</b> e depois volte aqui — o app libera sozinho.</p>}
        {err && <div className="error">{err}</div>}
        <button className="btn primary block google-btn" disabled={busy || !st.ready} onClick={start}>
          <GoogleG /> {busy ? 'Abrindo…' : opened ? 'Abrir de novo' : 'Confirmar com o Google'}
        </button>
        {opened && <button className="btn block" onClick={reload}>Já confirmei</button>}
        <p className="muted small center">Seu e-mail precisa ser uma conta Google (Gmail). O Órbita só recebe a confirmação de que o e-mail é seu.</p>
        <button type="button" className="link small center" onClick={() => supabase.auth.signOut()}>Sair e usar outra conta</button>
      </div>
    </div>
  )
}

export function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 6 }}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
