// Cotação do dólar comercial (USD → BRL) no momento: AwesomeAPI, depois Yahoo Finance (ambas ao vivo), reserva open.er-api (diária).
let cache: { rate: number; at: number; source: string } | null = null

export async function usdRate(): Promise<{ rate: number; source: string } | null> {
  if (cache && Date.now() - cache.at < 5 * 60e3) return cache
  const tries: [string, (j: any) => number][] = [
    ['https://economia.awesomeapi.com.br/json/last/USD-BRL', (j) => Number(j?.USDBRL?.bid)],
    ['https://query1.finance.yahoo.com/v8/finance/chart/BRL=X?interval=1d&range=1d', (j) => Number(j?.chart?.result?.[0]?.meta?.regularMarketPrice)],
    ['https://open.er-api.com/v6/latest/USD', (j) => Number(j?.rates?.BRL)],
  ]
  for (const [url, pick] of tries) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (orbita)', accept: 'application/json' } })
      const v = pick(await r.json())
      if (v > 1 && v < 50) { cache = { rate: Math.round(v * 10000) / 10000, at: Date.now(), source: new URL(url).host }; return cache }
    } catch { /* tenta a próxima */ }
  }
  return null
}
