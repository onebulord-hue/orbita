import Recurring, { type RecurringConfig } from './finance/Recurring'

export const SUBS_CFG: RecurringConfig = {
  app: 'subscriptions', noun: 'assinatura', icon: '🔁', allowAnnual: true,
  emptyText: 'Cadastre Netflix, Spotify, plano da TIM, iCloud… e veja quanto vai por mês em cada cartão.',
  cats: [
    { name: 'Streaming', icon: '📺', finance: 'Assinaturas' },
    { name: 'Música', icon: '🎵', finance: 'Assinaturas' },
    { name: 'Celular / Internet', icon: '📱', finance: 'Contas' },
    { name: 'Apps / Software', icon: '💻', finance: 'Assinaturas' },
    { name: 'Nuvem', icon: '☁️', finance: 'Assinaturas' },
    { name: 'Jogos', icon: '🎮', finance: 'Lazer' },
    { name: 'Academia', icon: '🏋️', finance: 'Saúde' },
    { name: 'Educação', icon: '📚', finance: 'Educação' },
    { name: 'Clube / Delivery', icon: '🛵', finance: 'Assinaturas' },
    { name: 'Outros', icon: '📦', finance: 'Assinaturas' },
  ],
}
export default function Subscriptions() { return <Recurring cfg={SUBS_CFG} /> }
