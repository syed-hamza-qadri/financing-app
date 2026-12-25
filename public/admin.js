// The shop owner's screens.
import { h, money, day, sum, statement, paidByOrder, orderName, balanceLabel, newId, call, signIn, signOut, toast, share, server, native, top, card, stat, field, input, numberInput, select, total, empty, button, form, picture, preview, shrink } from './core.js'
import { saleReceipt, paymentReceipt, statementPaper, openPaper, whatsapp, saveFile } from './receipts.js'

const METHODS = ['Cash', 'Bank', 'Easypaisa', 'JazzCash'].map((m) => [m, m])
let data, reload
export function useData(next, refresh) { data = next; reload = refresh }

const go = (hash) => { location.hash = hash }
const loadPhoto = (productId) => call('photo', { productId })
const thumb = (p) => picture(p.id, p.name, p.photo_version, loadPhoto)
const customer = (id) => data.customers.find((c) => c.id === Number(id))
const salesOf = (id) => data.sales.filter((s) => s.customer_id === id)
const paymentsOf = (id) => data.payments.filter((p) => p.customer_id === id)
/** Real sales only, without balances brought over from before the app. */
const goods = () => data.sales.filter((s) => s.items.length)
const balance = (id) => sum(salesOf(id), (s) => s.total) - sum(paymentsOf(id), (p) => p.amount)
const profit = (sales) => sum(sales, (s) => sum(s.items, (i) => i.total - (i.cost + i.tailor_cost) * i.qty))
/** One customer's account in the shape the receipts need. */
const accountOf = (c) => ({ shop: data.shop, shopPhone: data.shopPhone, shopAddress: data.shopAddress, name: c.name, phone: c.phone, sales: salesOf(c.id), payments: paymentsOf(c.id) })
/** Orders past (or on) their pay-by date that still have money left. */
function dueOrders() {
  const today = new Date().toLocaleDateString('en-CA')
  return data.customers.flatMap((c) => {
    const state = paidByOrder(salesOf(c.id), paymentsOf(c.id))
    return salesOf(c.id).filter((s) => s.due_date && s.due_date <= today && state.get(s.id).left > 0).map((s) => ({ c, s, left: state.get(s.id).left }))
  }).sort((a, b) => a.s.due_date.localeCompare(b.s.due_date))
}
const remind = (c, amount, due) => whatsapp(c.phone, `Assalam o Alaikum ${c.name},\nA friendly reminder from ${data.shop}: ${money(amount)} is remaining${due ? ` (due ${day(due)})` : ''}.\nThank you!`)
const month = (d) => new Date(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const act = async (action, body, message, next) => {
  const result = await call(action, body)
  if (next) history.replaceState(null, '', next)
  await reload()
  if (message) toast(message)
  return result
}
const webLink = (token) => `${server() || location.origin}/#/c/${token}`

function saleRow(s) {
  return h('a', { class: 'card', href: `#/sale/${s.id}` }, h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('strong', {}, customer(s.customer_id)?.name), h('span', { class: 'muted' }, s.items.map((i) => `${i.name} × ${i.qty}`).join(', ') || 'Previous balance'), s.items.length > 0 && h('div', {}, h('span', { class: `pill ${s.status === 'Delivered' ? '' : 'warn'}` }, s.status))),
    h('div', { class: 'end' }, money(s.total), h('small', {}, day(s.created_at)))))
}

function home() {
  const now = month(Date.now())
  const sales = goods().filter((s) => month(s.created_at) === now)
  const pending = sum(data.customers, (c) => Math.max(0, balance(c.id)))
  const credit = sum(data.customers, (c) => Math.max(0, -balance(c.id)))
  const low = data.products.flatMap((p) => p.variants.filter((v) => v.stock <= 2).map((v) => ({ p, v })))
  return [
    top(data.shop, now),
    h('div', { class: 'hero' }, h('span', {}, 'Sales this month'), h('b', {}, money(sum(sales, (s) => s.total))), h('span', {}, `${sales.length} ${sales.length === 1 ? 'sale' : 'sales'} · profit ${money(profit(sales))}`)),
    h('div', { class: 'stats' },
      stat('Received this month', money(sum(data.payments.filter((p) => month(p.created_at) === now), (p) => p.amount)), 'mint'),
      stat('Pending balance', money(pending), 'cream'), stat('Customer advance held', money(credit), 'lav'), stat('Customers', data.customers.length, 'rose')),
    h('div', { class: 'wrap' }, h('a', { class: 'btn gold', href: '#/new' }, '+ New sale'), h('a', { class: 'btn ghost', href: '#/item/new' }, '+ Add cloth'), h('a', { class: 'btn ghost', href: '#/customer/new' }, '+ Add customer'), button('Refresh', reload, 'ghost')),
    dueOrders().length > 0 && h('div', { class: 'card rose' }, h('strong', {}, `Payments due (${dueOrders().length})`), dueOrders().slice(0, 8).map(({ c, s, left }) => h('div', { class: 'row' },
      h('a', { class: 'grow', href: `#/customer/${c.id}` }, h('strong', {}, c.name), h('span', { class: 'muted' }, `${orderName(s)} · due ${day(s.due_date)}`)),
      h('div', { class: 'end' }, money(left)), button('Remind', () => remind(c, left, s.due_date), 'ghost small')))),
    low.length > 0 && h('div', { class: 'card cream' }, h('strong', {}, 'Low stock'), low.slice(0, 8).map(({ p, v }) => h('a', { class: 'row', href: `#/item/${p.id}` }, h('span', { class: 'grow' }, `${p.name} (${v.label})`), h('b', {}, `${v.stock} left`)))),
    h('h2', {}, 'Recent sales'),
    goods().length ? h('div', { class: 'grid' }, goods().slice(0, 9).map(saleRow)) : empty('No sales yet. Add your cloth and customers, then make the first sale.')
  ]
}

