# Órbita — notas para o Claude

- Stack: React + Vite + TypeScript, Capacitor (Android), Supabase (projeto `nowfmmjqjgflqsjfxwtu`, org Nebulord, conta GitHub onebulord-hue).
- Todo app novo grava na tabela única `public.entries` (app, kind, title, amount, data jsonb, occurred_at, done, source). Não crie tabelas por app sem necessidade.
- Novo mini-app: criar `src/apps/X.tsx`, registrar em `src/apps/registry.tsx`; se o Claude deve usá-lo, adicionar ferramenta em `supabase/functions/mcp/index.ts` (ou usar `registro_livre`).
- Versões ficam em `versions.json` (`web` e `apk`, independentes). Bump `web` = aviso obrigatório no site; bump `apk` = novo APK + aviso no app Android.
- Migrations: novo arquivo em `supabase/migrations/` (nunca editar um já aplicado); CI aplica via `scripts/migrate.py`.
- Segredos (token Supabase, keystore, senha de acesso, conta demo) ficam fora do repo, em `~/.orbita/` no PC do usuário e nos secrets do GitHub. Nem `.env` vai para o repo: o build lê `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` dos secrets do GitHub (local: `.env` ignorado pelo git). O usuário não quer nenhuma chave visível.
- Cadastro público do Supabase Auth está desligado; contas só via função `access` com a senha de acesso.
- Interface em português do Brasil.
- Apps visíveis: Finanças, Assinaturas, Gastos fixos e Documentos (Saúde, Tarefas, Hábitos e Notas saíram em 1.4.0; dados continuam no banco). Ajustes (perfil + conectar ao Claude) abre pelo avatar/barra lateral.
- Visual (1.4.0, "B"): escuro estilo app de banco, cor de destaque lima `#C9F26B`, fonte Manrope (local, `@fontsource-variable/manrope`), ícones Lucide via `src/shell/icons.tsx` (`<Ico name>`, `IconBox`, `BrandBox`). Nada de emoji na interface.

## Finanças (app `finance`) — regras completas em `docs/REGRAS-FINANCAS.md`
- Toda a lógica (faturas, saldos, parcelas, resumo, campos obrigatórios, prévia de efeitos, pendências) fica em `supabase/functions/_shared/money.ts`, usada pelo app E pelo MCP — mude lá, nunca duplique. Testes: `npm test` (`tests/money.test.ts`); rode depois de mexer em regra.
- Tipos (`kind`): `account` {bank, color, initial, archived}; `card` {bank, color, limit, closing_day, due_day, pay_account_id, archived};
  `expense` / `income` / `refund` {category, account_id | card_id, method, installments, counterpart, period, time, invoice?};
  `transfer` {from_account_id, to_account_id}; `invoice_payment` {card_id, account_id, invoice}; `adjust` (valor com sinal) {account_id}; `budget` {category, limit}.
