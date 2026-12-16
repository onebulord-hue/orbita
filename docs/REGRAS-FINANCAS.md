# Regras de Finanças do Órbita

Estas regras valem igual no app Android, no site e no Claude (MCP). O código que as aplica fica num lugar só:
`supabase/functions/_shared/money.ts`.

## 1. Os 7 tipos de movimento

| Tipo | Saldo da conta | Fatura do cartão | "Entrou" do mês | "Saiu" do mês |
|---|---|---|---|---|
| **Gasto na conta** (Pix, débito, boleto, dinheiro) | diminui na hora | — | — | soma |
| **Gasto no cartão** | não mexe agora | entra **na hora** na fatura certa | — | soma (no mês da compra) |
| **Entrada** (salário, freela, venda, presente…) | aumenta | — | soma | — |
| **Transferência entre suas contas** (inclui saque para a Carteira e depósito) | sai de uma, entra na outra | — | **não conta** | **não conta** |
| **Pagamento de fatura** | diminui | abate a fatura | — | **não conta** (a compra já contou) |
| **Estorno / devolução** (loja devolveu, amigo pagou a parte dele) | aumenta (se voltou na conta) | abate (se voltou no cartão) | **não conta** | abate da categoria |
| **Ajuste de saldo** (corrigir diferença com o banco) | corrige | — | não conta | não conta |

Por que assim: mandar dinheiro do Nubank para o Inter não te deixou mais rico. Pagar a fatura não é um gasto
novo, os gastos foram as compras. Contar esses movimentos de novo inflaria "Entrou" e "Saiu".

## 2. Tudo é obrigatório

Para salvar um lançamento é preciso informar:

- **Gasto:** valor · o que foi · categoria · pago com (conta ou cartão) · como pagou (Pix/débito/boleto/dinheiro) ou
  parcelas (no cartão; 1 = à vista) · onde/para quem · dia · turno.
- **Entrada:** valor · o que é · categoria · conta onde entrou · como recebeu · quem mandou · dia · turno.
- **Estorno:** valor · o que foi devolvido · categoria do gasto original · conta ou cartão onde voltou · quem devolveu · dia · turno.
- **Transferência:** valor · conta de origem · conta de destino (diferente da origem) · dia · turno.

Detalhes:

- **"Não sei"** é uma resposta válida para quem/onde. O lançamento é salvo e vai para **Pendências**, que lembra de completar depois.
- Na **Carteira** a forma é sempre "Dinheiro", então o app não pergunta.
- Entrada **nunca** cai em cartão de crédito. Se o dinheiro voltou para o cartão, é **estorno**.
- O app sempre pergunta o que falta. O Claude também: se faltar algo, o servidor recusa e diz o que perguntar.

## 3. Dia, turno e lançamento atrasado

- **Agora** é o padrão: data e hora do momento.
- **Esqueceu de lançar?** Escolha o dia (Hoje, Ontem, Anteontem ou outro) e o turno:
  - Madrugada: 0h às 6h
  - Manhã: 6h às 12h
  - Tarde: 12h às 18h
  - Noite: 18h às 24h
  - Não lembro

  Se souber, informe a hora exata.
- **Só o cartão de crédito aceita data futura.** Compra ou fatura futura (data AAAA-MM-DD) cai na fatura certa pelo dia de
  fechamento do cartão e vale só para aquela fatura, com uma parcela. Também dá para escolher a fatura (AAAA-MM do vencimento)
  e lançar o valor exato dela, mês a mês, sem parcelar. Em conta (Pix, débito, dinheiro) não existe lançamento no futuro:
  o que vai acontecer fica em Gastos fixos ou Assinaturas.
- **Repetido:** mesmo valor no mesmo dia e na mesma conta/cartão, ou (lançamento futuro) mesmo valor na mesma fatura,
  gera um aviso; você confirma se é outro lançamento.
- **Compra antiga no cartão** cai na fatura da data da compra, não da data em que você lançou.
  Se essa fatura já fechou ou foi paga, o app avisa para conferir com o banco.

## 4. Faturas

- Cada cartão tem **dia de fechamento** e **dia de vencimento**. A fatura leva o nome do mês em que **vence**.
- **A compra entra na fatura no momento em que é registrada** e a fatura fica gravada na compra.
  Comprou no dia do fechamento ou depois, ela vai para a próxima fatura.
- Se o banco colocou a compra em outra fatura, você pode mover a compra para a fatura anterior ou para a próxima.
- **Mudou o dia de fechamento do cartão?** As compras já lançadas continuam onde estavam. Só as novas usam o dia novo.
- **Parcelado:** o total é dividido em parcelas, e os centavos que sobram vão na 1ª. A 1ª parcela fica na fatura da compra
  e as outras nas faturas seguintes. O limite fica ocupado pelo total e vai liberando conforme você paga.
