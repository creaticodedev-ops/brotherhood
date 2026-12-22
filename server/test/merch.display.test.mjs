import assert from 'node:assert/strict'
import test from 'node:test'
import { inferAttributeKind, isPlannedPaymentDate, presentAttribute, sanitizePublicCopy, shopTodayYmd, addDaysYmd } from '../services/merchDisplay.js'
import { toProduct } from '../models/MerchProduct.js'

test('public copy strips accidental clipboard labels', () => {
  assert.equal(sanitizePublicCopy('Hoodie premium. Copier le résumé'), 'Hoodie premium.')
  assert.equal(sanitizePublicCopy('Soft cotton Copy summary'), 'Soft cotton')
})

test('size options named Couleur are presented as Taille without changing ids', () => {
  const attr = presentAttribute({
    id: 'u6jdk8am',
    name: 'Couleur',
    kind: 'size',
    options: [
      { id: 's', label: 'S', value: 's' },
      { id: 'm', label: 'M', value: 'm' },
      { id: 'l', label: 'L', value: 'l' },
    ],
  })
  assert.equal(inferAttributeKind(attr), 'size')
  assert.equal(attr.kind, 'size')
  assert.equal(attr.name, 'Taille')
  assert.equal(attr.id, 'u6jdk8am')
})

test('public product view sanitizes copy and attributes; admin view keeps stored values', () => {
  const doc = {
    _id: 'a'.repeat(24),
    slug: 'hoodie',
    title: 'BROTHERHOOD — Signature Hoodie',
    summary: 'Pièce signature. Copier le résumé',
    description: 'Desc',
    attributes: [
      {
        id: 'u6jdk8am',
        name: 'Couleur',
        kind: 'size',
        options: [{ id: 's', label: 'S', value: 's', hex: '' }],
      },
    ],
    variants: [],
    images: [],
    sections: {},
  }
  const publicView = toProduct(doc, { publicView: true })
  const adminView = toProduct(doc)
  assert.equal(publicView.summary, 'Pièce signature.')
  assert.equal(publicView.attributes[0].name, 'Taille')
  assert.equal(publicView.attributes[0].id, 'u6jdk8am')
  assert.equal(adminView.summary, 'Pièce signature. Copier le résumé')
  assert.equal(adminView.attributes[0].name, 'Couleur')
})

test('planned payment dates stay within today and 180 days', () => {
  const today = shopTodayYmd()
  assert.equal(isPlannedPaymentDate(today), true)
  assert.equal(isPlannedPaymentDate(addDaysYmd(today, 30)), true)
  assert.equal(isPlannedPaymentDate(addDaysYmd(today, -1)), false)
  assert.equal(isPlannedPaymentDate(addDaysYmd(today, 181)), false)
  assert.equal(isPlannedPaymentDate('24/12/2026'), false)
})
