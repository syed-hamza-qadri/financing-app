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
      body: JSON.stringify({ ...data, action }),
      // A request that hangs on a weak signal is given up, so no button stays stuck.
      signal: AbortSignal.timeout?.(30000)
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
  timer = setTimeout(() => { box.className = 'hide' }, 3500)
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
const SVG = 'http://www.w3.org/2000/svg'
const ICONS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h5v-6h3v6h5V10', plus: 'M12 5v14M5 12h14', people: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c1-4 4.5-6 8-6s7 2 8 6',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h6', cloth: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', groups: 'M4 7h16M4 12h11M4 17h7',
  chart: 'M5 20V11M12 20V5M19 20v-7', calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 3v3M12 18v3M3 12h3M18 12h3',
  more: 'M4 7h16M4 12h16M4 17h16', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6 6 18', hanger: 'M12 8.5V8a2 2 0 1 0-2-2M12 8.5 3 16.5h18l-9-8Z', camera: 'M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z'
}
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', ICONS[name])
  svg.append(path)
  return svg
}

export const goBack = (to) => { location.hash = to }
export const top = (title, sub, back, extra) => h('header', { class: 'top' },
  back && h('button', { type: 'button', class: 'back', 'aria-label': 'Back', onclick: () => goBack(back) }, icon('back')),
  h('div', { class: 'title' }, h('h1', {}, title), sub && h('p', { class: 'muted' }, sub)), extra && h('div', { class: 'tools' }, extra))
export const card = (...children) => h('div', { class: 'card' }, ...children)
/** A card with a heading. */
export const panel = (title, ...children) => h('section', { class: 'card' }, h('h2', {}, title), ...children)
export const stat = (label, value, note, tone = '') => h('div', { class: `card stat ${tone}` }, h('span', {}, label), h('b', {}, value), note && h('small', {}, note))
export const hero = (label, value, note, ...actions) => h('div', { class: 'hero' }, h('div', { class: 'figures' }, h('span', {}, label), h('b', {}, value), note && h('span', {}, note)), actions.some(Boolean) && h('div', { class: 'actions' }, actions))
export const field = (label, control) => { control.setAttribute('aria-label', label); return h('label', { class: 'field' }, label, control) }
export const input = (props) => h('input', props)
export const numberInput = (props) => h('input', { type: 'number', min: 0, step: 1, inputmode: 'numeric', required: true, ...props })
export const total = (label, value, big) => h('div', { class: `total ${big ? 'big' : ''}` }, h('span', {}, label), h('span', {}, value))
export const pill = (text, tone = '') => h('span', { class: `pill ${tone}` }, text)
export const empty = (message, ...actions) => h('div', { class: 'card empty' }, h('p', { class: 'muted' }, message), ...actions)
export const link = (label, href, kind = '') => h('a', { class: `btn ${kind}`, href }, label)

let groups = 0
/**
 * A row of choices where one is picked. It reads and writes `.value` and fires "change",
 * so it can be used wherever a drop down list was.
 */
export function choice(label, options, value, kind = '') {
  const name = `choice-${++groups}`
  const box = h('div', { class: `choice ${kind}`, role: 'radiogroup', 'aria-label': label })
  const radios = () => [...box.querySelectorAll('input')]
  Object.defineProperty(box, 'value', {
    get: () => radios().find((r) => r.checked)?.value ?? '',
    set: (next) => { for (const r of radios()) r.checked = r.value === String(next) }
  })
  box.fill = (list, picked) => box.replaceChildren(...list.map(([v, text]) =>
    h('label', {}, h('input', { type: 'radio', name, value: String(v), checked: String(v) === String(picked) }), h('span', {}, text))))
  box.fill(options, value ?? options[0]?.[0])
  return box
}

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

// ---- windows on top of the screen ----
/** Fades a window out, then removes it. */
export function dismiss(box) {
  if (!box || box.classList.contains('leaving')) return
  box.classList.add('leaving')
  setTimeout(() => box.remove(), 160)
}

/** A clear question with two answers. Resolves true only when the person agrees. With `value` it also asks for text. */
export function ask(title, message, { yes = 'Yes', no = 'Cancel', danger = false, value } = {}) {
  return new Promise((done) => {
    const typed = value !== undefined && input({ value, maxlength: 40, 'aria-label': title })
    const finish = (answer) => { dismiss(box); done(typed ? (answer ? typed.value.trim() : '') : answer) }
    const box = h('div', { class: 'overlay', onclick: (e) => { if (e.target === box) finish(false) }, onkeydown: (e) => { if (e.key === 'Escape') finish(false); if (typed && e.key === 'Enter') finish(true) } },
      h('div', { class: 'dialog', role: 'alertdialog', 'aria-label': title }, h('h2', {}, title), message && h('p', { class: 'muted' }, message), typed,
        h('div', { class: 'two' }, button(no, () => finish(false), 'plain cancel'), button(yes, () => finish(true), danger ? 'danger' : ''))))
    box.cancel = () => finish(false)
    document.body.append(box)
    ;(typed || box.querySelector('.cancel')).focus()
  })
}

// ---- cloth pictures ----
const photos = new Map()
const ready = new Map()
export function picture(productId, name, version, load) {
  if (!version) return h('span', { class: 'swatch blank', 'aria-hidden': 'true' }, icon('hanger'))
  const img = h('img', { class: 'swatch', alt: `${name}, tap to enlarge`, role: 'button', tabindex: 0 })
  const key = `${productId}:${version}`
  // A picture already fetched is set at once, so redrawing a screen never makes it blink.
  if (ready.has(key)) img.src = ready.get(key)
  else {
    img.classList.add('fresh')
    if (!photos.has(key)) photos.set(key, load(productId).then((r) => { ready.set(key, r.photo); return r.photo }).catch(() => { photos.delete(key); return null }))
    photos.get(key).then((src) => { if (src) img.src = src })
  }
  const open = (event) => { event.preventDefault(); event.stopPropagation(); if (img.src) preview(img.src, name) }
  img.addEventListener('click', open)
  img.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e) })
  return img
}

export function preview(src, name) {
  const close = () => dismiss(box)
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
