import assert from 'node:assert/strict'
import test from 'node:test'
import { isStaticMediaFile, isVariantFormat, isVariantWidth } from '../services/imageOptimize.js'

test('only known responsive widths and modern formats are accepted', () => {
  assert.equal(isVariantWidth(800), true)
  assert.equal(isVariantWidth(801), false)
  assert.equal(isVariantFormat('avif'), true)
  assert.equal(isVariantFormat('jpeg'), false)
})

test('static media variants stay inside the public media folder', () => {
  assert.equal(isStaticMediaFile('polo.jpg'), true)
  assert.equal(isStaticMediaFile('../secret.jpg'), false)
  assert.equal(isStaticMediaFile('polo.jpg/../../etc/passwd'), false)
})
