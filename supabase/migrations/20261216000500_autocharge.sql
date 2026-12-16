-- Cobrança automática de assinaturas/gastos fixos (com dólar do dia).
-- Um pagamento por mês por item, garantido também no banco (a função pode rodar mais de uma vez).
create unique index if not exists entries_recurring_once
  on public.entries ((data->>'recurring_id'), (data->>'ref_month'))
  where app = 'finance' and kind = 'expense' and data ? 'recurring_id';

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- todo dia às 09:05 e 18:05 de Brasília (12:05 e 21:05 UTC)
do $$ begin perform cron.unschedule('orbita-autocharge'); exception when others then null; end $$;
select cron.schedule('orbita-autocharge', '5 12,21 * * *',
  $$ select net.http_post(url := 'https://nowfmmjqjgflqsjfxwtu.supabase.co/functions/v1/autocharge', body := '{}'::jsonb, headers := '{"content-type":"application/json"}'::jsonb) $$);
