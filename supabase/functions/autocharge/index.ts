// Cobrança automática de assinaturas / gastos fixos (data.auto) e cotação do dólar do dia.
// Roda todo dia pelo pg_cron (e quando o app abre Assinaturas). Pode rodar várias vezes: só lança o que falta
// (regra em money.ts + índice único de recurring_id/ref_month no banco).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json } from '../_shared/cors.ts'
import { usdRate } from '../_shared/fx.ts'
import { autoChargeRow, isUSD, todayBRT, type Row } from '../_shared/money.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const today = todayBRT()
  const fx = await usdRate()
  const { data: items, error } = await db.from('entries').select('*').in('app', ['subscriptions', 'fixed']).eq('kind', 'item')
  if (error) return json({ error: error.message }, 500)

  // guarda a cotação do dia nos itens em dólar (para os totais em reais)
  if (fx) {
    for (const it of items as (Row & { user_id: string })[]) {
      if (isUSD(it) && it.data?.fx_day !== today) {
        await db.from('entries').update({ data: { ...it.data, fx_rate: fx.rate, fx_day: today } }).eq('id', it.id)
        it.data = { ...it.data, fx_rate: fx.rate, fx_day: today }
      }
    }
  }

  let charged = 0
  const byUser = new Map<string, (Row & { user_id: string })[]>()
  for (const it of items as (Row & { user_id: string })[]) if (it.data?.auto && it.data?.active !== false) byUser.set(it.user_id, [...(byUser.get(it.user_id) || []), it])
  for (const [uid, list] of byUser) {
    const { data: fin } = await db.from('entries').select('*').eq('user_id', uid).eq('app', 'finance').limit(20000)
    const rows = (fin || []) as Row[]
    for (const it of list) {
      const row = autoChargeRow(it, it.app!, rows, fx?.rate, today)
      if (!row) continue
      const { data: saved, error: e } = await db.from('entries').insert({ ...row, user_id: uid, app: 'finance', source: 'app' }).select().single()
      if (!e && saved) { rows.push(saved as Row); charged++ }
    }
  }
  return json({ rate: fx?.rate ?? null, source: fx?.source ?? null, day: today, charged })
})
