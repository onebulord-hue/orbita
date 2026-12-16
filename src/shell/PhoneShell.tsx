import { useEffect, useState } from 'react'
import { appById } from '../apps/registry'
import { Home } from './Home'
import { Ico } from './icons'

/** Celular (APK e site em tela estreita): tela inicial + app aberto por cima. */
export function PhoneShell({ name }: { name: string }) {
  const [open, setOpen] = useState<string | null>(() => (/doc=/.test(location.hash) ? 'docs' : null))
  const [closing, setClosing] = useState(false)
  const close = () => { setClosing(true); setTimeout(() => { setOpen(null); setClosing(false) }, 160) }

  // Botão "voltar" do Android fecha o app aberto
  useEffect(() => {
    let sub: { remove: () => void } | undefined
    import('@capacitor/app').then(({ App }) => {
      App.addListener('backButton', () => { if (open) close(); else App.minimizeApp() }).then((s) => (sub = s))
    }).catch(() => {})
    return () => sub?.remove()
  }, [open])

  const app = open ? appById(open) : null

  return (
    <div className="phone">
      <div className="home"><Home name={name} onOpen={setOpen} /></div>
      {app && (
        <div className={`app-window ${closing ? 'closing' : ''}`}>
          <div className="app-body">
            <header className="nav">
              <button className="back" onClick={close}><Ico name="back" size={22} stroke={2} /><span>Início</span></button>
            </header>
            <h1 className="big-title">{app.name}</h1>
            <app.Component />
          </div>
        </div>
      )}
    </div>
  )
}
