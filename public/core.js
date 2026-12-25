// Small helpers shared by every screen. Text is always added as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (key === 'class') el.className = value
    else if (key === 'value') el.dataset.value = value
    else el.setAttribute(key, value === true ? '' : value)
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false))
  if (el.dataset.value !== undefined) el.value = el.dataset.value
  return el
}

export const money = (n) => `Rs ${Number(n || 0).toLocaleString('en-US')}`
// Building a date formatter is slow, so one of each is made and reused.
const days = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const day = (d) => (d ? days.format(new Date(d)) : '')
export const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0)
/** balance > 0: the customer still owes. balance < 0: the shop holds their advance. */
export const balanceLabel = (balance) => (balance > 0 ? 'Remaining to pay' : balance < 0 ? 'Advance credit' : 'All clear')

/** A bill with no cloth on it is the balance brought over from before the app. */
export const orderName = (sale) => (sale.items.length ? `Order #${sale.id}` : 'Previous balance')

/** Every bill and payment in order, with the balance after each one. Newest first. */
export function statement(sales, payments) {
  let balance = 0
  return [
    ...sales.map((s) => ({ at: s.created_at, order: 0, id: s.id, title: orderName(s), change: s.total })),
    ...payments.map((p) => ({ at: p.created_at, order: 1, id: p.id, payment: p, title: p.amount < 0 ? 'Money returned' : 'Payment received', change: -p.amount }))
  ].sort((a, b) => new Date(a.at) - new Date(b.at) || a.order - b.order || a.id - b.id)
    .map((e) => ({ ...e, balance: (balance += e.change) }))
    .reverse()
}

/** Money paid clears any previous balance first, then the oldest order. */
export function paidByOrder(sales, payments) {
  let pool = sum(payments, (p) => p.amount)
  return new Map([...sales].sort((a, b) => Math.min(a.items.length, 1) - Math.min(b.items.length, 1) || a.id - b.id).map((s) => {
    const paid = Math.max(0, Math.min(pool, s.total))
    pool -= paid
    return [s.id, { paid, left: s.total - paid }]
  }))
}

export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
export const native = () => !!window.Capacitor?.isNativePlatform?.()

const stored = (key) => { try { return localStorage.getItem(key) || '' } catch { return '' } }
export const keep = (key, value) => { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key) } catch { /* private mode */ } }
export const session = { token: stored('token'), role: stored('role') }
export const server = () => window.API_BASE || stored('server')

export async function call(action, data = {}) {
  const sent = session.token
  let response
  try {
    response = await fetch(`${server()}/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sent && { Authorization: `Bearer ${sent}` }) },
      body: JSON.stringify({ ...data, action })
    })
  } catch {
    throw new Error('No connection. Check your internet and try again.')
  }
  const result = await response.json().catch(() => ({ error: 'The server did not answer. Check the server address.' }))
  if (response.status === 401 && action !== 'login' && sent && sent === session.token) signOut()
  if (!response.ok || result.error) throw new Error(result.error || 'Something went wrong')
  return result
}

export function signIn(token, role) {
  if (!token || role !== session.role) keep('cache', '')
  session.token = token; session.role = role
  keep('token', token); keep('role', role)
}
export function signOut() {
  signIn('', '')
  window.dispatchEvent(new Event('signedout'))
}

let timer
export function toast(message) {
  const box = document.getElementById('toast')
  box.textContent = message
  box.className = ''
  void box.offsetWidth
  box.className = 'show'
  clearTimeout(timer)
  timer = setTimeout(() => { box.className = '' }, 3500)
}

export async function share(text) {
  try {
    const plugin = window.Capacitor?.Plugins?.Share
    if (native() && plugin) await plugin.share({ text })
    else if (navigator.share) await navigator.share({ text })
    else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in WhatsApp or SMS.') }
  } catch (error) {
    if (!/abort|cancel/i.test(`${error.name} ${error.message}`)) window.prompt('Copy this text', text)
  }
}

// ---- small building blocks ----
export const top = (title, sub, back, extra) => h('div', { class: 'top' },
  back && h('button', { class: 'back', 'aria-label': 'Back', onclick: () => { location.hash = back } }, '‹'),
  h('div', {}, h('h1', {}, title), sub && h('p', { class: 'muted' }, sub)), extra)
export const card = (...children) => h('div', { class: 'card' }, ...children)
export const stat = (label, value, tone = '') => h('div', { class: `card stat ${tone}` }, h('span', {}, label), h('b', {}, value))
export const field = (label, control) => { control.setAttribute('aria-label', label); return h('label', { class: 'field' }, label, control) }
export const input = (props) => h('input', props)
export const numberInput = (props) => h('input', { type: 'number', min: 0, step: 1, inputmode: 'numeric', required: true, ...props })
export const select = (props, options) => h('select', props, options.map(([value, label]) => h('option', { value, selected: String(value) === String(props.value) }, label)))
export const total = (label, value, big) => h('div', { class: `total ${big ? 'big' : ''}` }, h('span', {}, label), h('span', {}, value))
export const empty = (message) => card(h('p', { class: 'muted' }, message))

/** A button that runs an async job once at a time and shows any error. */
export function button(label, job, kind = '', type = 'button') {
  return h('button', {
    type, class: `btn ${kind}`,
    onclick: job && (async (event) => {
      const el = event.currentTarget
      el.disabled = true
      // Show a spinner only if the job takes long enough to notice.
      const slow = setTimeout(() => el.classList.add('busy'), 200)
      try { await job() } catch (error) { toast(error.message) } finally { clearTimeout(slow); el.classList.remove('busy'); el.disabled = false }
    })
  }, label)
}

export function form(onSubmit, ...children) {
  let busy = false
  return h('form', {
    class: 'card',
    onsubmit: async (event) => {
      event.preventDefault()
      if (busy) return
      busy = true
      const sent = event.submitter
      if (sent) { sent.disabled = true; sent.classList.add('busy') }
      try { await onSubmit() } catch (error) { toast(error.message) } finally {
        busy = false
        if (sent) { sent.disabled = false; sent.classList.remove('busy') }
      }
    }
  }, ...children)
}

// ---- cloth pictures ----
const photos = new Map()
export function picture(productId, name, version, load) {
  if (!version) return h('span', { class: `swatch s${productId % 5}`, 'aria-hidden': 'true' })
  const img = h('img', { class: 'swatch', alt: `${name}, tap to enlarge`, role: 'button', tabindex: 0 })
  const key = `${productId}:${version}`
  if (!photos.has(key)) photos.set(key, load(productId).then((r) => r.photo).catch(() => { photos.delete(key); return null }))
  photos.get(key).then((src) => { if (src) img.src = src })
  const open = (event) => { event.preventDefault(); event.stopPropagation(); if (img.src) preview(img.src, name) }
  img.addEventListener('click', open)
  img.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e) })
  return img
}

export function preview(src, name) {
  const close = () => box.remove()
  const box = h('div', { class: 'overlay', onclick: (e) => { if (e.target === box) close() } },
    h('div', { class: 'preview', role: 'dialog', 'aria-label': name }, h('img', { src, alt: name }), h('strong', {}, name), button('Close', close)))
  document.body.append(box)
}

/** Shrinks a picked picture so it stays small in the database. */
export async function shrink(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
  const canvas = h('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.75)
}
