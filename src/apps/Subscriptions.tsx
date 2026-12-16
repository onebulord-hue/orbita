import Recurring, { type RecurringConfig } from './finance/Recurring'

export const SUBS_CFG: RecurringConfig = {
  app: 'subscriptions', noun: 'assinatura', icon: 'repeat', allowAnnual: true, allowUSD: true,
  emptyText: 'Cadastre Netflix, Spotify, plano da TIM, iCloud… e veja quanto vai por mês em cada cartão.',
  cats: [
    { name: 'Streaming', icon: 'tv', finance: 'Assinaturas' },
    { name: 'Música', icon: 'music', finance: 'Assinaturas' },
    { name: 'Celular / Internet', icon: 'phone', finance: 'Contas' },
    { name: 'Apps / Software', icon: 'app', finance: 'Assinaturas' },
    { name: 'Nuvem', icon: 'cloud', finance: 'Assinaturas' },
    { name: 'Jogos', icon: 'game', finance: 'Lazer' },
    { name: 'Academia', icon: 'dumbbell', finance: 'Saúde' },
    { name: 'Educação', icon: 'education', finance: 'Educação' },
    { name: 'Clube / Delivery', icon: 'bike', finance: 'Assinaturas' },
    { name: 'Outros', icon: 'package', finance: 'Assinaturas' },
  ],
}
export default function Subscriptions() { return <Recurring cfg={SUBS_CFG} /> }