function sales() {
  return [top('All sales', `${goods().length} in total`, '#/more'), goods().length ? h('div', { class: 'grid' }, goods().map(saleRow)) : empty('No sales yet.')]
}

/** A list that filters as you type, without redrawing the search box. */
const searches = {}
function searchable(placeholder, items, matches, draw, nothing) {
  const list = h('div', { class: 'grid' })
  const search = input({ type: 'search', placeholder, 'aria-label': placeholder, value: searches[placeholder] || '' })
  const show = () => {
    searches[placeholder] = search.value
    const found = items.filter((i) => matches(i, search.value.trim().toLowerCase()))
    list.replaceChildren(...(found.length ? found.map(draw) : [empty(nothing)]))
  }
  search.addEventListener('input', show)
  show()
  return { search, list, show }
}

let category = ''
function catalog() {
  if (category && !data.categories.some((c) => c.name === category)) category = ''
  const view = searchable('Search cloth', data.products,
    (p, q) => (!category || p.category === category) && p.name.toLowerCase().includes(q),
    (p) => h('a', { class: 'card', href: `#/item/${p.id}` }, h('div', { class: 'row' }, thumb(p),
      h('div', { class: 'grow' }, h('strong', {}, p.name), h('span', { class: 'muted' }, `${p.category} · max discount ${p.max_discount}%`)),
      h('div', { class: 'end' }, money(Math.min(...p.variants.map((v) => v.price))), h('small', {}, `${sum(p.variants, (v) => v.stock)} in stock`))),
      h('div', { class: 'wrap' }, p.variants.map((v) => h('span', { class: `pill ${v.stock <= 2 ? 'warn' : ''}` }, `${v.label}: ${money(v.price)}`)))),
    'No cloth here yet.')
  const chips = h('div', { class: 'wrap' })
  const drawChips = () => chips.replaceChildren(...['', ...data.categories.map((c) => c.name)].map((name) =>
    h('button', { class: `chip ${name === category ? 'on' : ''}`, onclick: () => { category = name; drawChips(); view.show() } }, name || 'All')),
  h('a', { class: 'chip', href: '#/categories', style: 'display:inline-flex;align-items:center' }, 'Edit categories'))
  drawChips()
  return [top('Catalog', `${data.products.length} cloth items`, null, h('a', { class: 'btn small', href: '#/item/new' }, '+ Add cloth')), view.search, chips, view.list]
}

function categories() {
  const name = input({ required: true, maxlength: 40, placeholder: 'For example Lawn' })
  return [top('Categories', 'Group your cloth your own way', '#/catalog'),
    form(() => act('addCategory', { name: name.value }, 'Category added'), field('New category', name), button('Add category', null, '', 'submit')),
    data.categories.length ? card(data.categories.map((c) => h('div', { class: 'row' }, h('strong', { class: 'grow' }, c.name),
      h('span', { class: 'muted' }, ((n) => `${n} ${n === 1 ? 'item' : 'items'}`)(data.products.filter((p) => p.category === c.name).length)),
      button('Delete', () => act('deleteCategory', { id: c.id }), 'danger small')))) : empty('Add your first category.')]
}

