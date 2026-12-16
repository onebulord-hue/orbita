import { useState } from 'react'
import { APPS, appById } from '../apps/registry'
import { Home } from './Home'
import { Ico } from './icons'

/** Site / PWA em tela larga (iPad, computador): barra lateral + painel. */
export function WideShell({ name }: { name: string }) {
  const [open, setOpen] = useState<string>(() => (/doc=/.test(location.hash) ? 'docs' : 'home'))
  const app = appById(open)
  const item = (id: string, label: string, icon: string) => (
    <button key={id} className={`side-item ${open === id ? 'on' : ''}`} onClick={() => setOpen(id)}>
      <Ico name={icon} size={19} /> {label}
    </button>
  )

  return (
    <div className="wide">
      <aside className="side">
        <div className="brand"><span className="brand-mark" />Órbita</div>
        {item('home', 'Início', 'house')}
        <div className="side-sep">Apps</div>
        {APPS.filter((a) => !a.hidden).map((a) => item(a.id, a.name, a.icon))}
        <div className="side-fill" />
        {item('settings', 'Ajustes', 'settings')}
      </aside>
      <main className="main">
        {open === 'home' || !app ? (
          <Home name={name} onOpen={setOpen} wide />
        ) : (
          <div className="pane" key={app.id}>
            <h1 className="big-title">{app.name}</h1>
            <app.Component />
          </div>
        )}
      </main>
    </div>
  )
}
