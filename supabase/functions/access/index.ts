// Senha de acesso ao app + cadastro de usuários (cadastro público fica desligado no Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json } from '../_shared/cors.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action, code, email, password, name } = await req.json()
    const expected = Deno.env.get('ACCESS_CODE')
    if (!expected || !code || code !== expected) {
      await new Promise((r) => setTimeout(r, 800)) // freia tentativas em massa
      return json({ error: 'Senha de acesso inválida' }, 403)
    }
    if (action === 'check') return json({ ok: true })
    if (action === 'signup') {
      if (!email || !password || String(password).length < 6) return json({ error: 'Preencha e-mail e uma senha com 6+ caracteres' }, 400)
      const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: name || '' } })
      if (error) {
        const msg = /already/i.test(error.message) ? 'Este e-mail já tem conta. Use “Entrar”.' : error.message
        return json({ error: msg }, 400)
      }
      return json({ ok: true })
    }
    return json({ error: 'Ação inválida' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
