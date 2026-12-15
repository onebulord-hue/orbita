import Recurring, { type RecurringConfig } from './finance/Recurring'

export const FIXED_CFG: RecurringConfig = {
  app: 'fixed', noun: 'gasto fixo', icon: '📌', allowAnnual: true, variableHint: true,
  emptyText: 'Cadastre aluguel, luz, água, internet, faculdade, financiamentos… e acompanhe o que já foi pago no mês.',
  cats: [
    { name: 'Moradia', icon: '🏠', finance: 'Moradia' },
    { name: 'Energia', icon: '💡', finance: 'Contas' },
    { name: 'Água', icon: '🚿', finance: 'Contas' },
    { name: 'Gás', icon: '🔥', finance: 'Contas' },
    { name: 'Internet / TV', icon: '🌐', finance: 'Contas' },
    { name: 'Transporte', icon: '🚗', finance: 'Transporte' },
    { name: 'Educação', icon: '📚', finance: 'Educação' },
    { name: 'Saúde', icon: '💊', finance: 'Saúde' },
    { name: 'Seguros', icon: '🛡️', finance: 'Contas' },
    { name: 'Empréstimo / Financiamento', icon: '🏦', finance: 'Contas' },
    { name: 'Impostos', icon: '🧾', finance: 'Contas' },
    { name: 'Outros', icon: '📦', finance: 'Outros' },
  ],
}
export default function Fixed() { return <Recurring cfg={FIXED_CFG} /> }
