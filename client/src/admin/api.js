export const UNAUTHORIZED_EVENT = 'usbonds:admin-unauthorized'

const request = async (path, { method = 'GET', body, signal } = {}) => {
  const response = await fetch(`/api/admin${path}`, {
    method,
    signal,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data =
    response.status === 204
      ? {}
      : await response.json().catch((error) => {
          if (error.name === 'AbortError') throw error
          return {}
        })
  if (response.status === 401 && path !== '/session') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  if (!response.ok) throw Object.assign(new Error(data.error || `HTTP ${response.status}`), { status: response.status, body: data })
  return data
}

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export const STREAM_URL = '/api/admin/stream'

export const adminApi = {
  session: () => request('/session'),
  login: (password, email) => request('/session', { method: 'POST', body: email ? { password, email } : { password } }),
  logout: () => request('/session', { method: 'DELETE' }),
  forgotPassword: (locale) => request('/password/forgot', { method: 'POST', body: { locale } }),
  verifyReset: (token) => request('/password/verify', { method: 'POST', body: { token } }),
  resetPassword: (token, password, confirm) => request('/password/reset', { method: 'POST', body: { token, password, confirm } }),
  changePassword: (current, password, confirm) => request('/password/change', { method: 'POST', body: { current, password, confirm } }),
  stats: (signal, days = 30) => request(`/stats?tz=${encodeURIComponent(timeZone())}&days=${days}`, { signal }),
  applications: (params, signal) => request(`/registrations?${new URLSearchParams(params)}`, { signal }),
  application: (id, signal) => request(`/registrations/${encodeURIComponent(id)}`, { signal }),
  setStatus: (id, status) => request(`/registrations/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
  setNotes: (id, notes) => request(`/registrations/${encodeURIComponent(id)}`, { method: 'PATCH', body: { notes } }),
  deleteApplication: (id) => request(`/registrations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  stories: (signal) => request('/stories', { signal }),
  saveStory: (story) => request(story.id ? `/stories/${encodeURIComponent(story.id)}` : '/stories', { method: story.id ? 'PATCH' : 'POST', body: story }),
  deleteStory: (id) => request(`/stories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  orderStories: (kind, ids) => request('/stories/order', { method: 'PUT', body: { kind, ids } }),
  uploadStoryImage: (blob, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', '/api/admin/stories/media')
      xhr.withCredentials = true
      xhr.setRequestHeader('content-type', blob.type)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        let data = {}
        try {
          data = JSON.parse(xhr.responseText || '{}')
        } catch {
          data = {}
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else reject(Object.assign(new Error(data.error || `HTTP ${xhr.status}`), { status: xhr.status, body: data }))
      }
      xhr.onerror = () => reject(Object.assign(new Error('network'), { status: 0, body: {} }))
      xhr.send(blob)
    }),
  notifications: (filter, signal) => request(`/notifications?filter=${filter}&limit=60`, { signal }),
  readAll: () => request('/notifications/read', { method: 'POST', body: { all: true } }),
  setRead: (id, read) => request(`/notifications/${encodeURIComponent(id)}`, { method: 'PATCH', body: { read } }),
  summary: (signal) => request('/ops/summary', { signal }),
  search: (q, signal) => request(`/ops/search?q=${encodeURIComponent(q)}`, { signal }),
  missions: (status, signal) => request(`/ops/missions${status ? `?status=${encodeURIComponent(status)}` : ''}`, { signal }),
  saveMission: (mission) => request(mission.id ? `/ops/missions/${encodeURIComponent(mission.id)}` : '/ops/missions', { method: mission.id ? 'PATCH' : 'POST', body: mission }),
  ledger: (params, signal) => request(`/ops/ledger?${new URLSearchParams(params)}`, { signal }),
  setOpening: (opening) => request('/ops/book', { method: 'POST', body: { opening } }),
  addEntry: (entry) => request('/ops/ledger', { method: 'POST', body: entry }),
  approveEntry: (id) => request(`/ops/ledger/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} }),
  reverseEntry: (id, reason) => request(`/ops/ledger/${encodeURIComponent(id)}/reverse`, { method: 'POST', body: { reason } }),
  audit: (params, signal) => request(`/ops/audit?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`, { signal }),
  staff: (signal) => request('/ops/staff', { signal }),
  saveStaff: (account) => request(account.id ? `/ops/staff/${encodeURIComponent(account.id)}` : '/ops/staff', { method: account.id ? 'PATCH' : 'POST', body: account }),
  openWhatsApp: (id, message, force = false) => request(`/registrations/${encodeURIComponent(id)}/whatsapp`, { method: 'POST', body: { message, force } }),
  generateFinalizeLink: (id) => request(`/registrations/${encodeURIComponent(id)}/finalize-link`, { method: 'POST', body: {} }),
  revokeFinalizeLink: (id) => request(`/registrations/${encodeURIComponent(id)}/finalize-link/revoke`, { method: 'POST', body: {} }),
  confirmPayment: (id) => request(`/registrations/${encodeURIComponent(id)}/payment/confirm`, { method: 'POST', body: {} }),
  rejectPayment: (id, reason) => request(`/registrations/${encodeURIComponent(id)}/payment/reject`, { method: 'POST', body: { reason } }),
  membershipSettings: (signal) => request('/membership-settings', { signal }),
  saveMembershipSettings: (body) => request('/membership-settings', { method: 'PUT', body }),
  whatsappDefaults: (signal) => request('/whatsapp-defaults', { signal }),
  saveWhatsAppDefaults: (body) => request('/whatsapp-defaults', { method: 'PUT', body }),
  registrationWindow: (signal) => request('/registration-window', { signal }),
  saveRegistrationWindow: (body) => request('/registration-window', { method: 'PUT', body }),
  events: (signal) => request('/events', { signal }),
  event: (id, signal) => request(`/events/${encodeURIComponent(id)}`, { signal }),
  saveEvent: (id, body) => request(id ? `/events/${encodeURIComponent(id)}` : '/events', { method: id ? 'PATCH' : 'POST', body }),
  eventAction: (id, action) => request(`/events/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: {} }),
  saveTask: (eventId, task) => request(task.id ? `/events/${encodeURIComponent(eventId)}/tasks/${encodeURIComponent(task.id)}` : `/events/${encodeURIComponent(eventId)}/tasks`, { method: task.id ? 'PATCH' : 'POST', body: task }),
  deleteTask: (eventId, taskId) => request(`/events/${encodeURIComponent(eventId)}/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' }),
  saveNotice: (eventId, body) => request(`/events/${encodeURIComponent(eventId)}/notices`, { method: 'POST', body }),
  ackNotice: (eventId, id) => request(`/events/${encodeURIComponent(eventId)}/notices/${encodeURIComponent(id)}/ack`, { method: 'POST', body: {} }),
  eventRoster: (signal) => request('/events/roster', { signal }),
  uploadEventBanner: (id, blob, confirmPublic, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `/api/admin/events/${encodeURIComponent(id)}/banner`)
      xhr.withCredentials = true
      xhr.setRequestHeader('content-type', blob.type)
      if (confirmPublic) xhr.setRequestHeader('x-confirm-public', 'yes')
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        let data = {}
        try {
          data = JSON.parse(xhr.responseText || '{}')
        } catch {
          data = {}
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else reject(Object.assign(new Error(data.error || `HTTP ${xhr.status}`), { status: xhr.status, body: data }))
      }
      xhr.onerror = () => reject(Object.assign(new Error('network'), { status: 0, body: {} }))
      xhr.send(blob)
    }),
  removeEventBanner: async (id, confirmPublic) => {
    const response = await fetch(`/api/admin/events/${encodeURIComponent(id)}/banner`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: confirmPublic ? { 'x-confirm-public': 'yes' } : undefined,
    })
    const data = await response.json().catch(() => ({}))
    if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    if (!response.ok) throw Object.assign(new Error(data.error || `HTTP ${response.status}`), { status: response.status, body: data })
    return data
  },
  sponsorshipSummary: (signal) => request('/sponsorship/summary', { signal }),
  sponsorshipAnalytics: (signal) => request('/sponsorship/analytics', { signal }),
  sponsorshipSettings: (signal) => request('/sponsorship/settings', { signal }),
  saveSponsorshipSettings: (body) => request('/sponsorship/settings', { method: 'PUT', body }),
  sponsorshipDossiers: (signal) => request('/sponsorship/dossiers', { signal }),
  saveSponsorshipDossier: (dossier) =>
    request(dossier.id ? `/sponsorship/dossiers/${encodeURIComponent(dossier.id)}` : '/sponsorship/dossiers', {
      method: dossier.id ? 'PATCH' : 'POST',
      body: dossier,
    }),
  deleteSponsorshipDossier: (id) => request(`/sponsorship/dossiers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  orderSponsorshipDossiers: (ids) => request('/sponsorship/dossiers/order', { method: 'PUT', body: { ids } }),
  sponsorshipDossierShare: (id, signal) => request(`/sponsorship/dossiers/${encodeURIComponent(id)}/share`, { signal }),
  uploadSponsorshipPdf: (id, blob, fileName, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `/api/admin/sponsorship/dossiers/${encodeURIComponent(id)}/pdf`)
      xhr.withCredentials = true
      xhr.setRequestHeader('content-type', 'application/pdf')
      if (fileName) xhr.setRequestHeader('x-file-name', fileName)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        let data = {}
        try {
          data = JSON.parse(xhr.responseText || '{}')
        } catch {
          data = {}
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else reject(Object.assign(new Error(data.error || `HTTP ${xhr.status}`), { status: xhr.status, body: data }))
      }
      xhr.onerror = () => reject(Object.assign(new Error('network'), { status: 0, body: {} }))
      xhr.send(blob)
    }),
  uploadSponsorshipMedia: (blob, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', '/api/admin/sponsorship/media')
      xhr.withCredentials = true
      xhr.setRequestHeader('content-type', blob.type)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        let data = {}
        try {
          data = JSON.parse(xhr.responseText || '{}')
        } catch {
          data = {}
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else reject(Object.assign(new Error(data.error || `HTTP ${xhr.status}`), { status: xhr.status, body: data }))
      }
      xhr.onerror = () => reject(Object.assign(new Error('network'), { status: 0, body: {} }))
      xhr.send(blob)
    }),
  sponsorshipProjects: (signal) => request('/sponsorship/projects', { signal }),
  saveSponsorshipProject: (project) =>
    request(project.id ? `/sponsorship/projects/${encodeURIComponent(project.id)}` : '/sponsorship/projects', {
      method: project.id ? 'PATCH' : 'POST',
      body: project,
    }),
  deleteSponsorshipProject: (id) => request(`/sponsorship/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  orderSponsorshipProjects: (ids) => request('/sponsorship/projects/order', { method: 'PUT', body: { ids } }),
  sponsorshipPartners: (signal) => request('/sponsorship/partners', { signal }),
  saveSponsorshipPartner: (partner) =>
    request(partner.id ? `/sponsorship/partners/${encodeURIComponent(partner.id)}` : '/sponsorship/partners', {
      method: partner.id ? 'PATCH' : 'POST',
      body: partner,
    }),
  deleteSponsorshipPartner: (id) => request(`/sponsorship/partners/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  sponsorshipRequests: (status, signal) => request(`/sponsorship/requests${status ? `?status=${encodeURIComponent(status)}` : ''}`, { signal }),
  sponsorshipRequest: (id, signal) => request(`/sponsorship/requests/${encodeURIComponent(id)}`, { signal }),
  saveSponsorshipRequest: (id, body) => request(`/sponsorship/requests/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  merchSummary: (signal) => request('/merch/summary', { signal }),
  merchProducts: (signal) => request('/merch/products', { signal }),
  saveMerchProduct: (product) =>
    request(product.id ? `/merch/products/${encodeURIComponent(product.id)}` : '/merch/products', {
      method: product.id ? 'PATCH' : 'POST',
      body: product,
    }),
  duplicateMerchProduct: (id) => request(`/merch/products/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: {} }),
  deleteMerchProduct: (id) => request(`/merch/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  merchCollections: (signal) => request('/merch/collections', { signal }),
  saveMerchCollection: (collection) =>
    request(collection.id ? `/merch/collections/${encodeURIComponent(collection.id)}` : '/merch/collections', {
      method: collection.id ? 'PATCH' : 'POST',
      body: collection,
    }),
  deleteMerchCollection: (id) => request(`/merch/collections/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  merchInventory: (signal) => request('/merch/inventory', { signal }),
  adjustMerchInventory: (body) => request('/merch/inventory/adjust', { method: 'POST', body }),
  merchMovements: (productId, signal) =>
    request(`/merch/inventory/movements${productId ? `?productId=${encodeURIComponent(productId)}` : ''}`, { signal }),
  merchOrders: (params = {}, signal) => request(`/merch/orders?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`, { signal }),
  exportMerchOrders: async (params = {}) => {
    const response = await fetch(`/api/admin/merch/orders.csv?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`, {
      credentials: 'same-origin',
    })
    if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'merch-orders.csv'
    link.click()
    URL.revokeObjectURL(url)
  },
  merchOrder: (id, signal) => request(`/merch/orders/${encodeURIComponent(id)}`, { signal }),
  updateMerchOrder: (id, body) => request(`/merch/orders/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  recordMerchPayment: (id, body) => request(`/merch/orders/${encodeURIComponent(id)}/payments`, { method: 'POST', body }),
  reverseMerchPayment: (id, paymentId, body) =>
    request(`/merch/orders/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/reverse`, { method: 'POST', body }),
  correctMerchPayment: (id, paymentId, body) =>
    request(`/merch/orders/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/correct`, { method: 'POST', body }),
  merchSettings: (signal) => request('/merch/settings', { signal }),
  saveMerchSettings: (body) => request('/merch/settings', { method: 'PUT', body }),
  uploadMerchMedia: (blob, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', '/api/admin/merch/media')
      xhr.withCredentials = true
      xhr.setRequestHeader('content-type', blob.type)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        let data = {}
        try {
          data = JSON.parse(xhr.responseText || '{}')
        } catch {
          data = {}
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else reject(Object.assign(new Error(data.error || `HTTP ${xhr.status}`), { status: xhr.status, body: data }))
      }
      xhr.onerror = () => reject(Object.assign(new Error('network'), { status: 0, body: {} }))
      xhr.send(blob)
    }),
}
