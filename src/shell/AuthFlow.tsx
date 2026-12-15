import { useState } from 'react'
import { callFunction, supabase } from '../lib/supabase'

const CODE_KEY = 'orbita.access'

function Logo() {
  return (
    <div className="auth-logo">
      <img src="./favicon.svg" alt="" />
      <h1>Órbita</h1>
      <p className="muted">Sua central de apps</p>
    </div>
  )
}

/** Etapa 1: senha de acesso ao app. Etapa 2: login/cadastro do usuário. */
export function AuthFlow() {
  const [code, setCode] = useState(() => localStorage.getItem(CODE_KEY) || '')
  const [granted, setGranted] = useState(() => !!localStorage.getItem(CODE_KEY))
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const [resetStep, setResetStep] = useState<1 | 2>(1)
  const [code2, setCode2] = useState('')
  const [info, setInfo] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const run = (fn: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try { await fn() } catch (x: any) { setErr(x.message || 'Algo deu errado') }
    setBusy(false)
  }

  if (!granted) {
    return (
      <div className="auth">
        <form className="auth-card" onSubmit={run(async () => {
          await callFunction('access', { action: 'check', code: code.trim() })
          localStorage.setItem(CODE_KEY, code.trim())
          setGranted(true)
        })}>
          <Logo />
          <label>Senha de acesso
            <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Digite a senha de acesso" autoFocus required />
          </label>
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={busy}>{busy ? 'Verificando…' : 'Entrar'}</button>
          <p className="muted small center">Peça a senha de acesso a quem te convidou.</p>
        </form>
      </div>
    )
  }

  if (mode === 'reset') {
    const access = localStorage.getItem(CODE_KEY)
    return (
      <div className="auth">
        <form className="auth-card" onSubmit={run(async () => {
          if (resetStep === 1) {
            const r = await callFunction('verify', { action: 'reset_send', access, email })
            setInfo(`Se ${r.email} tiver conta, chegou um código de 6 dígitos. Olhe também o spam.`)
            setResetStep(2)
          } else {
            await callFunction('verify', { action: 'reset', access, email, code: code2, password })
            const { error } = await supabase.auth.signInWithPassword({ email, password })
            if (error) throw new Error(error.message)
          }
        })}>
          <Logo />
          <h3 className="center">Esqueci minha senha</h3>
          <label>E-mail da conta<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={resetStep === 2} required /></label>
          {resetStep === 2 && (
            <>
              {info && <p className="small center">{info}</p>}
              <label>Código do e-mail<input className="code-input" inputMode="numeric" autoComplete="one-time-code" value={code2} onChange={(e) => setCode2(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" required /></label>
              <label>Nova senha<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} autoComplete="new-password" required /></label>
            </>
          )}
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={busy}>{busy ? 'Aguarde…' : resetStep === 1 ? 'Enviar código' : 'Trocar senha e entrar'}</button>
          <button type="button" className="link small center" onClick={() => { setMode('login'); setResetStep(1); setErr('') }}>Voltar</button>
        </form>
      </div>
    )
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={run(async () => {
        if (mode === 'signup') {
          await callFunction('access', { action: 'signup', code: localStorage.getItem(CODE_KEY), email, password, name })
        }
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos' : error.message)
      })}>
        <Logo />
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Entrar</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Criar conta</button>
        </div>
        {mode === 'signup' && (
          <label>Seu nome<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Como quer ser chamado" required /></label>
        )}
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label>Senha<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
        {mode === 'login' && <button type="button" className="link small center" onClick={() => { setMode('reset'); setErr('') }}>Esqueci minha senha</button>}
        {mode === 'signup' && <p className="muted small center">Depois de criar, você confirma a conta com um código enviado para o seu e-mail.</p>}
        <button type="button" className="link small center" onClick={() => { localStorage.removeItem(CODE_KEY); setGranted(false); setCode('') }}>Trocar senha de acesso</button>
      </form>
    </div>
  )
}
