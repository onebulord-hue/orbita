import Recurring, { type RecurringConfig } from './finance/Recurring'

export const FIXED_CFG: RecurringConfig = {
  app: 'fixed', noun: 'gasto fixo', icon: 'bill', allowAnnual: true, variableHint: true,
  emptyText: 'Cadastre aluguel, luz, água, internet, faculdade, financiamentos… e acompanhe o que já foi pago no mês.',
  cats: [
    { name: 'Moradia', icon: 'house', finance: 'Moradia' },
    { name: 'Energia', icon: 'zap', finance: 'Contas' },
    { name: 'Água', icon: 'droplet', finance: 'Contas' },
    { name: 'Gás', icon: 'flame', finance: 'Contas' },
    { name: 'Internet / TV', icon: 'wifi', finance: 'Contas' },
    { name: 'Transporte', icon: 'car', finance: 'Transporte' },
    { name: 'Educação', icon: 'education', finance: 'Educação' },
    { name: 'Saúde', icon: 'pill', finance: 'Saúde' },
    { name: 'Seguros', icon: 'shield', finance: 'Contas' },
    { name: 'Empréstimo / Financiamento', icon: 'bank', finance: 'Contas' },
    { name: 'Impostos', icon: 'file', finance: 'Contas' },
    { name: 'Outros', icon: 'package', finance: 'Outros' },
  ],
}
export default function Fixed() { return <Recurring cfg={FIXED_CFG} /> }
