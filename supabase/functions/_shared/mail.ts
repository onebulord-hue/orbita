// Envio de e-mail (códigos de confirmação).
// Configuração: segredos da função (BREVO_API_KEY ou RESEND_API_KEY + MAIL_FROM) OU, sem eles,
// a chave do Brevo colada pelo administrador em Ajustes (tabela app_secrets; o remetente vem da conta Brevo).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

type Cfg = { provider: 'brevo' | 'resend'; key: string; from: string }
let cache: { cfg: Cfg | null; at: number } | null = null

export async function mailConfig(admin: SupabaseClient, fresh = false): Promise<Cfg | null> {
  const envFrom = Deno.env.get('MAIL_FROM')
  const envBrevo = Deno.env.get('BREVO_API_KEY'), envResend = Deno.env.get('RESEND_API_KEY')
  if (envFrom && envBrevo) return { provider: 'brevo', key: envBrevo, from: envFrom }
  if (envFrom && envResend) return { provider: 'resend', key: envResend, from: envFrom }
  if (!fresh && cache && Date.now() - cache.at < 60e3) return cache.cfg
  const { data } = await admin.from('app_secrets').select('key, value').in('key', ['brevo_key', 'mail_from'])
  const m = Object.fromEntries((data || []).map((r: { key: string; value: string }) => [r.key, r.value]))
  const cfg: Cfg | null = m.brevo_key && m.mail_from ? { provider: 'brevo', key: m.brevo_key, from: m.mail_from } : null
  cache = { cfg, at: Date.now() }
  return cfg
}
export const mailReady = async (admin: SupabaseClient) => !!(await mailConfig(admin))

/** confere uma chave do Brevo e devolve o remetente verificado da conta */
export async function checkBrevoKey(key: string) {
  const h = { 'api-key': key, accept: 'application/json' }
  const acc = await fetch('https://api.brevo.com/v3/account', { headers: h })
  if (acc.status === 401) throw new Error('Chave do Brevo inválida. Gere outra em Brevo → Configurações → SMTP & API → Chaves de API.')
  if (!acc.ok) throw new Error(`O Brevo respondeu ${acc.status}: ${(await acc.text()).slice(0, 160)}`)
  const s = await fetch('https://api.brevo.com/v3/senders', { headers: h })
  const senders = s.ok ? ((await s.json()).senders || []) as { email: string; active: boolean }[] : []
  const sender = senders.find((x) => x.active) || senders[0]
  if (!sender) throw new Error('A conta do Brevo não tem remetente verificado.')
  return sender.email
}

export async function sendMail(admin: SupabaseClient, to: string, subject: string, html: string, text: string) {
  const cfg = await mailConfig(admin)
  if (!cfg) throw new Error('Envio de e-mail não configurado')
  let res: Response
  if (cfg.provider === 'brevo') {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cfg.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Órbita', email: cfg.from }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    })
  } else {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `Órbita <${cfg.from}>`, to: [to], subject, html, text }),
    })
  }
  if (!res.ok) throw new Error(`O provedor de e-mail recusou o envio (${res.status}): ${(await res.text()).slice(0, 200)}`)
}

export function codeEmail(code: string, purpose: 'verify' | 'reset' | 'test') {
  const title = purpose === 'verify' ? 'Confirme sua conta no Órbita' : purpose === 'reset' ? 'Troca de senha do Órbita' : 'Teste de envio do Órbita'
  const line = purpose === 'verify'
    ? 'Use este código para confirmar que este e-mail é seu:'
    : purpose === 'reset' ? 'Use este código para criar uma nova senha:' : 'Se você recebeu isto, o envio de códigos está funcionando. Código de exemplo:'
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:420px;margin:auto;padding:24px;background:#0b0d17;color:#eef0ff;border-radius:16px">
<h2 style="margin:0 0 12px">${title}</h2><p style="color:#9aa0c3">${line}</p>
<div style="font-size:34px;font-weight:800;letter-spacing:8px;background:#1b1f3a;border-radius:12px;padding:14px;text-align:center">${code}</div>
<p style="color:#9aa0c3;font-size:13px">O código vale por 15 minutos. Se não foi você, ignore este e-mail: ninguém entra na sua conta sem ele.</p></div>`
  const text = `${title}\n\n${line} ${code}\n\nO código vale por 15 minutos. Se não foi você, ignore este e-mail.`
  return { subject: purpose === 'test' ? 'Teste do Órbita: o envio funciona' : `${code} é seu código do Órbita`, html, text }
}
