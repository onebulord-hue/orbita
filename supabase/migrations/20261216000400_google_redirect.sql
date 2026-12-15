-- Login do Google em modo "redirecionar": o Google devolve o token direto para a função verify,
-- que depois manda a pessoa de volta para a página verificar.html.
alter table public.google_nonces add column if not exists return_url text;
alter table public.google_nonces add column if not exists proven_at timestamptz; -- troca de senha: Google já confirmou, falta a senha nova
