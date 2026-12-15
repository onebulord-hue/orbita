-- Confirmação de conta pelo Google (substitui os códigos por e-mail).
-- Cada tentativa gera um "nonce" de uso único, válido por 15 minutos, que vai
-- dentro do token do Google: assim o token só serve para aquela tentativa.
create table if not exists public.google_nonces (
  nonce      text primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  email      text not null,
  kind       text not null check (kind in ('verify', 'reset')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists google_nonces_email_idx on public.google_nonces (email, created_at);
alter table public.google_nonces enable row level security;
revoke all on public.google_nonces from anon, authenticated;

-- os códigos por e-mail não existem mais
drop table if exists public.email_codes;
