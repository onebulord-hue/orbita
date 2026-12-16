// Página anexar.html: link que o Claude manda depois de guardar um documento sem o arquivo.
// O link traz um envio assinado (uso único, vale 2 horas) só para a pasta daquele documento. Não pede login.
import { createClient } from '@supabase/supabase-js'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string
const sb = createClient(URL_, KEY, { auth: { persistSession: false } })
const $ = (id: string) => document.getElementById(id)!
const h = new URLSearchParams(location.hash.slice(1))
const path = h.get('p') || '', token = h.get('t') || '', name = h.get('n') || ''
history.replaceState(null, '', location.pathname) // tira o link da barra de endereço
if (name) $('doc').textContent = name

const err = (m: string) => { $('err').textContent = m; $('err').classList.toggle('hide', !m) }
if (!path || !token) { err('Link incompleto. Peça ao Claude um novo link para anexar.'); $('pick').classList.add('hide') }

async function send(file?: File) {
  if (!file) return
  if (file.size > 25 * 1024 * 1024) return err('Arquivo maior que 25 MB.')
  err(''); $('pick').classList.add('hide')
  $('file').textContent = file.name; $('file').classList.remove('hide'); $('bar').classList.remove('hide')
  const bar = $('bar').firstElementChild as HTMLElement
  bar.style.width = '35%'
  const { error } = await sb.storage.from('docs').uploadToSignedUrl(path, token, file, { contentType: file.type || 'application/octet-stream' })
  if (error) { err(/expired|invalid|signature/i.test(error.message) ? 'Este link expirou (vale 2 horas). Peça ao Claude um novo.' : `Não deu para enviar: ${error.message}`); $('pick').classList.remove('hide'); $('bar').classList.add('hide'); return }
  bar.style.width = '80%'
  const r = await fetch(`${URL_}/functions/v1/docs-attach`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: `Bearer ${KEY}` }, body: JSON.stringify({ path, name: file.name, mime: file.type, size: file.size }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { err(j.error || 'Não deu para ligar o arquivo ao documento.'); return }
  bar.style.width = '100%'
  $('title').innerHTML = '<span class="ok">Arquivo anexado</span>'
  $('msg').innerHTML = `Pronto! <b></b> já está com o arquivo no app Documentos.`
  ;($('msg').querySelector('b') as HTMLElement).textContent = j.title || name || 'O documento'
  $('back').classList.remove('hide')
}
$('bf').onclick = () => $('f').click()
$('bc').onclick = () => $('c').click()
$('f').onchange = (e) => send((e.target as HTMLInputElement).files?.[0])
$('c').onchange = (e) => send((e.target as HTMLInputElement).files?.[0])
