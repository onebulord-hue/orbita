import { useEffect, useState } from 'react'
import { SUPABASE_URL, supabase } from '../lib/supabase'
import { IconBox } from '../shell/icons'

type Tok = { id: string; label: string; created_at: string; last_used_at: string | null }

/** Seção de Ajustes: liga o Claude ao Órbita (conector MCP). */
export default function Claude() {
  const [tokens, setTokens] = useState<Tok[]>([])
  const [fresh, setFresh] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('mcp_tokens').select('id,label,created_at,last_used_at').order('created_at', { ascending: false })
    setTokens((data as Tok[]) || [])
  }
  useEffect(() => { load() }, [])

  const create = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('create_mcp_token', { p_label: `Claude ${new Date().toLocaleDateString('pt-BR')}` })
    setBusy(false)
    if (error) return alert(error.message)
    setFresh(`${SUPABASE_URL}/functions/v1/mcp/${data}`)
    setCopied(false)
    load()
  }
  const copy = async () => { await navigator.clipboard.writeText(fresh!); setCopied(true) }
  const revoke = async (id: string) => {
    if (!confirm('Revogar este link? O Claude perderá o acesso por ele.')) return
    await supabase.from('mcp_tokens').delete().eq('id', id)
    load()
  }

  return (
    <>
      <section className="card claude-intro">
        <IconBox name="claude" size={42} tone="accent" />
        <div>
          <h3>Conectar ao Claude</h3>
          <p className="muted small">Fale com o Claude no celular, iPad ou PC e ele lança gastos, faturas, assinaturas e gastos fixos aqui. Tudo aparece na hora.</p>
        </div>
      </section>

      <section className="card">
        <h4>1. Gere seu link pessoal</h4>
        <p className="muted small">O link é secreto e dá acesso aos SEUS dados. Não compartilhe.</p>
        {!fresh ? (
          <button className="btn primary block" onClick={create} disabled={busy}>{busy ? 'Gerando…' : 'Gerar link do conector'}</button>
        ) : (
          <>
            <div className="code-box">{fresh}</div>
            <button className="btn primary block" onClick={copy}>{copied ? 'Copiado' : 'Copiar link'}</button>
            <p className="muted small">Guarde agora: por segurança ele só aparece uma vez.</p>
          </>
        )}
      </section>

      <section className="card steps">
        <h4>2. Adicione no Claude</h4>
        <ol>
          <li>Abra <b>claude.ai</b> → <b>Configurações</b> → <b>Conectores</b>.</li>
          <li>Toque em <b>Adicionar conector personalizado</b>.</li>
          <li>Nome: <b>Órbita</b> · URL: cole o link copiado.</li>
          <li>Pronto! Em qualquer conversa, ative o conector e diga, por exemplo:</li>
        </ol>
        <div className="examples">
          <span>“Gastei 45,90 no mercado hoje no Nubank”</span>
          <span>“Lança 850 na fatura de maio do Santander”</span>
          <span>“Quanto gastei com alimentação este mês?”</span>
          <span>“Cadastra a Netflix, 44,90 todo dia 15”</span>
        </div>
      </section>

      {tokens.length > 0 && (
        <section className="card list">
          <h4>Links ativos</h4>
          {tokens.map((t) => (
            <div key={t.id} className="row">
              <IconBox name="link" size={34} />
              <span className="row-main">
                <span className="row-title">{t.label}</span>
                <span className="row-sub">{t.last_used_at ? `Último uso: ${new Date(t.last_used_at).toLocaleString('pt-BR')}` : 'Ainda não usado'}</span>
              </span>
              <button className="btn small danger-soft" onClick={() => revoke(t.id)}>Revogar</button>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
