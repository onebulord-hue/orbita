import { useState } from 'react'
import { APPS, appById } from '../apps/registry'
import { cap, greeting } from '../lib/format'
import { Widgets } from './Widgets'

/** Visual do site / PWA (iPad, computador): barra lateral + painel. */
export function WideShell({ name }: { name: string }) {
  const [open, setOpen] = useState<string>('home')
  const app = appById(open)

  return (
    <div className="wide">
      <aside className="side">
        <div className="brand"><img src="./favicon.svg" alt="" /> Órbita</div>
        <button className={`side-item ${open === 'home' ? 'on' : ''}`} onClick={() => setOpen('home')}>
          <span className="mini-icon" style={{ background: 'linear-gradient(135deg,#7c5cff,#22d3ee)' }}>🪐</span> Início
        </button>
        <div className="side-sep">Apps</div>
        {APPS.map((a) => (
          <button key={a.id} className={`side-item ${open === a.id ? 'on' : ''}`} onClick={() => setOpen(a.id)}>
            <span className="mini-icon" style={{ background: a.color }}>{a.icon}</span> {a.name}
          </button>
        ))}
      </aside>
      <main className="main">
        {open === 'home' || !app ? (
          <div className="dash">
            <h1>{greeting()}, {name.split(' ')[0] || 'você'} 👋</h1>
            <p className="muted">{cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p>
            <Widgets onOpen={setOpen} wide />
            <h3 className="section-title">Seus apps</h3>
            <div className="app-cards">
              {APPS.map((a) => (
                <button key={a.id} className="app-card" onClick={() => setOpen(a.id)}>
                  <span className="icon" style={{ background: a.color }}>{a.icon}</span>
                  <b>{a.name}</b>
                  <span className="muted small">{a.desc}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="pane">
            <header className="pane-head">
              <span className="icon" style={{ background: app.color }}>{app.icon}</span>
              <div><h2>{app.name}</h2><span className="muted small">{app.desc}</span></div>
            </header>
            <div className="pane-body"><app.Component key={app.id} /></div>
          </div>
        )}
      </main>
      <nav className="tabbar">
        <button className={open === 'home' ? 'on' : ''} onClick={() => setOpen('home')}><span>🪐</span>Início</button>
        {APPS.filter((a) => a.dock).map((a) => (
          <button key={a.id} className={open === a.id ? 'on' : ''} onClick={() => setOpen(a.id)}><span>{a.icon}</span>{a.name}</button>
        ))}
        <button className={open === 'settings' ? 'on' : ''} onClick={() => setOpen('settings')}><span>⚙️</span>Ajustes</button>
      </nav>
    </div>
  )
}
