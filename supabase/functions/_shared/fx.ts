// Cotação do dólar comercial (USD → BRL) no momento. Fonte principal AwesomeAPI (B3/mercado), reserva open.er-api.
let cache: { rate: number; at: number; source: string } | null = null

export async function usdRate(): Promise<{ rate: number; source: string } | null> {
  if (cache && Date.now() - cache.at < 5 * 60e3) return cache
  const tries: [string, (j: any) => number][] = [
    ['https://economia.awesomeapi.com.br/json/last/USD-BRL', (j) => Number(j?.USDBRL?.bid)],
    ['https://open.er-api.com/v6/latest/USD', (j) => Number(j?.rates?.BRL)],
  ]
  for (const [url, pick] of tries) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) })
      const v = pick(await r.json())
      if (v > 1 && v < 50) { cache = { rate: Math.round(v * 10000) / 10000, at: Date.now(), source: new URL(url).host }; return cache }
    } catch { /* tenta a próxima */ }
  }
  return null
}