function itemForm(id) {
  const old = data.products.find((p) => p.id === Number(id))
  const name = input({ required: true, maxlength: 80, value: old?.name || '', placeholder: 'For example Printed lawn 3 piece' })
  const names = [...new Set([...data.categories.map((c) => c.name), old?.category].filter(Boolean))]
  const cat = select({ value: old?.category || names[0] }, names.map((n) => [n, n]))
  const discount = numberInput({ value: old?.max_discount ?? 0, max: 100 })
  const stitch = numberInput({ value: old?.stitch_price ?? 0 })
  const tailor = numberInput({ value: old?.tailor_cost ?? 0 })

  const rows = h('div', { style: 'display:flex;flex-direction:column;gap:12px' })
  const sizes = []
  const addSize = (v) => {
    const row = {
      id: v?.id, was: v?.stock,
      label: input({ required: true, maxlength: 40, value: v?.label || '', placeholder: 'Size or variant, e.g. Large / Blue' }),
      cost: numberInput({ value: v?.cost ?? '' }), price: numberInput({ value: v?.price ?? '' }), stock: numberInput({ value: v?.stock ?? '' })
    }
    const margin = h('span', { class: 'muted' })
    const update = () => { margin.textContent = row.price.value && row.cost.value ? `Profit per piece: ${money(row.price.value - row.cost.value)}` : '' }
    row.cost.addEventListener('input', update); row.price.addEventListener('input', update); update()
    const box = h('div', { class: 'card mint' }, field('Size / variant', row.label),
      h('div', { class: 'two' }, field('Cost price (Rs)', row.cost), field('Sale price (Rs)', row.price)),
      h('div', { class: 'two' }, field('Stock (pieces)', row.stock), h('div', { class: 'field' }, ' ', button('Remove size', () => {
        if (sizes.length === 1) throw new Error('Keep at least one size')
        sizes.splice(sizes.indexOf(row), 1); box.remove()
      }, 'danger'))), margin)
    sizes.push(row); rows.append(box)
  }
  ;(old?.variants.length ? old.variants : [null]).forEach(addSize)

  let photo // undefined = unchanged, null = remove
  const shown = h('div', { class: 'wrap', style: 'align-items:center' }, old?.photo_version ? thumb(old) : h('span', { class: 'muted' }, 'No picture'))
  const pick = (capture) => {
    const file = input({ type: 'file', accept: 'image/*', capture, style: 'display:none', 'aria-hidden': 'true' })
    file.addEventListener('change', async () => {
      if (!file.files[0]) return
      try {
        photo = await shrink(file.files[0])
        const src = photo
        shown.replaceChildren(h('img', { class: 'swatch', src, alt: 'Selected picture', onclick: () => preview(src, name.value || 'Cloth') }), h('span', { class: 'muted' }, 'Tap the picture to enlarge'))
      } catch { toast('This picture could not be read') }
    })
    return file
  }
  const camera = pick('environment'), gallery = pick()

  return [top(old ? 'Edit cloth' : 'Add cloth', 'Prices here fill in by themselves on every sale', '#/catalog'),
    !names.length ? card(h('p', {}, 'First add a category.'), h('a', { class: 'btn', href: '#/categories' }, 'Add category')) : form(async () => {
      await act('saveProduct', {
        id: old?.id, name: name.value, category: cat.value, maxDiscount: discount.value, stitchPrice: stitch.value, tailorCost: tailor.value, photo,
        variants: sizes.map((s) => ({ id: s.id, label: s.label.value, cost: s.cost.value, price: s.price.value, stock: s.stock.value, was: s.was }))
      }, 'Saved', '#/catalog')
    },
    field('Name', name), field('Category', cat),
    h('h2', {}, 'Picture (optional)'), shown,
    h('div', { class: 'wrap' }, button('Take photo', () => camera.click(), 'ghost small'), button('From gallery', () => gallery.click(), 'ghost small'),
      button('Remove', () => { photo = null; shown.replaceChildren(h('span', { class: 'muted' }, 'No picture')) }, 'danger small'), camera, gallery),
    h('h2', {}, 'Sizes and prices'), rows, button('+ Add another size', () => addSize(), 'ghost'),
    h('h2', {}, 'Discount and stitching'),
    field('Maximum discount allowed (%)', discount),
    h('div', { class: 'two' }, field('Stitching charge (Rs)', stitch), field('You pay the tailor (Rs)', tailor)),
    button('Save cloth', null, '', 'submit'),
    old && button('Delete cloth', async () => {
      if (confirm(`Delete ${old.name}? Old sales stay in the records.`)) await act('deleteProduct', { id: old.id }, 'Deleted', '#/catalog')
    }, 'danger'))]
}

