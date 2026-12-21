import assert from 'node:assert/strict'
import test from 'node:test'
import { ADMIN_ONLY_PERMISSIONS, ALL_PERMISSIONS, STAFF_PERMISSIONS, grantableFor } from '../models/StaffAccount.js'
import { yearsOfEngagement } from '../services/sponsorshipImpact.js'
import { pdfSignatureOk, sanitizeFileName } from '../services/sponsorshipFiles.js'
import { SPONSORSHIP_PDF_LIMIT } from '../models/SponsorshipFile.js'
import { REQUEST_STATUSES } from '../models/PartnershipRequest.js'

test('sponsorship permissions are catalogued correctly', () => {
  assert.ok(ALL_PERMISSIONS.includes('sponsorship.manage'))
  assert.ok(ALL_PERMISSIONS.includes('sponsorship.requests'))
  assert.ok(ADMIN_ONLY_PERMISSIONS.includes('sponsorship.manage'))
  assert.ok(STAFF_PERMISSIONS.includes('sponsorship.requests'))
  assert.equal(grantableFor('staff').includes('sponsorship.manage'), false)
  assert.equal(grantableFor('admin').includes('sponsorship.manage'), true)
})

test('PDF signature validation accepts real PDF headers and rejects others', () => {
  const pdf = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF')
  assert.equal(pdfSignatureOk(pdf), true)
  assert.equal(pdfSignatureOk(Buffer.from('not a pdf')), false)
  assert.equal(pdfSignatureOk(Buffer.alloc(0)), false)
  const huge = Buffer.alloc(SPONSORSHIP_PDF_LIMIT + 1)
  huge.write('%PDF-', 0)
  assert.equal(pdfSignatureOk(huge), false)
})

test('sanitizeFileName keeps a safe download name', () => {
  assert.equal(sanitizeFileName('Dossier Sponsoring.pdf'), 'Dossier Sponsoring.pdf')
  assert.match(sanitizeFileName('../../evil.pdf'), /evil\.pdf$/)
  assert.equal(sanitizeFileName(''), 'dossier.pdf')
})

test('years of engagement is at least one since founding', () => {
  assert.ok(yearsOfEngagement(new Date('2020-09-01')) >= 1)
  assert.ok(yearsOfEngagement(new Date('2026-12-21')) >= 7)
})

test('partnership request statuses cover the CRM pipeline', () => {
  assert.deepEqual(REQUEST_STATUSES, ['new', 'contacted', 'in_discussion', 'proposal_sent', 'confirmed', 'declined'])
})
