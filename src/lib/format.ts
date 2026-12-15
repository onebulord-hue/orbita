export const brl = (n: number) => (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const num = (n: number, d = 1) => (n || 0).toLocaleString('pt-BR', { maximumFractionDigits: d })
export const todayISO = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const localDay = (iso: string) => {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const monthKey = (iso: string) => localDay(iso).slice(0, 7)
export const dayLabel = (day: string) => {
  const t = todayISO()
  if (day === t) return 'Hoje'
  const y = new Date(Date.now() - 86400000)
  if (day === localDay(y.toISOString())) return 'Ontem'
  const [yy, mm, dd] = day.split('-').map(Number)
  return cap(new Date(yy, mm - 1, dd).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }))
}
export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number)
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
/** converte "YYYY-MM-DD" (data local) em ISO ao meio-dia local, evitando virar o dia por fuso */
export const dayToISO = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toISOString()
}
export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
