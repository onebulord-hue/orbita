import * as D from '../supabase/functions/_shared/docs.ts'
import assert from 'node:assert/strict'
let ok = 0
const t = (name: string, fn: () => void) => { try { fn(); ok++ } catch (e) { console.log('FALHOU:', name, '\n ', (e as Error).message); process.exitCode = 1 } }
const iso = (d: string) => new Date(`${d}T12:00:00-03:00`).toISOString()
const doc = (id: string, data: any, day = '2026-01-10', title = id): D.Doc => ({ id, title, amount: null, occurred_at: iso(day), data })

t('garantia: começa na compra, estendida soma depois', () => {
  const tv = doc('tv', { category: 'notas', warranty: { product: 'TV', months: 12, ext_months: 12, ext_value: 300 } }, '2026-01-31')
  assert.deepEqual(D.warrantyEnds(tv), { start: '2026-01-31', normal: '2027-01-31', end: '2028-01-31', extended: true })
  assert.equal(D.warrantyStatus(tv, '2026-12-16').status, 'ativa')
  assert.equal(D.warrantyStatus(tv, '2027-06-01').inExtended, true)
  assert.equal(D.warrantyStatus(tv, '2028-01-10').status, 'acabando')
  assert.equal(D.warrantyStatus(tv, '2028-02-01').status, 'vencida')
  assert.equal(D.addMonthsDay('2026-01-31', 1), '2026-02-28')
})
t('validade: vencendo em até 60 dias', () => {
  const cnh = doc('cnh', { category: 'pessoais', type: 'CNH', expires: '2027-01-20' })
  assert.equal(D.expiryStatus(cnh, '2026-12-16').status, 'vencendo')
  assert.equal(D.expiryStatus(cnh, '2027-01-21').status, 'vencido')
  assert.equal(D.expiryStatus(cnh, '2026-10-01').status, 'ok')
})
t('busca sem acento, filtros e alertas', () => {
  const a = doc('a', { category: 'notas', type: 'Nota fiscal', issuer: 'Magazine Luiza', warranty: { product: 'Geladeira Brastemp', months: 12 }, file: { path: 'x', name: 'nf.pdf' } }, '2026-01-01', 'NF geladeira')
  const b = doc('b', { category: 'pessoais', type: 'CNH', holder: 'Luiz', expires: '2027-01-01' }, '2020-01-01', 'Carteira de motorista')
  const c = doc('c', { category: 'saude', type: 'Exame', text: 'hemograma completo' }, '2026-11-01', 'Exame de sangue')
  assert.deepEqual(D.filterDocs([a, b, c], { q: 'GELADEIRA magazine' }).map((d) => d.id), ['a'])
  assert.deepEqual(D.filterDocs([a, b, c], { q: 'hemograma' }).map((d) => d.id), ['c'])
  assert.deepEqual(D.filterDocs([a, b, c], { onlyWarranty: true }).map((d) => d.id), ['a'])
  assert.deepEqual(D.filterDocs([a, b, c], { category: 'pessoais', holder: 'luiz' }).map((d) => d.id), ['b'])
  assert.deepEqual(D.filterDocs([a, b, c], { attention: true }, '2026-12-16').map((d) => d.id), ['a', 'b'])
  const al = D.docAlerts([a, b, c], '2026-12-16')
  assert.deepEqual(al.map((x) => x.kind), ['garantia', 'vencendo', 'sem_arquivo', 'sem_arquivo'])
})
t('categoria por nome e nome de arquivo seguro', () => {
  assert.equal(D.parseCat('Nota fiscal'), 'notas'); assert.equal(D.parseCat('saúde'), 'saude'); assert.equal(D.parseCat('xyz'), null)
  assert.equal(D.safeName('Nota Fiscal Geladeira (1).PDF'), 'nota-fiscal-geladeira-1.pdf')
  assert.equal(D.parseDate('05/03/2026'), '2026-03-05')
})
console.log(`${ok} testes de documentos passaram`)
