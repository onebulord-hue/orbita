import { useEffect, useState } from 'react'
import { APP_VERSION, TARGET, VERSION_URL } from '../lib/config'
import { Ico } from './icons'

type Remote = { web: string; apk: string; apkUrl?: string; notes?: string }

const cmp = (a: string, b: string) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** Verifica se há versão nova. Se houver, mostra um aviso que NÃO pode ser fechado: atualizar é obrigatório. */
export function UpdateGate() {
  const [remote, setRemote] = useState<Remote | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (import.meta.env.DEV) return
    let stop = false
    const check = async () => {
      try {
        const r: Remote = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' }).then((x) => x.json())
        const latest = TARGET === 'apk' ? r.apk : r.web
        if (!stop && latest && cmp(latest, APP_VERSION) > 0) setRemote(r)
      } catch { /* sem internet: tenta de novo depois */ }
    }
    check()
    const t = setInterval(check, 60_000)
    const onVis = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVis)
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  if (!remote) return null
  const latest = TARGET === 'apk' ? remote.apk : remote.web

  const update = async () => {
    setBusy(true)
    if (TARGET === 'apk') {
      const url = remote.apkUrl!
      try {
        const { Browser } = await import('@capacitor/browser')
        await Browser.open({ url })
      } catch { window.open(url, '_blank') }
      setBusy(false)
      return
    }
    try {
      const regs = await navigator.serviceWorker?.getRegistrations()
      await Promise.all((regs || []).map((r) => r.unregister()))
      const keys = await caches?.keys()
      await Promise.all((keys || []).map((k) => caches.delete(k)))
    } catch { /* ignore */ }
    location.replace(location.pathname + '?v=' + latest)
  }

  return (
    <div className="update-backdrop" role="alertdialog" aria-modal="true">
      <div className="update-card">
        <div className="update-icon"><Ico name="up" size={26} /></div>
        <h2>Atualização obrigatória</h2>
        <p>
          Uma nova versão do Órbita está disponível (<b>{APP_VERSION}</b> → <b>{latest}</b>).
          Para continuar usando, atualize agora.
        </p>
        {remote.notes && <p className="muted small">{remote.notes}</p>}
        <button className="btn primary block" onClick={update} disabled={busy}>
          {TARGET === 'apk' ? 'Baixar e instalar nova versão' : busy ? 'Atualizando…' : 'Atualizar agora'}
        </button>
        {TARGET === 'apk' && <p className="muted small">Depois de baixar, abra o arquivo .apk e toque em “Atualizar”.</p>}
      </div>
    </div>
  )
}