function newSale(customerId) {
  if (!data.customers.length || !data.products.length) {
    return [top('New sale', '', '#/'), card(h('p', {}, 'Add at least one cloth item and one customer first.'), h('a', { class: 'btn', href: '#/item/new' }, 'Add cloth'), h('a', { class: 'btn ghost', href: '#/customer/new' }, 'Add customer'))]
  }
  const requestId = newId()
  const who = select({ value: customerId || '', required: true }, [['', 'Choose customer'], ...[...data.customers].map((c) => [c.id, `${c.name} · ${c.phone}`])])
  const lines = []
  const cart = h('div', { style: 'display:flex;flex-direction:column;gap:8px' })

  const item = select({ value: data.products[0].id }, data.products.map((p) => [p.id, `${p.name} (${p.category})`]))
  const sizeBox = h('div'), photoBox = h('div'), priceText = h('p', { class: 'muted' })
  const qty = numberInput({ value: 1, min: 1, required: false })
  const stitched = input({ type: 'checkbox' })
  const discount = numberInput({ value: 0, required: false })
  let size
  const product = () => data.products.find((p) => p.id === Number(item.value))
  const current = () => product().variants.find((v) => v.id === Number(size.value))
  const price = () => {
    const p = product(), v = current()
    const gross = (v.price + (stitched.checked ? p.stitch_price : 0)) * Number(qty.value || 0)
    const off = Math.round(v.price * Number(qty.value || 0) * Number(discount.value || 0) / 100)
    priceText.textContent = `Price ${money(v.price)}${stitched.checked ? ` + stitching ${money(p.stitch_price)}` : ''} · ${v.stock} in stock · discount up to ${p.max_discount}% · this item ${money(gross - off)}`
  }
  const pickItem = () => {
    size = select({ value: product().variants[0]?.id }, product().variants.map((v) => [v.id, `${v.label} · ${money(v.price)}`]))
    size.addEventListener('change', price)
    sizeBox.replaceChildren(field('Size / variant', size))
    photoBox.replaceChildren(thumb(product()))
    discount.value = 0
    price()
  }
  item.addEventListener('change', pickItem)
  for (const el of [qty, stitched, discount]) el.addEventListener('input', price)

  const summary = h('div', { style: 'display:flex;flex-direction:column;gap:6px' })
  const advance = numberInput({ value: 0, required: false })
  const method = select({ value: 'Cash' }, METHODS)
  const due = input({ type: 'date' })
  const grand = () => sum(lines, (l) => l.total)
  const drawSummary = () => {
    const earlier = who.value ? balance(Number(who.value)) : 0
    const after = earlier + grand() - Number(advance.value || 0)
    summary.replaceChildren(total('This bill', money(grand()), true), total('Paid now', money(advance.value)),
      ...(who.value ? [total(earlier < 0 ? 'Advance already held' : 'Earlier remaining', money(Math.abs(earlier))),
        total(after < 0 ? 'Advance left after this bill' : 'Total remaining after this bill', money(Math.abs(after)), true)] : []))
  }
  who.addEventListener('change', drawSummary)
  const drawCart = () => {
    cart.replaceChildren(...lines.map((l) => h('div', { class: 'card mint' }, h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('strong', {}, l.name), h('span', { class: 'muted' }, `${l.label} × ${l.qty} · ${l.stitched ? 'Stitched' : 'Unstitched'}${l.discountPct ? ` · ${l.discountPct}% off` : ''}`)),
      h('div', { class: 'end' }, money(l.total)), button('✕', () => { lines.splice(lines.indexOf(l), 1); drawCart() }, 'danger small')))))
    drawSummary()
  }
  advance.addEventListener('input', drawSummary)

  const add = () => {
    const p = product(), v = current(), n = Number(qty.value), pct = Number(discount.value || 0)
    if (!Number.isInteger(n) || n < 1) throw new Error('Enter the quantity')
    if (!Number.isInteger(pct) || pct < 0 || pct > p.max_discount) throw new Error(`Discount can be 0 to ${p.max_discount}%`)
    const already = sum(lines.filter((l) => l.variantId === v.id), (l) => l.qty)
    if (n + already > v.stock) throw new Error(`Only ${v.stock} in stock`)
    const off = Math.round(v.price * n * pct / 100)
    lines.push({ variantId: v.id, name: p.name, label: v.label, qty: n, stitched: stitched.checked, discountPct: pct, total: (v.price + (stitched.checked ? p.stitch_price : 0)) * n - off })
    qty.value = 1; discount.value = 0; stitched.checked = false
    price(); drawCart()
  }
  pickItem(); drawCart()

  return [top('New sale', 'Prices and totals are filled in for you', '#/'), form(async () => {
    if (!lines.length) throw new Error('Press "Add to bill" first')
    const result = await call('createSale', { requestId, customerId: who.value, advance: Number(advance.value || 0), method: method.value, dueDate: due.value,
      lines: lines.map(({ variantId, qty, stitched, discountPct }) => ({ variantId, qty, stitched, discountPct })) })
    history.replaceState(null, '', `#/sale/${result.id}`)
    await reload()
    toast('Sale saved')
  },
  field('Customer', who), h('h2', {}, 'Add cloth to the bill'),
  h('div', { class: 'row' }, photoBox, h('div', { class: 'grow' }, field('Cloth', item))), sizeBox,
  h('div', { class: 'two' }, field('Quantity', qty), field('Discount (%)', discount)),
  h('label', { class: 'check' }, stitched, 'Stitched by tailor'), priceText, button('Add to bill', add, 'gold'),
  h('h2', {}, 'Bill'), cart, summary,
  h('div', { class: 'two' }, field('Money received now (Rs)', advance), field('Paid by', method)), field('Due date (optional)', due),
  button('Save sale', null, '', 'submit'))]
}

