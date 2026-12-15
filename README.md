# 🪐 Órbita

Central de apps pessoal — Finanças, Saúde, Tarefas, Hábitos e Notas num lugar só — com **servidor MCP** para o Claude registrar e consultar tudo por conversa.

| | |
|---|---|
| **Site / PWA (iPad, iPhone, PC)** | https://onebulord-hue.github.io/orbita/ |
| **APK Android** | [Releases](https://github.com/onebulord-hue/orbita/releases/latest) → `orbita.apk` |
| **Banco** | Supabase (Postgres + Auth + Realtime), região São Paulo |
| **MCP** | `https://nowfmmjqjgflqsjfxwtu.supabase.co/functions/v1/mcp/<seu-token>` (gere o token no app → Claude) |

## Como funciona
- **Senha de acesso** → depois **login/cadastro** → **confirmação do e-mail por código** (quando o envio de e-mail está ligado). Cada usuário só vê os próprios dados (RLS), e quem não confirmou o e-mail não lê nem grava nada.
- **Regras de Finanças**: [docs/REGRAS-FINANCAS.md](docs/REGRAS-FINANCAS.md). Testes: `npm test`.
- **Dois visuais, um banco**: o APK tem visual de "celular dentro do celular"; o site tem barra lateral (iPad/PC) e abas (celular).
- **Atualização obrigatória**: o app consulta `version.json` a cada minuto. Se houver versão nova, aparece um aviso que não fecha até atualizar.

## Atualizar
- **Site**: mude o código, aumente `web` em `versions.json` e dê push → GitHub Pages publica e todos recebem o aviso.
- **APK**: aumente `apk` em `versions.json` e dê push → o Actions gera o APK assinado, cria a Release e quem usa o app recebe o aviso.
- **Banco / MCP**: arquivos em `supabase/` → o Actions aplica migrations e publica as funções.

## Chaves e segredos
Nenhuma chave fica no código. Tudo está em **GitHub → Settings → Secrets and variables → Actions** (depois de salvo, ninguém consegue ver o valor):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_ACCESS_TOKEN`, `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD` e `BREVO_API_KEY` (envio dos códigos por e-mail).
O deploy copia `BREVO_API_KEY` para os segredos das funções do Supabase. Para testar o envio: Actions → **Teste de e-mail** → Run workflow.

## Estrutura
```
src/apps/        mini-apps (registre novos em src/apps/registry.tsx)
src/shell/       telas: acesso/login, visual celular, visual site, aviso de atualização
supabase/        migrations + funções (mcp, access, verify) + _shared/money.ts (regras de Finanças)
docs/            regras de Finanças
tests/           testes das regras (npm test)
android/         projeto Capacitor
```
