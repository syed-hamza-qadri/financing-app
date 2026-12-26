// Receipts and statements: one description of the paper, turned into a picture, a PDF or a WhatsApp message.
// Lines that do not apply (no discount, no stitching, nothing left) are simply left out.
import { h, money, day, sum, statement, paidByOrder, orderName, toast, button, native, dismiss } from './core.js'

const header = (acc, title, number) => ({ shop: acc.shop, contact: [acc.shopPhone, acc.shopAddress].filter(Boolean), title,
  meta: [number, ['Customer', acc.name], acc.phone && ['Phone', acc.phone]].filter(Boolean), items: [], totals: [] })
const balanceOf = (acc) => sum(acc.sales, (s) => s.total) - sum(acc.payments, (p) => p.amount)

export function saleReceipt(acc, sale) {
  const paper = header(acc, sale.items.length ? 'Sales receipt' : 'Previous balance', [sale.items.length ? 'Receipt' : 'Entry', `#${sale.id} · ${day(sale.created_at)}`])
  paper.items = sale.items.map((i) => ({
    name: i.name, amount: money(i.total),
    notes: [`${i.label} · ${i.qty} × ${money(i.price)}`, i.stitched && `Stitching ${i.qty} × ${money(i.stitch_price)}`, i.discount > 0 && `Discount ${i.discount_pct}%: − ${money(i.discount)}`].filter(Boolean)
  }))
  const stitching = sum(sale.items, (i) => i.stitch_price * i.qty), discount = sum(sale.items, (i) => i.discount)
  const { paid, left } = paidByOrder(acc.sales, acc.payments).get(sale.id)
  const advance = acc.payments.filter((p) => p.sale_id === sale.id)
  const balance = balanceOf(acc)
  const t = paper.totals
  if (stitching) t.push(['Stitching', money(stitching)])
  if (discount) t.push(['Discount', `− ${money(discount)}`])
  t.push(['Total', money(sale.total), true])
  const now = sum(advance, (p) => p.amount)
  if (!left) {
    // Paid in full: one line for the money, nothing about what is left.
    t.push(advance.length && now >= paid ? [`Received amount (${advance[0].method})`, money(now)] : ['Received amount', money(paid)])
    t.push(['Status', 'PAID IN FULL', true])
  } else {
    if (advance.length) t.push([`Received with order (${advance[0].method})`, money(now)])
    if (paid && paid !== now) t.push([sale.items.length ? 'Paid on this order' : 'Paid', money(paid)])
    t.push([sale.items.length ? 'Left on this order' : 'Left to pay', money(left), true])
  }
  if (balance > 0 && balance !== left) t.push(['Total remaining on your account', money(balance)])
  if (balance < 0) t.push(['Your advance credit with us', money(-balance)])
  if (sale.items.some((i) => i.stitched)) t.push(['Order', sale.status])
  paper.file = `receipt-${sale.id}`
  return paper
}

export function paymentReceipt(acc, payment) {
  const entry = statement(acc.sales, acc.payments).find((e) => e.payment?.id === payment.id)
  const returned = payment.amount < 0
  const paper = header(acc, returned ? 'Money returned' : 'Payment receipt', ['Date', day(payment.created_at)])
  const describe = (b) => (b > 0 ? [`Remaining`, money(b)] : b < 0 ? ['Advance credit', money(-b)] : ['Balance', 'All clear'])
  const before = describe(entry.balance - entry.change), after = describe(entry.balance)
  paper.totals = [[returned ? 'Amount returned' : 'Amount received', money(Math.abs(payment.amount)), true], ['Paid by', payment.method],
    ...(payment.note ? [['Note', payment.note]] : []), [`Before: ${before[0]}`, before[1]], [`After: ${after[0]}`, after[1], true]]
  paper.file = `payment-${payment.id}`
  return paper
}

