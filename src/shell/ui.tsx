import type { ReactNode } from 'react'
import { Ico } from './icons'

export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><Ico name="close" size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: 'pos' | 'neg' | 'accent'; sub?: ReactNode }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}

/** Estado vazio: `icon` é o nome de um ícone (shell/icons.tsx). */
export function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Ico name={icon} size={26} /></div>
      <p>{text}</p>
    </div>
  )
}

export function Fab({ onClick, label = 'Adicionar' }: { onClick: () => void; label?: string }) {
  return <button className="fab" onClick={onClick} aria-label={label}><Ico name="plus" size={26} stroke={2.2} /></button>
}

export function SourceTag({ source }: { source: string }) {
  return source === 'claude' ? <span className="tag claude" title="Registrado pelo Claude"><Ico name="claude" size={11} stroke={2} /> Claude</span> : null
}
