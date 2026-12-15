import { useEffect, useState } from 'react'
import { APP_VERSION, SITE_URL, TARGET } from '../lib/config'
import { callAuthed, supabase } from '../lib/supabase'

export default function Settings() {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const [verified, setVerified] = useState<boolean | null>(null)
  const [st, setSt] = useState<MailStatus | null>(null)
  const loadStatus = () => callAuthed<MailStatus>('verify', { action: 'status' }).then((s) => { setVerified(s.verified); setSt(s) }).catch(() => {})
  useEffect(() => { loadStatus() }, [])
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
        {verified !== null && <span className={`small ${verified ? 'pos' : 'muted'}`}>{verified ? '✓ E-mail confirmado' : 'E-mail ainda não confirmado'}</span>}
        <button className="btn primary" onClick={async () => { await supabase.auth.updateUser({ data: { name } }); setSaved(true) }}>{saved ? '✓ Salvo' : 'Salvar'}</button>
      </section>
      {st?.admin && <MailAdmin st={st} reload={loadStatus} />}
      <section className="card">
        <h4>Sobre</h4>
        <p className="muted small">Órbita {TARGET === 'apk' ? 'Android' : 'Web'} · versão {APP_VERSION}</p>
        {TARGET === 'apk' ? <p className="muted small">Versão web: {SITE_URL}</p> : <p className="muted small">No iPad/iPhone: Safari → Compartilhar → “Adicionar à Tela de Início”.</p>}
      </section>
      <button className="btn danger block" onClick={() => supabase.auth.signOut()}>Sair da conta</button>
    </div>
  )
}

type MailStatus = { required: boolean; verified: boolean; email: string; mail_ready: boolean; admin?: boolean; sender?: string }

/** Só o dono do app vê: chave do Brevo, teste de envio e a chave geral da confirmação de conta. */
function MailAdmin({ st, reload }: { st: MailStatus; reload: () => void }) {
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [tested, setTested] = useState(false)
  const run = (name: string, body: object, ok: (r: any) => string) => async () => {
    setBusy(name); setMsg(null)
    try { const r = await callAuthed('verify', body); setMsg({ ok: true, text: ok(r) }); reload() } catch (e: any) { setMsg({ ok: false, text: e.message }) }
    setBusy('')
  }
  return (
    <section className="card form">
      <h4>🔐 Confirmação de conta por e-mail <span className="muted small">· só você vê</span></h4>
      <p className="small">
        Envio: {st.mail_ready ? <b className="pos">configurado{st.sender ? ` (remetente ${st.sender})` : ''}</b> : <b className="neg">não configurado</b>}
        <br />Confirmação obrigatória: {st.required ? <b className="pos">ligada</b> : <b className="muted">desligada</b>}
      </p>
      {!st.mail_ready && (
        <ol className="small muted rule-list">
          <li>Entre em app.brevo.com com o Google do Nebulord.</li>
          <li>Faça a verificação do telefone que o Brevo pedir.</li>
          <li>Configurações → SMTP &amp; API → Chaves de API → Gerar nova chave (nome: Órbita) → copie.</li>
          <li>Cole abaixo e toque em Salvar chave.</li>
        </ol>
      )}
      <label>{st.mail_ready ? 'Trocar a chave do Brevo' : 'Chave da API do Brevo'}
        <input type="password" autoComplete="off" placeholder="xkeysib-…" value={key} onChange={(e) => setKey(e.target.value)} />
      </label>
      <button className="btn primary" disabled={!key.trim() || !!busy}
        onClick={run('key', { action: 'admin_set_key', key }, (r) => { setKey(''); return `Chave salva. Remetente: ${r.sender}` })}>
        {busy === 'key' ? 'Conferindo…' : 'Salvar chave'}
      </button>
      {st.mail_ready && (
        <button className="btn" disabled={!!busy} onClick={run('test', { action: 'admin_test' }, (r) => { setTested(true); return `E-mail de teste enviado para ${r.email}. Confira a caixa de entrada (e o spam).` })}>
          {busy === 'test' ? 'Enviando…' : '✉️ Enviar e-mail de teste para mim'}
        </button>
      )}
      {st.mail_ready && (
        <button className={`btn ${st.required ? 'danger' : 'pos-soft'}`} disabled={!!busy || (!st.required && !tested)}
          onClick={run('req', { action: 'admin_require', on: !st.required }, (r) => r.required ? 'Ligado. Todo mundo (você também) vai confirmar o e-mail ao abrir o app.' : 'Desligado.')}>
          {st.required ? 'Desligar a confirmação obrigatória' : tested ? 'Ligar a confirmação obrigatória' : 'Envie o teste antes de ligar'}
        </button>
      )}
      {msg && <div className={msg.ok ? 'ok-box' : 'error'}>{msg.text}</div>}
    </section>
  )
}