export function statementPaper(acc) {
  const paper = header(acc, 'Account statement', ['Date', day(Date.now())])
  paper.items = statement(acc.sales, acc.payments).reverse().map((e) => ({
    name: e.title, amount: `${e.change < 0 ? '−' : '+'} ${money(Math.abs(e.change))}`,
    notes: [[day(e.at), e.payment?.method, e.payment?.note].filter(Boolean).join(' · '), e.balance < 0 ? `Credit ${money(-e.balance)}` : `Remaining ${money(e.balance)}`]
  }))
  const discount = sum(acc.sales, (s) => sum(s.items, (i) => i.discount))
  const received = sum(acc.payments.filter((p) => p.amount > 0), (p) => p.amount)
  const returned = -sum(acc.payments.filter((p) => p.amount < 0), (p) => p.amount)
  const balance = balanceOf(acc)
  paper.totals = [['Total billed', money(sum(acc.sales, (s) => s.total))], ...(discount ? [['Discount you received', money(discount)]] : []),
    ['Total paid', money(received)], ...(returned ? [['Money returned to you', money(returned)]] : []),
    balance > 0 ? ['Remaining to pay', money(balance), true] : balance < 0 ? ['Your advance credit', money(-balance), true] : ['Balance', 'All clear', true]]
  paper.file = 'statement'
  return paper
}

export function asText(paper) {
  return [`*${paper.shop}*`, ...paper.contact, '', paper.title, ...paper.meta.map(([l, v]) => `${l}: ${v}`), '',
    ...paper.items.flatMap((i) => [`${i.name}: ${i.amount}`, ...i.notes.map((n) => `   ${n}`)]), ...(paper.items.length ? [''] : []),
    ...paper.totals.map(([l, v, bold]) => (bold ? `*${l}: ${v}*` : `${l}: ${v}`)), '', 'Thank you!'].join('\n')
}

/** 0300 1234567 becomes 923001234567, the form WhatsApp links need. */
export function whatsappNumber(phone) {
  const d = String(phone).replace(/\D/g, '')
  if (String(phone).trim().startsWith('+')) return d
  if (d.startsWith('00')) return d.slice(2)
  return d.startsWith('0') ? `92${d.slice(1)}` : d
}

export function whatsapp(phone, message) {
  const url = `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message)}`
  if (native()) location.href = url
  else window.open(url, '_blank', 'noopener')
}

function paint(ctx, paper) {
  const W = 720, M = 44
  let y = 0
  const font = (size, weight) => { ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif` }
  const wrap = (text, width) => {
    const lines = ['']
    for (const word of String(text).split(/\s+/)) {
      for (let part = word; part;) {
        const joined = lines.at(-1) ? `${lines.at(-1)} ${part}` : part
        if (ctx.measureText(joined).width <= width) { lines[lines.length - 1] = joined; break }
        if (lines.at(-1)) { lines.push(''); continue }
        let n = part.length - 1
        while (n > 1 && ctx.measureText(part.slice(0, n)).width > width) n--
        lines[lines.length - 1] = part.slice(0, n); lines.push(''); part = part.slice(n)
      }
    }
    return lines.filter(Boolean)
  }
  const write = (text, { x = M, size = 22, weight = 500, color = '#141A18', width = W - 2 * M, gap = 1.45, align = 'left' } = {}) => {
    font(size, weight); ctx.fillStyle = color; ctx.textAlign = align
    for (const line of wrap(text, width)) { y += size * gap; ctx.fillText(line, x, y) }
  }
  const pair = (label, value, options = {}) => {
    const { size = 22, weight = 500, color = '#141A18', share = 0.48 } = options
    const start = y
    write(value, { x: W - M, size, weight, color, width: (W - 2 * M) * (0.98 - share), align: 'right' })
    const afterValue = y
    y = start
    write(label, { size, weight, color, width: (W - 2 * M) * share })
    y = Math.max(y, afterValue)
  }
  const rule = () => { y += 18; ctx.fillStyle = '#E4E8E6'; ctx.fillRect(M, y, W - 2 * M, 2); y += 8 }

  ctx.textBaseline = 'alphabetic'
  font(38, 700)
  const name = wrap(paper.shop, W - 2 * M)
  const band = 70 + name.length * 46 + paper.contact.length * 30
  ctx.fillStyle = '#0F5C4C'; ctx.fillRect(0, 0, W, band)
  y = 16
  write(paper.shop, { size: 38, weight: 700, color: '#FFFFFF', gap: 1.2 })
  for (const line of paper.contact) write(line, { size: 19, color: '#D5EBE4', gap: 1.5 })
  y = band + 18
  write(paper.title, { size: 28, weight: 700, color: '#0F5C4C' })
  y += 6
  for (const [l, v] of paper.meta) pair(l, v, { size: 22, color: '#5A6560' })
  if (paper.items.length) {
    rule()
    for (const item of paper.items) {
      pair(item.name, item.amount, { size: 25, weight: 700 })
      for (const note of item.notes) write(note, { size: 20, color: '#5A6560' })
      y += 10
    }
  }
  rule()
  for (const [l, v, bold] of paper.totals) {
    if (!bold) { pair(l, v, { size: 24, share: 0.64 }); continue }
    // Key figures sit on a tinted band so they are seen first.
    const options = { size: 30, weight: 700 }, start = (y += 10)
    pair(l, v, options)
    const end = y
    ctx.fillStyle = '#E8F2EF'; ctx.fillRect(M - 16, start + 6, W - 2 * M + 32, end - start + 12)
    y = start
    pair(l, v, options)
    y += 18
  }
  rule()
  write('Thank you!', { x: W / 2, align: 'center', size: 22, weight: 700, color: '#0F5C4C' })
  return { width: W, height: Math.ceil(y + 36) }
}

export async function draw(paper) {
  await Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 20px Inter`))).catch(() => {})
  const canvas = document.createElement('canvas')
  const size = paint(canvas.getContext('2d'), paper)
  // Long statements stay within what phone browsers can draw.
  const scale = Math.min(2, 8000 / size.height)
  canvas.width = size.width * scale
  canvas.height = size.height * scale
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  paint(ctx, paper)
  return canvas
}