- Compra no cartão: `data.invoice` ('YYYY-MM' do vencimento) é gravado na hora (`draftToRow`) e não muda se o fechamento do cartão mudar; "mover fatura" muda e marca `invoice_moved`.
- Transferência, pagamento de fatura e ajuste NÃO contam como entrada/gasto do mês. Estorno abate gasto (não é entrada).
- Campos: `missingFields` (depois de `fillDefaults`). "Não sei" (`UNKNOWN`) vale para quem/onde e vira pendência. Data futura: no cartão (`isFutureCard`) 1 parcela, `data.scheduled`, sem turno; na conta, agendado (`data.scheduled`, fora do saldo até o dia); `fatura` (AAAA-MM) põe o valor exato numa fatura (`Draft.invoice`). Dia passado exige turno. Repetido também = mesmo valor na mesma fatura quando é lançamento futuro (avisa, `confirmar_repetido`).
- Apps `subscriptions` e `fixed`: kind `item` {category, cycle mensal|anual, day, month, card_id | account_id, active, skipped: ['YYYY-MM']}. Pagar cria um `expense` em finance com {recurring_app, recurring_id, ref_month}; situação do mês em `recurringState`.
- Extrato (aba de Finanças, 1.5.0): `statement`/`statementTotals` em money.ts (parcela N no mês da compra + N−1, mesma regra do resumo); tela em `src/apps/finance/Statement.tsx` (período, busca, tipo, categoria, conta/cartão, ordenar). Linha de lançamento compartilhada: `TxRow.tsx`.
- Assinatura em dólar / automático (1.6.0): item com `currency:'USD'` (valor em US$), `iof` (soma 3,5%), `fx_rate`/`fx_day` (cotação guardada todo dia); `auto` + `auto_since` = lança sozinho no dia (`autoChargeRow`, valor em reais pela cotação do momento, `data.fx` no gasto). Função `autocharge` (sem login, idempotente; índice único `entries_recurring_once`) roda pelo pg_cron 09:05 e 18:05 BRT e quando o app abre Assinaturas. Cotação: `_shared/fx.ts` (AwesomeAPI → Yahoo → open.er-api). Totais em reais: `itemBRL`/`itemMonthlyBRL`.
- Faturas mês a mês (1.9.0): `src/apps/finance/InvoiceChart.tsx` no topo da aba Cartões. Barras pelo mês de VENCIMENTO (`cardInvoices`), um cartão ou todos empilhados na cor de cada cartão, 6/12 meses + 3 meses a vencer (parcelas já lançadas, apagadas), linha de média dos meses fechados, toque no mês = detalhe e comparação com o anterior, "Ver em lista". Botão Barras/Linhas (1.9.1, lembra a escolha em localStorage `orb-inv-mode`): nas linhas, uma linha por cartão + linha "total" quando são vários; parte a vencer tracejada.
- Ferramentas MCP de finanças: `supabase/functions/mcp/finance.ts`. Erro `Ask` vira resposta normal `{ok:false, pergunte_ao_usuario}` (não erro), para o Claude perguntar sem achar que quebrou.
- Modo administrador (1.8.0): só valor, tipo e conta/cartão são obrigatórios. `fillDefaults` (money.ts) completa forma Pix, 1 parcela, quem "Não sei", turno, categoria Outros, descrição; o MCP devolve `preenchido_automaticamente`. O app (TxForm) usa a mesma regra. Conta/cartão: nome exato vence e a forma decide (Pix/débito/boleto/depósito → conta; crédito/parcelas/fatura → cartão). Data futura na conta = `data.scheduled` (agendado, fora do saldo até o dia). Gasto com "fatura" na descrição vindo de conta vira `pagar_fatura` (que aceita data e mês sem compras lançadas). Ferramentas extras: apagar_lancamento, editar_conta_ou_cartao.

## Documentos (app `docs`, 1.7.0) — um app com duas abas: Documentos e Garantias
- Registro: entries { app 'docs', kind 'doc', title, amount (valor da nota/produto), occurred_at (emissão / data da compra), data: {category, type, holder, number, issuer, expires, notes, tags, text, file {path,name,mime,size}, warranty {product, store, months, ext_months, ext_value, serial}} }.
- Regras (pastas, garantia a partir da compra + estendida depois, validade "vencendo" ≤ 60 dias, garantia "acabando" ≤ 30 dias, busca sem acento, alertas): `supabase/functions/_shared/docs.ts`; testes `tests/docs.test.ts` (rodam no `npm test`).
- Arquivos: Storage privado `docs`, caminho `<user_id>/<doc_id>/<arquivo>` (RLS pela primeira pasta; 25 MB). App: `src/lib/docfiles.ts`. Telas: `src/apps/docs/`.
- Claude (MCP `supabase/functions/mcp/docs.ts`): guardar_documento, buscar_documentos, ver_documento (link 1 h), atualizar_documento, apagar_documento. Sem bytes do arquivo → devolve `link_para_anexar`: página `anexar.html` + `src/anexar.ts` (envio assinado de uso único, 2 h, sem login) e função `docs-attach`, que confere o arquivo no caminho e liga ao documento.
- Link `#doc=<id>` abre o documento no app.

## Confirmação de conta (pelo Google)
- Prova que o e-mail é da pessoa: ela entra com o Google do mesmo e-mail. Função `verify`: `status`/`google_start` (com login), `reset_start` (senha de acesso), `nonce_info`/`reset_finish` (página), e POST de formulário do Google (modo redirecionar) que confere o token (jose + chaves do Google, audience = `GOOGLE_CLIENT_ID`, nonce, `email_verified`, e-mail igual ao da conta) e volta para `verificar.html`.
- Tabelas: `email_verifications` (quem confirmou) e `google_nonces` (uso único, 15 min, `return_url`, `proven_at` para troca de senha).
- Página `verificar.html` + `src/verificar.ts` (entrada extra do Vite só no site). APK abre o site no navegador (`src/lib/google.ts`).
- Google Cloud: projeto "Orbita" (conta Nebulord), cliente "Orbita Web": origens github.io e localhost:4173/4174; redirecionamento `https://nowfmmjqjgflqsjfxwtu.supabase.co/functions/v1/verify`. App publicado (produção), só escopos básicos. Política de privacidade: `public/privacidade.html`.
- Liga/desliga: `select public.set_verification_required(true|false)` (SQL, service role).
- Conta nunca confirmada pode ser retomada por quem se cadastra de novo com o mesmo e-mail (função `access`), mas só entra de fato quem confirmar pelo Google.
