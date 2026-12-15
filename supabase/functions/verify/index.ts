// Confirmação de e-mail e troca de senha por código de 6 dígitos.
// Com login (Authorization: Bearer <jwt do usuário>): status | send | check
// Só o administrador (ops.settings.admin_user_id): admin_set_key | admin_test | admin_require
// Sem login (exige a senha de acesso do app): reset_send | reset | mail
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json } from '../_shared/cors.ts'
import { checkBrevoKey, codeEmail, mailConfig, mailReady, sendMail } from '../_shared/mail.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const PEPPER = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CODE_MINUTES = 15, MAX_ATTEMPTS = 5, RESEND_SECONDS = 60, MAX_PER_HOUR = 5

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg) } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
const hashCode = (purpose: string, email: string, code: string) => sha256(`${purpose}:${email.toLowerCase()}:${code}:${PEPPER}`)
const mask = (e: string) => e.replace(/^(.)(.*)(.@.*)$/, (_, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c)

async function required() { const { data } = await admin.rpc('verification_required'); return !!data }
async function verifiedEmail(uid: string) {
  const { data } = await admin.from('email_verifications').select('email').eq('user_id', uid).maybeSingle()
  return data?.email as string | undefined
}
async function markVerified(uid: string, email: string) {
  const { error } = await admin.from('email_verifications').upsert({ user_id: uid, email: email.toLowerCase(), verified_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
}

async function issue(email: string, purpose: 'verify' | 'reset') {
  const e = email.toLowerCase()
  const { data: recent } = await admin.from('email_codes').select('created_at').eq('email', e).eq('purpose', purpose)
    .gte('created_at', new Date(Date.now() - 3600e3).toISOString()).order('created_at', { ascending: false })
  if (recent?.length) {
    const wait = RESEND_SECONDS - Math.floor((Date.now() - Date.parse(recent[0].created_at)) / 1000)
    if (wait > 0) throw new HttpError(429, `Espere ${wait}s para pedir outro código.`)
    if (recent.length >= MAX_PER_HOUR) throw new HttpError(429, 'Muitos códigos pedidos. Tente de novo daqui a 1 hora.')
  }
  if (!(await mailReady(admin))) throw new HttpError(503, 'O envio de e-mails do Órbita ainda está sendo configurado. Tente mais tarde.')
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  const { error } = await admin.from('email_codes').insert({
    email: e, purpose, code_hash: await hashCode(purpose, e, code), expires_at: new Date(Date.now() + CODE_MINUTES * 60e3).toISOString(),
  })
  if (error) throw new Error(error.message)
  const m = codeEmail(code, purpose)
  await sendMail(admin, email, m.subject, m.html, m.text)
}

async function consume(email: string, purpose: 'verify' | 'reset', code: string) {
  const e = email.toLowerCase()
  const { data: c } = await admin.from('email_codes').select('*').eq('email', e).eq('purpose', purpose)
    .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!c) throw new HttpError(400, 'Código expirado ou inexistente. Peça um novo.')
  if (c.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'Muitas tentativas erradas. Peça um novo código.')
  if (c.code_hash !== await hashCode(purpose, e, String(code || '').replace(/\D/g, ''))) {
    await admin.from('email_codes').update({ attempts: c.attempts + 1 }).eq('id', c.id)
    await sleep(700)
    const left = MAX_ATTEMPTS - c.attempts - 1
    throw new HttpError(400, left > 0 ? `Código errado. ${left} tentativa${left === 1 ? '' : 's'} restante${left === 1 ? '' : 's'}.` : 'Código errado. Peça um novo código.')
  }
  await admin.from('email_codes').delete().eq('email', e).eq('purpose', purpose)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')

    if (['status', 'send', 'check', 'admin_set_key', 'admin_test', 'admin_require'].includes(action)) {
      const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
      const { data } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
      const user = data.user
      if (!user?.email) return json({ error: 'Sessão expirada. Entre de novo.' }, 401)
      const { data: adminId } = await admin.rpc('admin_user_id')
      const isAdmin = !!adminId && adminId === user.id
      if (action === 'status') {
        const v = await verifiedEmail(user.id)
        const cfg = isAdmin ? await mailConfig(admin, true) : null
        return json({
          required: await required(), verified: !!v && v === user.email.toLowerCase(), email: mask(user.email), mail_ready: await mailReady(admin),
          admin: isAdmin || undefined, sender: cfg?.from,
        })
      }
      if (action.startsWith('admin_')) {
        if (!isAdmin) return json({ error: 'Só o dono do app pode mudar isso.' }, 403)
        if (action === 'admin_set_key') {
          const key = String(body.key || '').trim()
          if (key.length < 20) return json({ error: 'Cole a chave inteira do Brevo (começa com xkeysib-).' }, 400)
          let sender: string
          try { sender = await checkBrevoKey(key) } catch (e) { return json({ error: (e as Error).message }, 400) }
          const { error } = await admin.from('app_secrets').upsert([
            { key: 'brevo_key', value: key, updated_at: new Date().toISOString() },
            { key: 'mail_from', value: sender, updated_at: new Date().toISOString() },
          ])
          if (error) throw new Error(error.message)
          await mailConfig(admin, true)
          return json({ ok: true, sender })
        }
        if (action === 'admin_test') {
          const m = codeEmail('123456', 'test')
          try { await sendMail(admin, user.email, m.subject, m.html, m.text) } catch (e) { return json({ error: (e as Error).message }, 400) }
          return json({ ok: true, email: mask(user.email) })
        }
        if (action === 'admin_require') {
          const on = !!body.on
          if (on && !(await mailReady(admin))) return json({ error: 'Configure e teste o envio antes de ligar.' }, 400)
          const { error } = await admin.rpc('set_verification_required', { p_on: on })
          if (error) throw new Error(error.message)
          return json({ ok: true, required: on })
        }
      }
      if (action === 'send') { await issue(user.email, 'verify'); return json({ ok: true, email: mask(user.email) }) }
      await consume(user.email, 'verify', body.code)
      await markVerified(user.id, user.email)
      return json({ ok: true })
    }

    // ações sem login: só com a senha de acesso do app
    const expected = Deno.env.get('ACCESS_CODE')
    if (!expected || body.access !== expected) { await sleep(800); return json({ error: 'Senha de acesso inválida' }, 403) }
    if (action === 'mail') return json({ mail_ready: await mailReady(admin) })
    const email = String(body.email || '').trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'E-mail inválido' }, 400)
    const { data: uid } = await admin.rpc('admin_user_by_email', { p_email: email })

    if (action === 'reset_send') {
      if (!(await mailReady(admin))) return json({ error: 'O envio de e-mails do Órbita ainda está sendo configurado. Tente mais tarde.' }, 503)
      if (uid) await issue(email, 'reset')
      else await sleep(500)
      return json({ ok: true, email: mask(email) }) // não revela se o e-mail tem conta
    }
    if (action === 'reset') {
      const password = String(body.password || '')
      if (password.length < 6) return json({ error: 'A nova senha precisa ter 6 ou mais caracteres' }, 400)
      if (!uid) { await sleep(700); return json({ error: 'Código errado ou expirado.' }, 400) }
      await consume(email, 'reset', body.code)
      const { error } = await admin.auth.admin.updateUserById(uid, { password })
      if (error) throw new Error(error.message)
      await markVerified(uid, email) // quem recebeu o código provou que o e-mail é dele
      return json({ ok: true })
    }
    return json({ error: 'Ação inválida' }, 400)
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'Erro no servidor. Tente de novo.' }, 500)
  }
})