const bytes = (dataUrl) => Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0))

/** A one page PDF that holds the receipt picture. */
export function pdf(canvas) {
  const image = bytes(canvas.toDataURL('image/jpeg', 0.92))
  const width = 420, height = Math.round((canvas.height * width) / canvas.width)
  const encode = (s) => new TextEncoder().encode(s)
  const content = `q ${width} 0 0 ${height} 0 0 cm /I Do Q`
  const objects = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`],
    [`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`, image, '\nendstream'],
    [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]
  ]
  const chunks = [encode('%PDF-1.4\n')]
  let length = chunks[0].length
  const push = (c) => { const data = typeof c === 'string' ? encode(c) : c; chunks.push(data); length += data.length }
  const offsets = objects.map((parts, i) => {
    const at = length
    push(`${i + 1} 0 obj\n`); parts.forEach(push); push('\nendobj\n')
    return at
  })
  const xref = length
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`)
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(chunks, { type: 'application/pdf' })
}

const png = (canvas) => new Blob([bytes(canvas.toDataURL('image/png'))], { type: 'image/png' })

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = h('a', { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** The Android app cannot download from a web page, so it hands the file to the phone's share menu. */
async function sendFile(blob, name) {
  const { Filesystem, Share } = window.Capacitor.Plugins
  const data = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(blob) })
  const { uri } = await Filesystem.writeFile({ path: name, data, directory: 'CACHE' })
  try { await Share.share({ files: [uri] }) } catch (error) { if (!/cancel/i.test(error.message)) throw error }
}

export const saveFile = (blob, name) => (native() ? sendFile(blob, name) : download(blob, name))

/** Shows the receipt with everything that can be done with it. `phone` adds a direct WhatsApp button. */
export async function openPaper(paper, { phone } = {}) {
  const canvas = await draw(paper)
  const name = (ext) => `${paper.file}.${ext}`
  const image = png(canvas)
  const file = new File([image], name('png'), { type: 'image/png' })
  const close = () => dismiss(box)
  const buttons = native()
    ? [button('Share or save picture', () => sendFile(image, name('png')), phone ? 'ghost' : ''), button('Share or save PDF', () => sendFile(pdf(canvas), name('pdf')), 'ghost')]
    : [navigator.canShare?.({ files: [file] }) && button('Share picture', () => navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') toast('Sharing did not work. Download it instead.') })),
      button('Download PDF', () => download(pdf(canvas), name('pdf')), 'ghost'), button('Download picture', () => download(image, name('png')), 'ghost')]
  const box = h('div', { class: 'overlay', onclick: (e) => { if (e.target === box) close() } },
    h('div', { class: 'preview paper', role: 'dialog', 'aria-label': paper.title },
      h('div', { class: 'scroll' }, h('img', { src: canvas.toDataURL('image/png'), alt: asText(paper) })),
      phone && button('Send on WhatsApp', () => whatsapp(phone, asText(paper))),
      ...buttons.filter(Boolean), button('Close', close, 'ghost')))
  document.querySelectorAll('.overlay').forEach((el) => el.remove())
  document.body.append(box)
}
