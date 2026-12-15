import type { ComponentType } from 'react'
import Finance from './Finance'
import Health from './Health'
import Tasks from './Tasks'
import Notes from './Notes'
import Habits from './Habits'
import Claude from './Claude'
import Settings from './Settings'

export type AppDef = {
  id: string
  name: string
  icon: string
  color: string // gradiente do ícone
  desc: string
  Component: ComponentType
  dock?: boolean
}

export const APPS: AppDef[] = [
  { id: 'finance', name: 'Finanças', icon: '💰', color: 'linear-gradient(135deg,#22c55e,#0ea5e9)', desc: 'Receitas, despesas e saldo do mês', Component: Finance, dock: true },
  { id: 'health', name: 'Saúde', icon: '❤️', color: 'linear-gradient(135deg,#f43f5e,#f97316)', desc: 'Água, peso, sono, humor e treinos', Component: Health, dock: true },
  { id: 'tasks', name: 'Tarefas', icon: '✅', color: 'linear-gradient(135deg,#6366f1,#22d3ee)', desc: 'Sua lista de afazeres', Component: Tasks, dock: true },
  { id: 'habits', name: 'Hábitos', icon: '🔥', color: 'linear-gradient(135deg,#f59e0b,#ef4444)', desc: 'Marque seus hábitos diários', Component: Habits },
  { id: 'notes', name: 'Notas', icon: '📝', color: 'linear-gradient(135deg,#eab308,#a3e635)', desc: 'Anotações rápidas', Component: Notes },
  { id: 'claude', name: 'Claude', icon: '✦', color: 'linear-gradient(135deg,#d97757,#7c5cff)', desc: 'Conecte o Claude via MCP', Component: Claude, dock: true },
  { id: 'settings', name: 'Ajustes', icon: '⚙️', color: 'linear-gradient(135deg,#64748b,#334155)', desc: 'Conta e preferências', Component: Settings },
]

export const appById = (id: string) => APPS.find((a) => a.id === id)
