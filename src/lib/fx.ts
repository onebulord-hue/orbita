import { useEffect, useState } from 'react'
import { callFunction } from './supabase'

// Cotação do dólar de agora. A mesma chamada também lança as cobranças automáticas que estiverem no dia.
let cached: { rate: number; at: number } | null = null
let pending: Promise<number | null> | null = null

export function fetchUsdRate(): Promise<number | null> {
  if (cached && Date.now() - cached.at < 10 * 60e3) return Promise.resolve(cached.rate)
  pending ||= callFunction<{ rate: number | null }>('autocharge', {})
    .then((r) => { if (r.rate) cached = { rate: r.rate, at: Date.now() }; return r.rate })
    .catch(() => null)
    .finally(() => { pending = null })
  return pending
}

/** roda a cobrança automática agora (ex.: logo depois de salvar um item automático que vence hoje) */
export function runAutocharge() { cached = null; return fetchUsdRate() }

/** cotação para mostrar; ao abrir a tela também dispara as cobranças automáticas do dia */
export function useUsdRate() {
  const [rate, setRate] = useState<number | null>(cached?.rate ?? null)
  useEffect(() => { runAutocharge().then((r) => r && setRate(r)) }, [])
  return rate
}
