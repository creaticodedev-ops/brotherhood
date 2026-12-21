import mongoose from 'mongoose'

export const REQUEST_STATUSES = ['new', 'contacted', 'in_discussion', 'proposal_sent', 'confirmed', 'declined']
export const COLLABORATION_TYPES = ['sponsorship', 'in_kind', 'media', 'institutional', 'other']

const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 2000 },
    author: { type: String, default: '', maxlength: 80 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
)

const historySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, maxlength: 80 },
    detail: { type: String, default: '', maxlength: 300 },
    author: { type: String, default: '', maxlength: 80 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

const partnershipRequestSchema = new mongoose.Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 160 },
    contactName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    collaborationType: { type: String, enum: COLLABORATION_TYPES, default: 'sponsorship' },
    projectInterest: { type: String, default: '', maxlength: 160 },
    message: { type: String, default: '', maxlength: 4000 },
    status: { type: String, enum: REQUEST_STATUSES, default: 'new', index: true },
    notes: { type: [noteSchema], default: [] },
    assignee: { type: String, default: '', maxlength: 80 },
    assigneeId: { type: String, default: '', maxlength: 40 },
    followUpAt: { type: Date, default: null },
    contactHistory: { type: [historySchema], default: [] },
  },
  { timestamps: true },
)

partnershipRequestSchema.index({ createdAt: -1 })
partnershipRequestSchema.index({ status: 1, createdAt: -1 })

export const PartnershipRequest =
  mongoose.models.PartnershipRequest || mongoose.model('PartnershipRequest', partnershipRequestSchema)

export const toRequest = (doc) => ({
  id: String(doc._id),
  company: doc.company,
  contactName: doc.contactName,
  email: doc.email,
  phone: doc.phone || '',
  collaborationType: doc.collaborationType || 'sponsorship',
  projectInterest: doc.projectInterest || '',
  message: doc.message || '',
  status: doc.status || 'new',
  notes: (doc.notes || []).map((note) => ({
    id: String(note._id),
    text: note.text,
    author: note.author || '',
    createdAt: note.createdAt,
  })),
  assignee: doc.assignee || '',
  assigneeId: doc.assigneeId || '',
  followUpAt: doc.followUpAt,
  contactHistory: (doc.contactHistory || []).map((entry) => ({
    action: entry.action,
    detail: entry.detail || '',
    author: entry.author || '',
    createdAt: entry.createdAt,
  })),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
})
