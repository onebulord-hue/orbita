-- A chave de e-mail agora vem só dos segredos do GitHub/Supabase: remove a configuração pelo app (1.2.1).
drop table if exists public.app_secrets;
drop function if exists public.admin_user_id();
delete from ops.settings where key = 'admin_user_id';
