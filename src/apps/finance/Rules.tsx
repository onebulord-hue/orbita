import { Ico } from '../../shell/icons'
// Versão curta, dentro do app, de docs/REGRAS-FINANCAS.md
const MOVES: [string, string, string, string][] = [
  ['Gasto na conta', 'Saldo diminui na hora', 'Conta em “Saiu”', 'neg'],
  ['Gasto no cartão', 'Entra na hora na fatura certa; saldo só muda quando pagar a fatura', 'Conta em “Saiu” no mês da compra', 'neg'],
  ['Entrada', 'Saldo aumenta', 'Conta em “Entrou”', 'pos'],
  ['Transferência entre suas contas', 'Sai de uma e entra na outra (inclui saque e depósito na Carteira)', 'Não conta nem como entrada nem como gasto', ''],
  ['Pagamento de fatura', 'Sai da conta e abate a fatura', 'Não é gasto: o gasto foi a compra', ''],
  ['Estorno / devolução', 'Volta para a conta ou abate a fatura', 'Abate do “Saiu” da categoria (não é entrada)', 'pos'],
  ['Ajuste de saldo', 'Corrige a diferença com o app do banco', 'Não conta', ''],
]

const SECTIONS: [string, string[]][] = [
  ['Tudo é obrigatório', [
    'Gasto: valor, o que foi, categoria, conta ou cartão, como pagou (ou parcelas, no cartão), onde/para quem, dia e turno.',
    'Entrada: valor, o que é, categoria, conta, como recebeu, quem mandou, dia e turno. Entrada nunca cai no cartão.',
    '“Não sei” vale para quem/onde: o lançamento é salvo e fica em Pendências para você completar.',
    'Na Carteira a forma é sempre dinheiro, então o app não pergunta.',
  ]],
  ['Dia e turno', [
    'Padrão é “Agora”. Esqueceu de lançar? Escolha Ontem, Anteontem ou outro dia e o turno: madrugada (0h às 6h), manhã (6h às 12h), tarde (12h às 18h) ou noite (18h às 24h). Se souber a hora, coloque a hora exata.',
    'Só o cartão de crédito aceita data futura: a compra cai na fatura certa pelo dia de fechamento e vale só para aquela fatura, com uma parcela. Em conta não existe lançamento no futuro; o que ainda vai vencer fica em Gastos fixos e Assinaturas.',
  ]],
  ['Faturas', [
    'A fatura tem o nome do mês em que vence. Comprou no dia do fechamento ou depois? Vai para a próxima.',
    'A compra entra na fatura no momento em que é registrada e fica presa a ela. Se o banco colocou em outra, use “Mover para fatura anterior/próxima”.',
    'Compra antiga cai na fatura da data da compra. Se ela já fechou, o app avisa.',
    'Parcelado: 1ª parcela na fatura da compra e as outras nas seguintes. O limite fica ocupado pelo total e vai liberando conforme você paga.',
    'Pagamento sai de uma conta. Pagou parcial? O resto continua devendo. Pagou a mais? A sobra vira crédito na próxima fatura.',
    'Juros ou tarifa: lance como gasto no cartão, categoria “Juros e tarifas”.',
  ]],
  ['Saldos', [
    'Saldo = inicial + entradas + transferências recebidas + estornos − gastos na conta − transferências enviadas − faturas pagas ± ajustes.',
    'Livre de verdade = dinheiro nas contas − o que você já deve nos cartões.',
    'Previsão do fim do mês = contas − faturas que vencem no mês − fixos e assinaturas pagos por conta que ainda faltam.',
    'Conta pode ficar negativa (cheque especial). Ela aparece em vermelho e entra em Pendências.',
  ]],
  ['O mês', [
    'Entrou = só dinheiro novo de outras pessoas ou empresas.',
    'Saiu = compras do mês + parcela do mês das compras parceladas − estornos.',
    'A compra conta no mês em que você comprou, mesmo no cartão.',
  ]],
  ['Limites por categoria', ['80% usado = alerta amarelo. Passou de 100% = vermelho e entra em Pendências. O Claude também avisa.']],
  ['Pendências', ['Faturas a pagar, cobranças do dia (“a cobrança já saiu?”), contas negativas, lançamentos com “Não sei” e limites estourados. Tudo num lugar só, com o botão para resolver.']],
  ['Repetidos', ['Mesmo tipo, valor, conta ou cartão e dia? O app pergunta se não é repetido antes de salvar.']],
  ['Histórico nunca se perde', [
    'Conta ou cartão com movimentações não é apagado, é arquivado.',
    'Para arquivar uma conta, o saldo precisa estar zerado. Para arquivar um cartão, não pode haver nada a pagar.',
  ]],
  ['Fixos e assinaturas', ['No dia da cobrança aparece em Pendências. Ao confirmar, vira um gasto de verdade (no cartão, entra na fatura). No máximo um pagamento por mês para cada item. Se não foi cobrado, marque “Não foi cobrado este mês”.']],
  ['Claude', ['O Claude segue as mesmas regras. Se faltar algo, ele pergunta. Depois de salvar, conta o efeito: em qual fatura entrou, como ficou o saldo e se gerou algum alerta.']],
]

const ICON: Record<string, string> = {"Gasto na conta": "minus", "Gasto no cartão": "card", "Entrada": "plus", "Transferência entre suas contas": "transfer", "Pagamento de fatura": "bill", "Estorno / devolução": "undo", "Ajuste de saldo": "scale", "Tudo é obrigatório": "pencil", "Dia e turno": "clock", "Faturas": "card", "Saldos": "wallet", "O mês": "pie", "Limites por categoria": "target", "Pendências": "bell", "Repetidos": "layers", "Histórico nunca se perde": "book", "Fixos e assinaturas": "repeat", "Claude": "claude"}

export function Rules() {
  return (
    <div className="rules">
      <section className="card">
        <h4>Os 7 tipos de movimento</h4>
        <div className="move-list">
          {MOVES.map(([t, a, b, tone]) => (
            <div className="move" key={t}>
              <b className={`move-t ${tone}`}><Ico name={ICON[t] || 'info'} size={17} /> {t}</b>
              <span>{a}</span>
              <span className="muted">{b}</span>
            </div>
          ))}
        </div>
      </section>
      {SECTIONS.map(([t, items]) => (
        <section className="card" key={t}>
          <h4 className="rule-h"><Ico name={ICON[t] || 'info'} size={17} /> {t}</h4>
          <ul className="rule-list">{items.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}
