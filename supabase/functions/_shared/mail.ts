// Envio de e-mail (códigos de confirmação).
// A chave fica só nos segredos: GitHub (BREVO_API_KEY) → o deploy copia para os segredos da função no Supabase.
// Nada de chave no código nem no app. O remetente é o verificado na conta Brevo (ou MAIL_FROM, se existir).
let sender: { email: string; at: number } | null = null

const brevoKey = () => Deno.env.get('BREVO_API_KEY') || ''
export const mailReady = () => !!brevoKey()

async function from(key: string) {
  const fixed = Deno.env.get('MAIL_FROM')
  if (fixed) return fixed
  if (sender && Date.now() - sender.at < 3600e3) return sender.email
  const res = await fetch('https://api.brevo.com/v3/senders', { headers: { 'api-key': key, accept: 'application/json' } })
  if (!res.ok) throw new Error(`Brevo recusou a chave (${res.status})`)
  const list = ((await res.json()).senders || []) as { email: string; active: boolean }[]
  const s = list.find((x) => x.active) || list[0]
  if (!s) throw new Error('A conta do Brevo não tem remetente verificado')
  sender = { email: s.email, at: Date.now() }
  return s.email
}

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const key = brevoKey()
  if (!key) throw new Error('Envio de e-mail não configurado')
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Órbita', email: await from(key) }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
  })
  if (!res.ok) throw new Error(`O Brevo recusou o envio (${res.status}): ${(await res.text()).slice(0, 200)}`)
}

export function codeEmail(code: string, purpose: 'verify' | 'reset') {
  const title = purpose === 'verify' ? 'Confirme sua conta no Órbita' : 'Troca de senha do Órbita'
  const line = purpose === 'verify'
    ? 'Use este código para confirmar que este e-mail é seu:'
    : 'Use este código para criar uma nova senha:'
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:420px;margin:auto;padding:24px;background:#0b0d17;color:#eef0ff;border-radius:16px">
<h2 style="margin:0 0 12px">${title}</h2><p style="color:#9aa0c3">${line}</p>
<div style="font-size:34px;font-weight:800;letter-spacing:8px;background:#1b1f3a;border-radius:12px;padding:14px;text-align:center">${code}</div>
<p style="color:#9aa0c3;font-size:13px">O código vale por 15 minutos. Se não foi você, ignore este e-mail: ninguém entra na sua conta sem ele.</p></div>`
  const text = `${title}\n\n${line} ${code}\n\nO código vale por 15 minutos. Se não foi você, ignore este e-mail.`
  return { subject: `${code} é seu código do Órbita`, html, text }
}
