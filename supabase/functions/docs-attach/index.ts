// Página anexar.html (link que o Claude manda): depois de enviar o arquivo com o link assinado (uso único, 2 h),
// a página chama esta função, que confere se o arquivo existe mesmo nesse caminho e o liga ao documento.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json } from '../_shared/cors.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'método não permitido' }, 405)
  const b = await req.json().catch(() => ({}))
  const path = String(b.path || '')
  const m = path.match(new RegExp(`^(${UUID})/(${UUID})/([a-z0-9]+-anexo)$`))
  if (!m) return json({ error: 'Link inválido.' }, 400)
  const [, uid, docId, fname] = m
  const { data: files } = await db.storage.from('docs').list(`${uid}/${docId}`, { search: fname })
  const obj = files?.find((f) => f.name === fname)
  if (!obj) return json({ error: 'O arquivo não chegou. Tente de novo.' }, 400)
  const { data: doc } = await db.from('entries').select('id,title,data').eq('id', docId).eq('user_id', uid).eq('app', 'docs').maybeSingle()
  if (!doc) return json({ error: 'Documento não encontrado (foi apagado?).' }, 404)
  const old = doc.data?.file?.path
  const name = String(b.name || 'arquivo').slice(0, 120)
  const file = { path, name, mime: String(b.mime || obj.metadata?.mimetype || '') || undefined, size: Number(b.size) || obj.metadata?.size || undefined }
  await db.from('entries').update({ data: { ...doc.data, file } }).eq('id', docId)
  if (old && old !== path) await db.storage.from('docs').remove([old])
  return json({ ok: true, title: doc.title })
})
