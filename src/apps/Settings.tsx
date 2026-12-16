import { useEffect, useState } from 'react'
import { APP_VERSION, SITE_URL, TARGET } from '../lib/config'
import { callAuthed, supabase } from '../lib/supabase'
import { Ico } from '../shell/icons'
import Claude from './Claude'

export default function Settings() {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const [verified, setVerified] = useState<boolean | null>(null)
  useEffect(() => { callAuthed('verify', { action: 'status' }).then((s) => setVerified(s.verified)).catch(() => {}) }, [])
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email || '')
      setName(data.user?.user_metadata?.name || '')
    })
  }, [])

  return (
    <div className="app-page">
      <section className="card form">
        <h4>Seu perfil</h4>
        <label>Nome<input value={name} onChange={(e) => { setName(e.target.value); setSaved(false) }} /></label>
        <label>E-mail<input value={email} disabled /></label>
        {verified !== null && <span className={`small ${verified ? 'pos' : 'muted'}`}>{verified ? 'E-mail confirmado' : 'E-mail ainda não confirmado'}</span>}
        <button className="btn primary" onClick={async () => { await supabase.auth.updateUser({ data: { name } }); setSaved(true) }}>{saved ? 'Salvo' : 'Salvar'}</button>
      </section>
      <Claude />
      <section className="card">
        <h4>Sobre</h4>
        <p className="muted small">Órbita {TARGET === 'apk' ? 'Android' : 'Web'} · versão {APP_VERSION}</p>
        {TARGET === 'apk' ? <p className="muted small">Versão web: {SITE_URL}</p> : <p className="muted small">No iPad/iPhone: Safari, Compartilhar, “Adicionar à Tela de Início”.</p>}
      </section>
      <button className="btn danger block" onClick={() => supabase.auth.signOut()}><Ico name="logout" size={18} /> Sair da conta</button>
    </div>
  )
}