function sale(id) {
  const s = data.sales.find((x) => x.id === Number(id))
  if (!s) return [top('Sale not found', '', '#/')]
  const c = customer(s.customer_id)
  const advance = sum(data.payments.filter((p) => p.sale_id === s.id), (p) => p.amount)
  const state = paidByOrder(salesOf(c.id), paymentsOf(c.id)).get(s.id)
  const old = !s.items.length
  const status = select({ value: s.status }, ['With tailor', 'Ready', 'Delivered'].map((x) => [x, x]))
  status.addEventListener('change', () => act('setStatus', { id: s.id, status: status.value }, 'Status updated').catch((e) => toast(e.message)))
  return [top(old ? 'Previous balance' : `Receipt #${s.id}`, `${c.name} · ${day(s.created_at)}`, '#/'),
    card(old && h('p', { class: 'muted' }, 'Money owed from before this app was used.'), s.items.map((i) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, i.name), h('span', { class: 'muted' }, `${i.label} × ${i.qty} · ${i.stitched ? 'Stitched' : 'Unstitched'}${i.discount ? ` · discount ${money(i.discount)}` : ''}`), h('div', { class: 'muted' }, `Your profit: ${money(i.total - (i.cost + i.tailor_cost) * i.qty)}`)), h('div', { class: 'end' }, money(i.total)))),
      total('Total', money(s.total), true), !old && total('Received with this order', money(advance)), total(old ? 'Paid' : 'Paid on this order', money(state.paid)), total(old ? 'Left to pay' : 'Left on this order', money(state.left)),
      total(`Customer account: ${balanceLabel(balance(c.id))}`, money(Math.abs(balance(c.id)))),
      s.due_date && total('Due date', day(s.due_date))),
    !old && card(field('Order status', status)),
    h('div', { class: 'wrap' }, button('Receipt: send or download', () => openPaper(saleReceipt(accountOf(c), s), { phone: c.phone })), h('a', { class: 'btn ghost', href: `#/customer/${c.id}` }, 'Open account'),
      button(old ? 'Delete this balance' : 'Delete sale', async () => {
        if (confirm(old ? 'Delete this previous balance?' : 'Delete this sale? Stock goes back and its advance is removed.')) await act('deleteSale', { id: s.id }, old ? 'Deleted' : 'Sale deleted', `#/customer/${c.id}`)
      }, 'danger'))]
}

function customers() {
  const view = searchable('Search by name or phone', data.customers,
    (c, q) => `${c.name} ${c.phone}`.toLowerCase().includes(q),
    (c) => h('a', { class: 'card', href: `#/customer/${c.id}` }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, c.name), h('span', { class: 'muted' }, c.phone)),
      h('div', { class: `end ${balance(c.id) < 0 ? 'good' : ''}` }, money(Math.abs(balance(c.id))), h('small', {}, balance(c.id) > 0 ? 'remaining' : balance(c.id) < 0 ? 'advance credit' : 'clear')))),
    'No customers found.')
  return [top('Customers', `${data.customers.length} ${data.customers.length === 1 ? 'account' : 'accounts'}`, null, h('a', { class: 'btn small', href: '#/customer/new' }, '+ Add')), view.search, view.list]
}

function customerForm(id) {
  const old = customer(id)
  const name = input({ required: true, maxlength: 60, value: old?.name || '', autocomplete: 'off' })
  const phone = input({ required: true, maxlength: 25, type: 'tel', value: old?.phone || '', placeholder: '0300 1234567' })
  return [top(old ? 'Edit customer' : 'Add customer', old ? '' : 'Only a name and a number are needed', old ? `#/customer/${old.id}` : '#/customers'),
    form(async () => {
      const result = await call('saveCustomer', { id: old?.id, name: name.value, phone: phone.value })
      history.replaceState(null, '', `#/customer/${result.id}`)
      await reload()
      toast(`Saved. Login name: ${result.username}`)
    }, field('Name', name), field('Phone number', phone),
    !old && h('p', { class: 'muted' }, 'The name becomes the login name and the number becomes the password. The customer can change the password later.'),
    button('Save customer', null, '', 'submit'))]
}

