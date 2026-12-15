// Envio de e-mail (códigos de confirmação). Provedor escolhido pelos segredos da função:
//   BREVO_API_KEY  (brevo.com, 300 e-mails/dia grátis)  ou  RESEND_API_KEY (resend.com)
//   MAIL_FROM      remetente verificado no provedor
export const mailReady = () => !!Deno.env.get('MAIL_FROM') && !!(Deno.env.get('BREVO_API_KEY') || Deno.env.get('RESEND_API_KEY'))

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const from = Deno.env.get('MAIL_FROM')!
  const brevo = Deno.env.get('BREVO_API_KEY')
  const resend = Deno.env.get('RESEND_API_KEY')
  let res: Response
  if (brevo) {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevo, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Órbita', email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    })
  } else if (resend) {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${resend}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `Órbita <${from}>`, to: [to], subject, html, text }),
    })
  } else throw new Error('Envio de e-mail não configurado')
  if (!res.ok) throw new Error(`Falha ao enviar e-mail (${res.status}): ${(await res.text()).slice(0, 200)}`)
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
