# Órbita — notas para o Claude

- Stack: React + Vite + TypeScript, Capacitor (Android), Supabase (projeto `nowfmmjqjgflqsjfxwtu`, org Nebulord, conta GitHub onebulord-hue).
- Todo app novo grava na tabela única `public.entries` (app, kind, title, amount, data jsonb, occurred_at, done, source). Não crie tabelas por app sem necessidade.
- Novo mini-app: criar `src/apps/X.tsx`, registrar em `src/apps/registry.tsx`; se o Claude deve usá-lo, adicionar ferramenta em `supabase/functions/mcp/index.ts` (ou usar `registro_livre`).
- Versões ficam em `versions.json` (`web` e `apk`, independentes). Bump `web` = aviso obrigatório no site; bump `apk` = novo APK + aviso no app Android.
- Migrations: novo arquivo em `supabase/migrations/` (nunca editar um já aplicado); CI aplica via `scripts/migrate.py`.
- Segredos (token Supabase, keystore, senha de acesso, conta demo) ficam fora do repo, em `~/.orbita/` no PC do usuário e nos secrets do GitHub. Nem `.env` vai para o repo: o build lê `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` dos secrets do GitHub (local: `.env` ignorado pelo git). O usuário não quer nenhuma chave visível.
- Cadastro público do Supabase Auth está desligado; contas só via função `access` com a senha de acesso.
- Interface em português do Brasil.

## Finanças (app `finance`) — regras completas em `docs/REGRAS-FINANCAS.md`
- Toda a lógica (faturas, saldos, parcelas, resumo, campos obrigatórios, prévia de efeitos, pendências) fica em `supabase/functions/_shared/money.ts`, usada pelo app E pelo MCP — mude lá, nunca duplique. Testes: `npm test` (`tests/money.test.ts`); rode depois de mexer em regra.
- Tipos (`kind`): `account` {bank, color, initial, archived}; `card` {bank, color, limit, closing_day, due_day, pay_account_id, archived};
  `expense` / `income` / `refund` {category, account_id | card_id, method, installments, counterpart, period, time, invoice?};
  `transfer` {from_account_id, to_account_id}; `invoice_payment` {card_id, account_id, invoice}; `adjust` (valor com sinal) {account_id}; `budget` {category, limit}.
- Compra no cartão: `data.invoice` ('YYYY-MM' do vencimento) é gravado na hora (`draftToRow`) e não muda se o fechamento do cartão mudar; "mover fatura" muda e marca `invoice_moved`.
- Transferência, pagamento de fatura e ajuste NÃO contam como entrada/gasto do mês. Estorno abate gasto (não é entrada).
- Campos obrigatórios: `missingFields`. "Não sei" (`UNKNOWN`) só vale para quem/onde e vira pendência. Data no futuro é recusada; dia diferente de hoje exige turno.
- Apps `subscriptions` e `fixed`: kind `item` {category, cycle mensal|anual, day, month, card_id | account_id, active, skipped: ['YYYY-MM']}. Pagar cria um `expense` em finance com {recurring_app, recurring_id, ref_month}; situação do mês em `recurringState`.
- Ferramentas MCP de finanças: `supabase/functions/mcp/finance.ts`. Erro `Ask` vira "PERGUNTE AO USUÁRIO…" para o Claude perguntar em vez de inventar.

## Confirmação de conta
- Tabelas `email_verifications` (quem confirmou) e `email_codes` (hash do código, 15 min, 5 tentativas, 1 envio/min, 5/hora). Função `verify` (status/send/check com login; reset_send/reset com a senha de acesso).
- Envio: Brevo. A chave só existe no segredo `BREVO_API_KEY` do GitHub; o workflow Supabase copia para os segredos das funções. Remetente = o verificado na conta Brevo (ou `MAIL_FROM`). Teste: workflow "Teste de e-mail". Liga com `select public.set_verification_required(true)` (SQL, service role).
- Conta nunca confirmada pode ser retomada por quem se cadastra de novo com o mesmo e-mail (função `access`), mas só entra de fato quem confirmar o código.
