import assert from 'node:assert/strict'
import test from 'node:test'

const buildCombinations = (attributes = []) => {
  const usable = attributes.filter((attr) => attr?.id && (attr.options || []).length)
  if (!usable.length) return [{}]
  return usable.reduce(
    (rows, attr) =>
      rows.flatMap((row) =>
        attr.options.map((opt) => ({
          ...row,
          [attr.id]: opt.value || opt.id,
        })),
      ),
    [{}],
  )
}

test('variant matrix is the cartesian product of attribute options', () => {
  const combinations = buildCombinations([
    {
      id: 'color',
      options: [
        { id: 'noir', value: 'noir' },
        { id: 'rouge', value: 'rouge' },
      ],
    },
    {
      id: 'size',
      options: [
        { id: 's', value: 's' },
        { id: 'm', value: 'm' },
        { id: 'l', value: 'l' },
      ],
    },
  ])
  assert.equal(combinations.length, 6)
  assert.deepEqual(combinations[0], { color: 'noir', size: 's' })
  assert.deepEqual(combinations.at(-1), { color: 'rouge', size: 'l' })
})

test('products without attributes keep a single empty combination', () => {
  assert.deepEqual(buildCombinations([]), [{}])
  assert.deepEqual(buildCombinations([{ id: 'x', options: [] }]), [{}])
})
