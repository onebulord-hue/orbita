export const EXPENSE_CATS = ['Alimentação', 'Mercado', 'Transporte', 'Moradia', 'Contas', 'Saúde', 'Lazer', 'Compras', 'Educação', 'Assinaturas', 'Juros e tarifas', 'Outros']
export const INCOME_CATS = ['Salário', 'Freela', 'Vendas', 'Investimentos', 'Presente', 'Outros']
export const CAT_ICON: Record<string, string> = {
  Alimentação: '🍔', Mercado: '🛒', Transporte: '🚗', Moradia: '🏠', Contas: '💡', Saúde: '💊', Lazer: '🎮', Compras: '🛍️',
  Educação: '📚', Assinaturas: '📺', 'Juros e tarifas': '🧾', Outros: '📦', Salário: '💼', Freela: '💻', Vendas: '🏷️',
  Investimentos: '📈', Presente: '🎁', Reembolso: '↩️',
}

/** "1.234,56" / "R$ 45,9" / "45.90" → número */
export const parseMoney = (s: string) => {
  const t = String(s ?? '').replace(/\s|R\$/g, '')
  if (/^\d+(\.\d{1,2})$/.test(t)) return parseFloat(t)
  return parseFloat(t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
}
export const moneyInput = (v?: number | null) => (v == null ? '' : String(v).replace('.', ','))
