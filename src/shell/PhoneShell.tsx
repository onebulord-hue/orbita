import { useEffect, useState } from 'react'
import { APPS, appById } from '../apps/registry'
import { cap, greeting } from '../lib/format'
import { Widgets } from './Widgets'

/** Visual do APK (celular): tela inicial como um "celular dentro do celular". */
export function PhoneShell({ name }: { name: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t) }, [])

  const close = () => { setClosing(true); setTimeout(() => { setOpen(null); setClosing(false) }, 180) }

  // Botão "voltar" do Android fecha o app aberto
  useEffect(() => {
    let sub: { remove: () => void } | undefined
    import('@capacitor/app').then(({ App }) => {
      App.addListener('backButton', () => { if (open) close(); else App.minimizeApp() }).then((s) => (sub = s))
    }).catch(() => {})
    return () => sub?.remove()
  }, [open])

  const app = open ? appById(open) : null
  const grid = APPS
  const dock = APPS.filter((a) => a.dock)

  return (
    <div className="phone">
      <div className="home">
        <header className="home-head">
          <div>
            <div className="clock">{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
            <div className="date">{cap(now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          </div>
          <div className="hello">{greeting()},<br /><b>{name.split(' ')[0] || 'você'}</b></div>
        </header>

        <Widgets onOpen={setOpen} />

        <div className="grid">
          {grid.map((a) => (
            <button key={a.id} className="app-icon" onClick={() => setOpen(a.id)}>
              <span className="icon" style={{ background: a.color }}>{a.icon}</span>
              <span className="label">{a.name}</span>
            </button>
          ))}
        </div>

        <nav className="dock">
          {dock.map((a) => (
            <button key={a.id} className="app-icon" onClick={() => setOpen(a.id)} aria-label={a.name}>
              <span className="icon" style={{ background: a.color }}>{a.icon}</span>
            </button>
          ))}
        </nav>
      </div>

      {app && (
        <div className={`app-window ${closing ? 'closing' : ''}`}>
          <header className="app-bar">
            <button className="back" onClick={close}>‹ Início</button>
            <span className="app-bar-title"><span className="mini-icon" style={{ background: app.color }}>{app.icon}</span>{app.name}</span>
            <span style={{ width: 64 }} />
          </header>
          <div className="app-body"><app.Component /></div>
        </div>
      )}
    </div>
  )
}
