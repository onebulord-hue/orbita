import type { Entry } from '../../lib/entries'
import { Ico } from '../../shell/icons'

export const BANKS: { name: string; color: string; fg?: string }[] = [
  { name: 'Nubank', color: '#820ad1' },
  { name: 'Inter', color: '#ff7a00' },
  { name: 'Santander', color: '#ec0000' },
  { name: 'Mercado Pago', color: '#00a6e6' },
  { name: 'Itaú', color: '#ec7000' },
  { name: 'Bradesco', color: '#cc092f' },
  { name: 'Caixa', color: '#0070af' },
  { name: 'Banco do Brasil', color: '#f8d117', fg: '#0b2a6b' },
  { name: 'C6 Bank', color: '#2b2b2b' },
  { name: 'PicPay', color: '#21c25e' },
  { name: 'PagBank', color: '#1bb99a' },
  { name: 'Neon', color: '#00b7e8' },
  { name: 'Will Bank', color: '#ffd200', fg: '#222' },
  { name: 'Sicredi', color: '#3fa110' },
  { name: 'Carteira', color: '#4b5563' },
  { name: 'Outro', color: '#64748b' },
]
export const bankOf = (name?: string) => BANKS.find((b) => b.name === name) || BANKS[BANKS.length - 1]
export const colorOf = (e?: Entry) => e?.data?.color || bankOf(e?.data?.bank).color
const initials = (s: string) => s.replace(/cart[aã]o|conta/gi, '').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'

export function BankBadge({ e, size = 38, icon }: { e?: Entry; size?: number; icon?: string }) {
  const b = bankOf(e?.data?.bank)
  return (
    <span className="bank-badge" style={{ width: size, height: size, background: colorOf(e), color: b.fg || '#fff', fontSize: size * 0.36 }}>
      {icon ? <Ico name={icon} size={Math.round(size * 0.52)} /> : e?.data?.bank === 'Carteira' ? <Ico name="cash" size={Math.round(size * 0.52)} /> : initials(e?.data?.bank || e?.title || '?')}
    </span>
  )
}

export type Source = { type: 'account' | 'card'; id: string } | null

/** Chips para escolher de onde saiu / para onde foi o dinheiro */
export function SourcePicker({ accounts, cards, value, onChange, allowCards = true, label }: {
  accounts: Entry[]; cards: Entry[]; value: Source; onChange: (s: Source) => void; allowCards?: boolean; label: string
}) {
  const none = accounts.length === 0 && (!allowCards || cards.length === 0)
  return (
    <div className="picker">
      <span className="picker-label">{label}</span>
      {none && <span className="muted small">Cadastre suas contas e cartões em Finanças → Contas / Cartões.</span>}
      <div className="chips">
        {accounts.map((a) => (
          <button type="button" key={a.id} className={`chip src ${value?.id === a.id ? 'on' : ''}`} onClick={() => onChange(value?.id === a.id ? null : { type: 'account', id: a.id })}>
            <BankBadge e={a} size={20} /> {a.title}
          </button>
        ))}
        {allowCards && cards.map((c) => (
          <button type="button" key={c.id} className={`chip src ${value?.id === c.id ? 'on' : ''}`} onClick={() => onChange(value?.id === c.id ? null : { type: 'card', id: c.id })}>
            <BankBadge e={c} size={20} icon="card" /> {c.title}
          </button>
        ))}
      </div>
    </div>
  )
}

export const sourceData = (s: Source) => (s ? (s.type === 'card' ? { card_id: s.id, method: 'credito' } : { account_id: s.id }) : {})
export const sourceOf = (d: Record<string, any> | undefined): Source => (d?.card_id ? { type: 'card', id: d.card_id } : d?.account_id ? { type: 'account', id: d.account_id } : null)