- **Situação da fatura:**
  - Aberta: recebendo compras.
  - Fechada: esperando pagamento.
  - Paga.
  - Vencida: passou do vencimento sem pagar tudo.
  - Futura: só tem parcelas.
- **Pagamento:**
  - Sai sempre de uma conta, que é obrigatória.
  - Pode ser total, parcial ou a mais.
  - Parcial: o resto continua devendo e aparece em Pendências.
  - A mais: a sobra vira crédito na próxima fatura.
- **Juros ou tarifa do cartão:** lance como gasto no próprio cartão, na categoria "Juros e tarifas".
- **Limite livre** = limite − (compras, inclusive parcelas futuras − estornos − pagamentos).
  Passar do limite gera aviso, mas não bloqueia, porque o banco pode ter aprovado.

## 5. Saldos

- **Saldo da conta** = saldo inicial + entradas + transferências recebidas + estornos − gastos na conta
  − transferências enviadas − faturas pagas ± ajustes.
- O saldo pode ficar **negativo** (cheque especial). Ele aparece em vermelho e entra em Pendências.
  Antes de salvar, o app avisa se o gasto vai deixar a conta negativa.
- **Livre de verdade** = dinheiro nas contas − o que você já deve nos cartões (fatura aberta + fechadas e vencidas).
- **Previsão do fim do mês** = dinheiro nas contas − faturas que vencem até o fim do mês − gastos fixos e
  assinaturas pagos por conta que ainda faltam no mês.

## 6. O mês

- **Entrou:** só dinheiro novo vindo de outras pessoas ou empresas.
- **Saiu:** compras à vista do mês + a parcela do mês das compras parceladas − estornos do mês.
- **Sobrou** = Entrou − Saiu.
- Uma compra conta no mês em que você **comprou**, mesmo no cartão. Assim você sabe quanto gastou de verdade no mês.

## 7. Limites por categoria (orçamento)

- Você define quanto quer gastar por mês em cada categoria.
- Com **80%** usado, aparece um alerta amarelo.
- Passou de **100%**, fica vermelho, entra em Pendências e o Claude avisa logo depois de registrar.

## 8. Pendências

O app junta tudo o que precisa da sua atenção. Cada pendência leva direto para a ação.

- Faturas fechadas ou vencidas a pagar.
- Assinaturas e gastos fixos que venceram: "a cobrança já saiu?". Responda "Sim, foi pago" ou "Não foi cobrado este mês".
- Contas no negativo.
- Lançamentos com "Não sei" ou sem conta ou cartão.
- Limites estourados.

## 9. Repetidos

Se já existe um lançamento do mesmo tipo, mesmo valor, mesma conta ou cartão e no mesmo dia, o app pede confirmação.
O Claude também precisa confirmar com você antes de salvar.

## 10. Contas e cartões: nunca se perde histórico

- Conta ou cartão **com movimentações não é apagado, é arquivado**. Some das escolhas, mas o histórico continua.
- Para arquivar uma **conta**, o saldo precisa estar zerado. Transfira o dinheiro ou ajuste o saldo antes.
- Para arquivar um **cartão**, não pode haver nada a pagar.
- Conta ou cartão sem nenhum movimento pode ser apagado de vez.

## 11. Gastos fixos e assinaturas

- Cada um tem nome, valor, categoria, dia de cobrança, ciclo (mensal ou anual) e onde é cobrado (conta ou cartão). Todos são obrigatórios.
- No dia da cobrança, ele aparece em Pendências.
- Ao confirmar, vira um gasto real em Finanças: no cartão entra na fatura, na conta sai do saldo.
- Valor variável (luz, água): o app pergunta o valor real na hora de confirmar.
- **No máximo um pagamento por mês** para cada item. Se não foi cobrado, marque "Não foi cobrado este mês".
- Cancelados ou pausados param de cobrar e mostram quanto você economiza.

## 12. Claude (MCP)

- O Claude segue exatamente as mesmas regras. Se faltar informação, o servidor recusa e diz o que perguntar.
- Se o nome for ambíguo, como "Nubank", que pode ser a conta ou o cartão, o Claude pergunta qual dos dois.
- Depois de salvar, o Claude conta o efeito: em qual fatura entrou, como ficou o saldo, se passou do limite
  ou do orçamento, e se ficou pendência.

## 13. Conta de usuário

- Toda conta precisa ser **confirmada pelo e-mail**, com um código de 6 dígitos. Contas antigas também.
- Enquanto não confirma, nada é mostrado nem salvo, e o conector do Claude não funciona.
- Se alguém criou uma conta com o seu e-mail e não confirmou, você pode criar a sua por cima. Quem prova que é dono do e-mail fica com a conta.
- "Esqueci minha senha" também funciona por código no e-mail.