function ledger(id) {
  const c = customer(id)
  if (!c) return [top('Customer not found', '', '#/customers')]
  const mine = salesOf(c.id), paid = paymentsOf(c.id), due = balance(c.id)
  const login = () => `${data.shop}\nYour account login\nName: ${c.username}\n${c.default_password ? 'Password: your phone number (digits only)' : 'Password: the one you chose'}\n${native() || location.hostname !== 'localhost' ? `Website: ${server() || location.origin}` : ''}`
  return [top(c.name, c.phone, '#/customers', h('a', { class: 'btn ghost small', href: `#/edit/${c.id}` }, 'Edit')),
    h('div', { class: 'hero' }, h('span', {}, balanceLabel(due)), h('b', {}, money(Math.abs(due))), h('span', {}, `Total ${money(sum(mine, (s) => s.total))} · Paid ${money(sum(paid, (p) => p.amount))}`)),
    h('div', { class: 'wrap' }, h('a', { class: 'btn', href: `#/pay/${c.id}` }, 'Receive payment'), due < 0 && h('a', { class: 'btn ghost', href: `#/pay/${c.id}/return` }, 'Return money'), h('a', { class: 'btn gold', href: `#/new/${c.id}` }, '+ New sale'), h('a', { class: 'btn ghost', href: `#/old/${c.id}` }, 'Add old balance')),
    (mine.length || paid.length) && h('div', { class: 'wrap' }, button('Statement: send or download', () => openPaper(statementPaper(accountOf(c)), { phone: c.phone }), 'ghost'),
      due > 0 && button('Send reminder', () => remind(c, due), 'ghost')),
    card(h('strong', {}, 'Private web link'), h('p', { class: 'muted' }, 'Opens this account in any browser, with no login. Anyone who has the link can see it, so send it only to this customer.'),
      c.link_token ? h('div', { class: 'wrap' }, button('Share link', () => share(`${data.shop}: your account\n${webLink(c.link_token)}`), 'small'),
        button('New link', async () => { if (confirm('The old link will stop working. Continue?')) await act('setLink', { id: c.id, enabled: true }, 'New link made') }, 'ghost small'),
        button('Turn off', () => act('setLink', { id: c.id, enabled: false }, 'Link turned off'), 'danger small'))
        : h('div', { class: 'wrap' }, button('Make a link', () => act('setLink', { id: c.id, enabled: true }, 'Link ready'), 'small'))),
    card(h('strong', {}, 'App login'), h('p', { class: 'muted' }, `Name: ${c.username} · Password: ${c.default_password ? 'their phone number' : 'changed by the customer'}`),
      h('div', { class: 'wrap' }, button('Share login', () => share(login()), 'small'),
        button('Reset password to phone number', async () => { if (confirm(`Reset the password for ${c.name}?`)) await act('resetPassword', { id: c.id }, 'Password reset') }, 'ghost small'))),
    !mine.length && !paid.length && button('Delete customer', async () => { if (confirm(`Delete ${c.name}?`)) await act('deleteCustomer', { id: c.id }, 'Customer deleted', '#/customers') }, 'danger'),
    h('h2', {}, 'Orders'), mine.length ? h('div', { class: 'grid' }, mine.map(saleRow)) : empty('No orders yet.'),
    h('h2', {}, 'Account statement'), mine.length || paid.length ? card(statement(mine, paid).map((e) => h('div', { class: 'row line' },
      h('div', { class: 'grow' }, h('strong', {}, e.title), h('span', { class: 'muted' }, [day(e.at), e.payment?.method, e.payment?.note].filter(Boolean).join(' · ')),
        e.payment && h('div', { class: 'wrap' }, button('Receipt', () => openPaper(paymentReceipt(accountOf(c), e.payment), { phone: c.phone }), 'ghost small'), button('Delete', async () => { if (confirm(`Delete this entry of ${money(Math.abs(e.payment.amount))}?`)) await act('deletePayment', { id: e.id }, 'Deleted') }, 'danger small'))),
      h('div', { class: `end ${e.change < 0 ? 'good' : ''}` }, `${e.change < 0 ? '−' : '+'} ${money(Math.abs(e.change))}`,
        h('small', {}, e.balance < 0 ? `Credit ${money(-e.balance)}` : `Remaining ${money(e.balance)}`))))) : empty('No orders or payments yet.')]
}

