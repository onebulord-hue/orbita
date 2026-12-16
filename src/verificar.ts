// Página verificar.html: a pessoa entra com o Google (modo redirecionar: vai ao Google e volta),
// e o servidor confere se o e-mail do Google é o mesmo da conta do Órbita.
// Só o "nonce" (de uso único) vem no link.
const URL_FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify`
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string
const $ = (id: string) => document.getElementById(id)!
const q = new URLSearchParams(location.search)
const nonce = q.get('n') || ''
const result = q.get('r') || ''
const errMsg = q.get('e') || ''
const page = `${location.origin}${location.pathname}`
history.replaceState(null, '', location.pathname) // tira o nonce da barra de endereço

async function call(body: Record<string, unknown>) {
  const r = await fetch(URL_FN, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: KEY, authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ nonce, ...body }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Erro ${r.status}`)
  return j
}
const showErr = (m: string) => { $('err').textContent = m; $('err').classList.toggle('hide', !m) }
const done = (title: string, msg: string) => {
  $('title').innerHTML = '<span class="ok"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg></span><br>' + title
  $('msg').textContent = msg
  ;['pwform', 'gbtn', 'err'].forEach((id) => $(id).classList.add('hide'))
  $('back').classList.remove('hide')
}

function loadGis() {
  return new Promise<void>((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => ok()
    s.onerror = () => fail(new Error('Não deu para carregar o Google. Confira a internet e recarregue a página.'))
    document.head.appendChild(s)
  })
}

async function main() {
  if (result === 'ok') return done('Conta confirmada!', 'Pode voltar ao Órbita: o app já está liberado.')
  if (!nonce) throw new Error(errMsg || 'Link inválido. Volte ao Órbita e toque em “Confirmar com o Google” de novo.')
  const info = await call({ action: 'nonce_info', page })
  const reset = info.kind === 'reset'
  $('title').textContent = reset ? 'Trocar senha' : 'Confirmar conta'

  if (reset && info.proven) {
    // Google já confirmou: falta a senha nova
    $('msg').innerHTML = `Pronto, o Google confirmou <b>${info.email}</b>. Agora escolha a senha nova.`
    $('pwform').classList.remove('hide')
    $('pwform').addEventListener('submit', async (ev) => {
      ev.preventDefault()
      showErr('')
      const password = ($('pw') as HTMLInputElement).value
      if (password.length < 6) return showErr('A senha precisa ter 6 ou mais caracteres.')
      try {
        await call({ action: 'reset_finish', password })
        done('Senha trocada!', 'Volte ao Órbita e entre com a senha nova.')
      } catch (e: any) { showErr(e.message) }
    })
    return
  }

  $('msg').innerHTML = reset
    ? `Entre com a conta Google <b>${info.email}</b> para provar que o e-mail é seu. Depois você escolhe a senha nova.`
    : `Entre com a conta Google <b>${info.email}</b> para provar que o e-mail é seu.`
  if (errMsg) showErr(errMsg)
  if (!info.client_id) throw new Error('A confirmação pelo Google ainda está sendo configurada. Tente mais tarde.')
  await loadGis()
  const g = (window as any).google.accounts.id
  g.initialize({ client_id: info.client_id, nonce, ux_mode: 'redirect', login_uri: info.login_uri, auto_select: false })
  g.renderButton($('gbtn'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: 300 })
}

main().catch((e) => { $('msg').textContent = ''; showErr(e.message); $('back').classList.remove('hide') })
