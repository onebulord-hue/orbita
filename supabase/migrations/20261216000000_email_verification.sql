-- Confirmação de conta por código no e-mail.
-- Enquanto ops.settings.require_email_verification = true, quem não confirmou o e-mail não lê nem grava nada.

create schema if not exists ops;
create table if not exists ops.settings (key text primary key, value jsonb not null);
insert into ops.settings (key, value) values ('require_email_verification', 'false'::jsonb) on conflict (key) do nothing;

-- quem já confirmou (o e-mail confirmado precisa ser o e-mail atual da conta)
create table if not exists public.email_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  verified_at timestamptz not null default now()
);
alter table public.email_verifications enable row level security;
create policy "verificação: dono lê" on public.email_verifications for select using (user_id = auth.uid());

-- códigos de 6 dígitos (só o hash). Sem policies: só a função "verify" (service role) mexe aqui.
create table if not exists public.email_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('verify', 'reset')),
  code_hash text not null,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists email_codes_lookup on public.email_codes (lower(email), purpose, created_at desc);
alter table public.email_codes enable row level security;

create or replace function public.user_is_verified(p_uid uuid) returns boolean
language sql stable security definer set search_path = public, ops, auth as $$
  select not coalesce((select value = 'true'::jsonb from ops.settings where key = 'require_email_verification'), false)
      or exists (
        select 1 from public.email_verifications v join auth.users u on u.id = v.user_id
        where v.user_id = p_uid and lower(v.email) = lower(u.email)
      );
$$;
revoke all on function public.user_is_verified(uuid) from public, anon, authenticated;
grant execute on function public.user_is_verified(uuid) to service_role;

create or replace function public.is_verified() returns boolean
language sql stable security definer set search_path = public as $$ select public.user_is_verified(auth.uid()) $$;
revoke all on function public.is_verified() from public, anon;
grant execute on function public.is_verified() to authenticated;

create or replace function public.verification_required() returns boolean
language sql stable security definer set search_path = ops as $$ select coalesce((select value = 'true'::jsonb from ops.settings where key = 'require_email_verification'), false) $$;
grant execute on function public.verification_required() to anon, authenticated, service_role;

-- id de um usuário pelo e-mail (só para as funções do servidor)
create or replace function public.admin_user_by_email(p_email text) returns uuid
language sql stable security definer set search_path = auth as $$ select id from auth.users where lower(email) = lower(p_email) limit 1 $$;
revoke all on function public.admin_user_by_email(text) from public, anon, authenticated;
grant execute on function public.admin_user_by_email(text) to service_role;

-- regras de acesso: dono E e-mail confirmado
drop policy if exists "entries: dono lê" on public.entries;
drop policy if exists "entries: dono cria" on public.entries;
drop policy if exists "entries: dono altera" on public.entries;
drop policy if exists "entries: dono apaga" on public.entries;
create policy "entries: dono lê" on public.entries for select using (user_id = auth.uid() and (select public.is_verified()));
create policy "entries: dono cria" on public.entries for insert with check (user_id = auth.uid() and (select public.is_verified()));
create policy "entries: dono altera" on public.entries for update using (user_id = auth.uid() and (select public.is_verified())) with check (user_id = auth.uid());
create policy "entries: dono apaga" on public.entries for delete using (user_id = auth.uid() and (select public.is_verified()));

drop policy if exists "tokens: dono lê" on public.mcp_tokens;
drop policy if exists "tokens: dono apaga" on public.mcp_tokens;
create policy "tokens: dono lê" on public.mcp_tokens for select using (user_id = auth.uid() and (select public.is_verified()));
create policy "tokens: dono apaga" on public.mcp_tokens for delete using (user_id = auth.uid());

create or replace function public.create_mcp_token(p_label text default 'Claude')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if not public.is_verified() then raise exception 'confirme seu e-mail antes de conectar o Claude'; end if;
  t := 'orb_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.mcp_tokens (user_id, token_hash, label)
  values (auth.uid(), encode(extensions.digest(t, 'sha256'), 'hex'), coalesce(p_label, 'Claude'));
  return t;
end $$;

-- a conta de demonstração não recebe e-mail: já fica confirmada
insert into public.email_verifications (user_id, email)
select id, email from auth.users where email = 'demo@orbita.app'
on conflict (user_id) do nothing;