function oldBalance(id) {
  const c = customer(id)
  if (!c) return [top('Customer not found', '', '#/customers')]
  const requestId = newId()
  const amount = numberInput({ min: 1 })
  const due = input({ type: 'date' })
  return [top('Add old balance', c.name, `#/customer/${c.id}`), form(async () => {
    await act('addOldBalance', { requestId, customerId: c.id, amount: Number(amount.value), dueDate: due.value }, 'Old balance added', `#/customer/${c.id}`)
  }, h('p', { class: 'muted' }, 'For money this customer already owed before you started using the app. It is not counted as a new sale.'),
  field('Amount they owe (Rs)', amount), field('Due date (optional)', due), button('Save old balance', null, '', 'submit'))]
}

function payment(id, mode) {
  const c = customer(id)
  if (!c) return [top('Customer not found', '', '#/customers')]
  const refund = mode === 'return'
  const due = balance(c.id)
  const requestId = newId()
  const amount = numberInput({ min: 1, ...(refund && { max: Math.max(1, -due) }) })
  const method = select({ value: 'Cash' }, METHODS)
  const note = input({ maxlength: 120 })
  const after = h('div', { class: 'card mint', 'aria-live': 'polite' })
  const draw = () => {
    const next = refund ? due + Number(amount.value || 0) : due - Number(amount.value || 0)
    after.replaceChildren(total('Now: ' + balanceLabel(due), money(Math.abs(due))), total('After: ' + balanceLabel(next), money(Math.abs(next)), true))
  }
  amount.addEventListener('input', draw)
  draw()
  const all = Math.abs(due)
  return [top(refund ? 'Return money' : 'Receive payment', c.name, `#/customer/${c.id}`), form(async () => {
    const value = Number(amount.value)
    if (!refund && value > Math.max(0, due) && !confirm(`${money(value - Math.max(0, due))} is extra. Keep it as advance credit?`)) return
    await act('addPayment', { requestId, refund, customerId: c.id, amount: value, method: method.value, note: note.value }, refund ? 'Money return saved' : 'Payment saved', `#/customer/${c.id}`)
    const saved = paymentsOf(c.id).reduce((a, b) => (a && a.id > b.id ? a : b), null)
    if (saved) await openPaper(paymentReceipt(accountOf(customer(c.id)), saved), { phone: c.phone })
  }, field('Amount (Rs)', amount),
  (refund || due > 0) && h('div', { class: 'wrap' }, button(`${refund ? 'Whole credit' : 'Full remaining'} ${money(all)}`, () => { amount.value = all; draw() }, 'ghost small')),
  field('Paid by', method), field('Note (optional)', note), after, button(refund ? 'Save returned money' : 'Save payment', null, '', 'submit'))]
}

