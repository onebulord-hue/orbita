// Confirmação de conta pelo Google: prova que o e-mail da conta é de quem está usando.
// Com login (Authorization: Bearer <jwt do usuário>): status | google_start
// Com a senha de acesso do app (sem login): reset_start  (esqueci minha senha)
// Pela página verificar.html (só com o nonce): nonce_info | reset_finish
// O Google (modo redirecionar) faz POST de formulário com o token aqui; a função confere e manda de volta para a página.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5'
import { cors, json } from '../_shared/cors.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') || ''
const GOOGLE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const NONCE_MINUTES = 15, MAX_PER_HOUR = 20

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg) } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const mask = (e: string) => e.replace(/^(.)(.*)(.@.*)$/, (_, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c)
const newNonce = () => [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('')

async function required() { const { data } = await admin.rpc('verification_required'); return !!data }
async function verifiedEmail(uid: string) {
  const { data } = await admin.from('email_verifications').select('email').eq('user_id', uid).maybeSingle()
  return data?.email as string | undefined
}
async function markVerified(uid: string, email: string) {
  const { error } = await admin.from('email_verifications').upsert({ user_id: uid, email: email.toLowerCase(), verified_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
}

async function startNonce(email: string, uid: string | null, kind: 'verify' | 'reset') {
  if (!CLIENT_ID) throw new HttpError(503, 'A confirmação pelo Google ainda está sendo configurada. Tente mais tarde.')
  const e = email.toLowerCase()
  await admin.from('google_nonces').delete().lt('expires_at', new Date().toISOString())
  const { count } = await admin.from('google_nonces').select('nonce', { count: 'exact', head: true }).eq('email', e)
    .gte('created_at', new Date(Date.now() - 3600e3).toISOString())
  if ((count || 0) >= MAX_PER_HOUR) throw new HttpError(429, 'Muitas tentativas. Tente de novo daqui a 1 hora.')
  const nonce = newNonce()
  const { error } = await admin.from('google_nonces').insert({
    nonce, user_id: uid, email: e, kind, expires_at: new Date(Date.now() + NONCE_MINUTES * 60e3).toISOString(),
  })
  if (error) throw new Error(error.message)
  return nonce
}

async function getNonce(nonce: unknown) {
  const n = String(nonce || '')
  if (!/^[0-9a-f]{48}$/.test(n)) throw new HttpError(400, 'Link inválido. Volte ao Órbita e toque em “Confirmar com o Google” de novo.')
  const { data } = await admin.from('google_nonces').select('*').eq('nonce', n).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!data) throw new HttpError(400, 'Este link expirou. Volte ao Órbita e toque em “Confirmar com o Google” de novo.')
  return data as { nonce: string; user_id: string | null; email: string; kind: 'verify' | 'reset'; return_url: string | null; proven_at: string | null }
}

const SITE_PAGE = 'https://onebulord-hue.github.io/orbita/verificar.html'
const okReturn = (u: unknown) => {
  try {
    const x = new URL(String(u))
    return (x.origin === 'https://onebulord-hue.github.io' && x.pathname === '/orbita/verificar.html') ||
      (/^http:\/\/localhost:417[34]$/.test(x.origin) && x.pathname.endsWith('/verificar.html'))
  } catch { return false }
}
const back = (base: string, params: Record<string, string>) => {
  const u = new URL(base)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  return new Response(null, { status: 303, headers: { location: u.toString(), 'cache-control': 'no-store' } })
}

// resposta do Google: confere o token e devolve o nonce já conferido
async function fromGoogle(credential: string) {
  let p: Record<string, unknown>
  try {
    ;({ payload: p } = await jwtVerify(credential, GOOGLE_KEYS, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: CLIENT_ID }))
  } catch { throw new HttpError(400, 'Não deu para confirmar com o Google. Tente de novo.') }
  const n = await getNonce(p.nonce)
  const gEmail = String(p.email || '').toLowerCase()
  if (p.email_verified !== true || !gEmail) throw Object.assign(new HttpError(400, 'O Google não confirmou o e-mail dessa conta.'), { n })
  if (gEmail !== n.email) {
    throw Object.assign(new HttpError(400, `Você escolheu a conta Google ${mask(gEmail)}, mas a conta do Órbita é ${mask(n.email)}. Escolha a conta Google certa.`), { n })
  }
  return n
}

async function googlePost(req: Request) {
  const form = await req.formData().catch(() => null)
  let n: Awaited<ReturnType<typeof getNonce>> | undefined
  try {
    n = await fromGoogle(String(form?.get('credential') || ''))
    const base = n.return_url || SITE_PAGE
    if (n.kind === 'verify') {
      const { data } = await admin.auth.admin.getUserById(n.user_id!)
      if (data.user?.email?.toLowerCase() !== n.email) throw new HttpError(400, 'O e-mail da conta mudou. Volte ao Órbita e tente de novo.')
      await markVerified(n.user_id!, n.email)
      await admin.from('google_nonces').delete().eq('nonce', n.nonce)
      return back(base, { r: 'ok' })
    }
    if (!n.user_id) throw new HttpError(404, 'Este e-mail não tem conta no Órbita. Volte e use “Criar conta”.')
    await admin.from('google_nonces').update({ proven_at: new Date().toISOString() }).eq('nonce', n.nonce)
    return back(base, { n: n.nonce, r: 'senha' })
  } catch (e) {
    const nn = n || (e as any)?.n
    const msg = e instanceof HttpError ? e.message : 'Erro no servidor. Tente de novo.'
    if (!(e instanceof HttpError)) console.error(e)
    return back(nn?.return_url || SITE_PAGE, nn ? { n: nn.nonce, e: msg } : { e: msg })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if ((req.headers.get('content-type') || '').includes('application/x-www-form-urlencoded')) return googlePost(req)
  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')

    if (action === 'status' || action === 'google_start') {
      const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
      const { data } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
      const user = data.user
      if (!user?.email) return json({ error: 'Sessão expirada. Entre de novo.' }, 401)
      if (action === 'status') {
        const v = await verifiedEmail(user.id)
        return json({ required: await required(), verified: !!v && v === user.email.toLowerCase(), email: mask(user.email), ready: !!CLIENT_ID })
      }
      return json({ nonce: await startNonce(user.email, user.id, 'verify') })
    }

    if (action === 'reset_start') {
      const expected = Deno.env.get('ACCESS_CODE')
      if (!expected || body.access !== expected) { await sleep(800); return json({ error: 'Senha de acesso inválida' }, 403) }
      const email = String(body.email || '').trim()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'E-mail inválido' }, 400)
      const { data: uid } = await admin.rpc('admin_user_by_email', { p_email: email })
      // não revela aqui se o e-mail tem conta: isso só aparece depois de provar, pelo Google, que o e-mail é seu
      return json({ nonce: await startNonce(email, (uid as string) || null, 'reset') })
    }

    if (action === 'nonce_info') {
      const n = await getNonce(body.nonce)
      if (okReturn(body.page) && n.return_url !== body.page) await admin.from('google_nonces').update({ return_url: body.page }).eq('nonce', n.nonce)
      return json({ kind: n.kind, email: mask(n.email), client_id: CLIENT_ID, proven: !!n.proven_at, login_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/verify` })
    }

    if (action === 'reset_finish') {
      const n = await getNonce(body.nonce)
      if (n.kind !== 'reset' || !n.proven_at || !n.user_id) throw new HttpError(400, 'Entre com o Google primeiro.')
      const password = String(body.password || '')
      if (password.length < 6) throw new HttpError(400, 'A nova senha precisa ter 6 ou mais caracteres.')
      const { error } = await admin.auth.admin.updateUserById(n.user_id, { password })
      if (error) throw new Error(error.message)
      await markVerified(n.user_id, n.email) // quem entrou com o Google provou que o e-mail é dele
      await admin.from('google_nonces').delete().eq('nonce', n.nonce)
      return json({ ok: true })
    }
    return json({ error: 'Ação inválida' }, 400)
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'Erro no servidor. Tente de novo.' }, 500)
  }
})
