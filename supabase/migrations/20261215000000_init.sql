-- Órbita: um banco único para todos os mini-apps.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app text not null,            -- finance | health | tasks | notes | habits | ... (apps futuros)
  kind text not null,           -- expense | income | water | weight | task | note | habit | check ...
  title text,
  amount numeric,
  data jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  done boolean not null default false,
  source text not null default 'app', -- app | claude
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists entries_user_app_time on public.entries (user_id, app, occurred_at desc);
create index if not exists entries_data_gin on public.entries using gin (data);

alter table public.entries enable row level security;
create policy "entries: dono lê" on public.entries for select using (user_id = auth.uid());
create policy "entries: dono cria" on public.entries for insert with check (user_id = auth.uid());
create policy "entries: dono altera" on public.entries for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "entries: dono apaga" on public.entries for delete using (user_id = auth.uid());

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger entries_touch before update on public.entries for each row execute function public.touch_updated_at();

-- Tokens do conector MCP (guardamos só o hash)
create table if not exists public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Claude',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.mcp_tokens enable row level security;
create policy "tokens: dono lê" on public.mcp_tokens for select using (user_id = auth.uid());
create policy "tokens: dono apaga" on public.mcp_tokens for delete using (user_id = auth.uid());

create or replace function public.create_mcp_token(p_label text default 'Claude')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  t := 'orb_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.mcp_tokens (user_id, token_hash, label)
  values (auth.uid(), encode(extensions.digest(t, 'sha256'), 'hex'), coalesce(p_label, 'Claude'));
  return t;
end $$;
revoke all on function public.create_mcp_token(text) from public, anon;
grant execute on function public.create_mcp_token(text) to authenticated;

-- tempo real: o que o Claude registra aparece na hora no app
alter publication supabase_realtime add table public.entries;