/** Every customer's bills and payments, oldest first, as a file that opens in Excel. */
function recordsFile() {
  // A leading quote stops a spreadsheet from running typed text as a formula.
  const cell = (v) => `"${String(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
  const rows = [['Customer', 'Phone', 'Date', 'Entry', 'Details', 'Billed', 'Received', 'Balance after']]
  for (const c of data.customers) {
    for (const e of statement(salesOf(c.id), paymentsOf(c.id)).reverse()) {
      const sale = !e.payment && salesOf(c.id).find((s) => s.id === e.id)
      const details = e.payment ? [e.payment.method, e.payment.note].filter(Boolean).join(' · ') : sale.items.map((i) => `${i.name} (${i.label}) × ${i.qty}`).join(', ')
      rows.push([c.name, c.phone, new Date(e.at).toLocaleDateString('en-CA'), e.title, details, e.payment ? '' : e.change, e.payment ? e.payment.amount : '', e.balance])
    }
  }
  return new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' })
}

function reports() {
  const months = [...new Set(goods().map((s) => month(s.created_at)))]
  const items = new Map()
  for (const i of data.sales.flatMap((s) => s.items)) {
    const row = items.get(i.name) || { qty: 0, amount: 0, profit: 0 }
    row.qty += i.qty; row.amount += i.total; row.profit += i.total - (i.cost + i.tailor_cost) * i.qty
    items.set(i.name, row)
  }
  const value = sum(data.products, (p) => sum(p.variants, (v) => v.cost * v.stock))
  return [top('Reports', 'Sales, profit and stock', '#/more'),
    h('div', { class: 'stats' }, stat('All sales', money(sum(goods(), (s) => s.total)), 'mint'), stat('All profit', money(profit(data.sales)), 'lav'),
      stat('All received', money(sum(data.payments, (p) => p.amount)), 'cream'), stat('Stock value (at cost)', money(value), 'rose')),
    button('Download all records (Excel CSV)', () => saveFile(recordsFile(), `records-${new Date().toLocaleDateString('en-CA')}.csv`), 'ghost'),
    h('h2', {}, 'By month'), months.length ? card(months.map((m) => {
      const list = goods().filter((s) => month(s.created_at) === m)
      return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, m), h('span', { class: 'muted' }, `${list.length} ${list.length === 1 ? 'sale' : 'sales'}`)), h('div', { class: 'end' }, money(sum(list, (s) => s.total)), h('small', {}, `profit ${money(profit(list))}`)))
    })) : empty('No sales yet.'),
    h('h2', {}, 'By cloth'), items.size ? card([...items].sort((a, b) => b[1].amount - a[1].amount).map(([name, r]) =>
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, name), h('span', { class: 'muted' }, `${r.qty} sold`)), h('div', { class: 'end' }, money(r.amount), h('small', {}, `profit ${money(r.profit)}`))))) : empty('No sales yet.')]
}

function more() {
  const item = (href, title, sub) => h('a', { class: 'card', href }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, title), h('span', { class: 'muted' }, sub)), h('b', {}, '›')))
  return [top('More'), h('div', { class: 'grid' }, item('#/sales', 'All sales', 'Every bill and its status'), item('#/reports', 'Reports', 'Profit, months and stock'),
    item('#/calc', 'Calculator', 'Your own quick calculator'), item('#/categories', 'Categories', 'Add or remove groups'), item('#/settings', 'Settings', 'Shop details and password'))]
}

function settings() {
  const shop = input({ required: true, maxlength: 80, value: data.shop })
  const phone = input({ type: 'tel', maxlength: 25, value: data.shopPhone })
  const address = input({ maxlength: 140, value: data.shopAddress })
  const username = input({ required: true, maxlength: 60, value: data.username, autocomplete: 'username' })
  const current = input({ type: 'password', required: true, autocomplete: 'current-password' })
  const next = input({ type: 'password', minlength: 8, autocomplete: 'new-password' })
  return [top('Settings', '', '#/more'), form(async () => {
    const result = await call('saveSettings', { shop: shop.value, phone: phone.value, address: address.value, username: username.value, current: current.value, password: next.value })
    signIn(result.token, 'a')
    await reload()
    toast('Settings saved')
  }, field('Shop name', shop), field('Shop phone (printed on receipts)', phone), field('Shop address (printed on receipts)', address), field('Your login name', username), field('Current password (needed to save)', current), field('New password (leave empty to keep)', next), button('Save', null, '', 'submit')),
  button('Sign out', signOut, 'ghost')]
}

let expression = ''
/** Works out + − × ÷ with the usual order, without running any code. */
export function work(text) {
  const tokens = text.match(/\d+\.?\d*|\.\d+|[+\-×÷]/g) || []
  let i = 0
  const value = () => (tokens[i] === '-' ? (i++, -value()) : Number(tokens[i++]))
  const term = () => { let a = value(); while (tokens[i] === '×' || tokens[i] === '÷') a = tokens[i++] === '×' ? a * value() : a / value(); return a }
  let result = term()
  while (i < tokens.length) result = tokens[i++] === '+' ? result + term() : result - term()
  return Number.isFinite(result) ? Math.round(result * 100) / 100 : null
}
function calculator() {
  const typed = h('span', { class: 'muted' }), result = h('b')
  const show = () => { typed.textContent = expression || ' '; const r = work(expression); result.textContent = expression && r !== null ? r.toLocaleString('en-US') : '0' }
  const press = (key) => {
    if (key === 'C') expression = ''
    else if (key === '⌫') expression = expression.slice(0, -1)
    else if (key === '=') { const r = work(expression); expression = r === null ? '' : String(r) }
    else if (expression.length < 40) expression += key
    show()
  }
  const keys = ['C', '⌫', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', '00', '0', '.']
  show()
  return [top('Calculator', 'For your own quick maths', '#/more'), h('div', { class: 'card display' }, typed, result),
    h('div', { class: 'keys' }, keys.map((k) => h('button', { class: k === '=' ? 'eq' : /[C⌫÷×+-]/.test(k) ? 'op' : '', 'aria-label': k === '⌫' ? 'Delete' : k, onclick: () => press(k) }, k)))]
}

export const screens = { '': home, sales, catalog, categories, item: itemForm, new: newSale, sale, customers, edit: customerForm, pay: payment, old: oldBalance, reports, more, calc: calculator, settings,
  customer: (id) => (id === 'new' ? customerForm() : ledger(id)) }
export const narrow = new Set(['item', 'new', 'sale', 'edit', 'pay', 'old', 'calc', 'settings', 'categories', 'customer'])
/** Screens that are safe to redraw when fresh data arrives, because nothing is being typed. */
export const live = new Set(['', 'sales', 'sale', 'reports', 'more', 'customer'])
