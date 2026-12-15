-- Configuração do envio de e-mail pelo próprio app (painel do administrador em Ajustes).
-- A chave do provedor fica numa tabela sem policies: só as funções do servidor (service role) leem.
create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- dono do app: a primeira conta real (a do usuário que criou o Órbita)
insert into ops.settings (key, value)
select 'admin_user_id', to_jsonb(id::text) from auth.users
where email not like '%@orbita.app' order by created_at limit 1
on conflict (key) do nothing;

create or replace function public.admin_user_id() returns uuid
language sql stable security definer set search_path = ops as $$ select (value #>> '{}')::uuid from ops.settings where key = 'admin_user_id' $$;
revoke all on function public.admin_user_id() from public, anon, authenticated;
grant execute on function public.admin_user_id() to service_role;

create or replace function public.set_verification_required(p_on boolean) returns void
language sql security definer set search_path = ops as $$
  insert into ops.settings (key, value) values ('require_email_verification', to_jsonb(p_on))
  on conflict (key) do update set value = excluded.value
$$;
revoke all on function public.set_verification_required(boolean) from public, anon, authenticated;
grant execute on function public.set_verification_required(boolean) to service_role;
