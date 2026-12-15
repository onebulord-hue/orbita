# Órbita — notas para o Claude

- Stack: React + Vite + TypeScript, Capacitor (Android), Supabase (projeto `nowfmmjqjgflqsjfxwtu`, org Nebulord, conta GitHub onebulord-hue).
- Todo app novo grava na tabela única `public.entries` (app, kind, title, amount, data jsonb, occurred_at, done, source). Não crie tabelas por app sem necessidade.
- Novo mini-app: criar `src/apps/X.tsx`, registrar em `src/apps/registry.tsx`; se o Claude deve usá-lo, adicionar ferramenta em `supabase/functions/mcp/index.ts` (ou usar `registro_livre`).
- Versões ficam em `versions.json` (`web` e `apk`, independentes). Bump `web` = aviso obrigatório no site; bump `apk` = novo APK + aviso no app Android.
- Migrations: novo arquivo em `supabase/migrations/` (nunca editar um já aplicado); CI aplica via `scripts/migrate.py`.
- Segredos (token Supabase, keystore, senha de acesso, conta demo) ficam fora do repo, em `~/.orbita/` no PC do usuário e nos secrets do GitHub.
- Cadastro público do Supabase Auth está desligado; contas só via função `access` com a senha de acesso.
- Interface em português do Brasil.

## Finanças (app `finance`) — tipos (`kind`)
- `account` conta/carteira: data {bank, color, initial}. Saldo = initial + entradas − gastos (não-cartão) − pagamentos de fatura ± transferências + ajustes.
- `card` cartão: data {bank, color, limit, closing_day, due_day, pay_account_id}.
- `expense` / `income`: data {category, account_id | card_id, method, installments, counterpart}. Compra no cartão cai na fatura pelo dia de fechamento; parcelas uma por mês.
- `transfer` {from_account_id, to_account_id}; `invoice_payment` {card_id, account_id, invoice:'YYYY-MM' do vencimento}; `adjust` (valor com sinal) {account_id}.
- Toda a lógica (faturas, saldos, parcelas, resumo) fica em `supabase/functions/_shared/money.ts`, usada pelo app E pelo MCP — mude lá, nunca duplique.
- Apps `subscriptions` e `fixed`: kind `item` com data {category, cycle mensal|anual, day, month, card_id | account_id, active}. Pagar cria um `expense` em finance com {recurring_app, recurring_id, ref_month}.
- Ferramentas MCP de finanças ficam em `supabase/functions/mcp/finance.ts`.
