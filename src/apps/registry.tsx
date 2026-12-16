import type { ComponentType } from 'react'
import Finance from './finance/Finance'
import Subscriptions from './Subscriptions'
import Fixed from './Fixed'
import Docs from './docs/Docs'
import Settings from './Settings'

export type AppDef = {
  id: string
  name: string
  icon: string // nome do ícone em shell/icons.tsx
  desc: string
  Component: ComponentType
  hidden?: boolean // não aparece na grade de apps (ex.: Ajustes, aberto pelo perfil)
}

/** Só os apps que estão em uso. Os outros saem até serem refeitos (os dados continuam no banco). */
export const APPS: AppDef[] = [
  { id: 'finance', name: 'Finanças', icon: 'wallet', desc: 'Contas, cartões, faturas e gastos', Component: Finance },
  { id: 'subscriptions', name: 'Assinaturas', icon: 'repeat', desc: 'Streaming, planos e apps que cobram todo mês', Component: Subscriptions },
  { id: 'fixed', name: 'Gastos fixos', icon: 'bill', desc: 'Aluguel, luz, água e contas do mês', Component: Fixed },
  { id: 'docs', name: 'Documentos', icon: 'folder', desc: 'Documentos, notas fiscais e garantias', Component: Docs },
  { id: 'settings', name: 'Ajustes', icon: 'settings', desc: 'Perfil, Claude e conta', Component: Settings, hidden: true },
]

export const appById = (id: string) => APPS.find((a) => a.id === id)
