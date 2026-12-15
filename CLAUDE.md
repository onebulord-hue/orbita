# Órbita — notas para o Claude

- Stack: React + Vite + TypeScript, Capacitor (Android), Supabase (projeto `nowfmmjqjgflqsjfxwtu`, org Nebulord, conta GitHub onebulord-hue).
- Todo app novo grava na tabela única `public.entries` (app, kind, title, amount, data jsonb, occurred_at, done, source). Não crie tabelas por app sem necessidade.
- Novo mini-app: criar `src/apps/X.tsx`, registrar em `src/apps/registry.tsx`; se o Claude deve usá-lo, adicionar ferramenta em `supabase/functions/mcp/index.ts` (ou usar `registro_livre`).
- Versões ficam em `versions.json` (`web` e `apk`, independentes). Bump `web` = aviso obrigatório no site; bump `apk` = novo APK + aviso no app Android.
- Migrations: novo arquivo em `supabase/migrations/` (nunca editar um já aplicado); CI aplica via `scripts/migrate.py`.
- Segredos (token Supabase, keystore, senha de acesso, conta demo) ficam fora do repo, em `~/.orbita/` no PC do usuário e nos secrets do GitHub.
- Cadastro público do Supabase Auth está desligado; contas só via função `access` com a senha de acesso.
- Interface em português do Brasil.
