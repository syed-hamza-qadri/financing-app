// The shop owner's screens.
import { h, money, day, sum, statement, paidByOrder, orderName, balanceLabel, newId, call, signIn, signOut, toast, share, server, native, top, card, panel, stat, hero, field, input, numberInput, choice, total, pill, empty, button, form, link, icon, ask, picture, preview, shrink } from './core.js'
import { saleReceipt, paymentReceipt, statementPaper, openPaper, whatsapp, saveFile } from './receipts.js'

const METHODS = ['Cash', 'Bank', 'Easypaisa', 'JazzCash'].map((m) => [m, m])
const STATUSES = ['With tailor', 'Ready', 'Delivered']
const paidBy = (value = 'Cash') => choice('Paid by', METHODS, value)
const captioned = (label, control) => h('div', { class: 'field' }, label, control)
let data, reload
let customersById = new Map(), salesBy = new Map(), paymentsBy = new Map()
const byCustomer = (list) => {
  const map = new Map()
  for (const row of list) map.get(row.customer_id)?.push(row) || map.set(row.customer_id, [row])
  return map
}
export function useData(next, refresh) {
  reload = refresh
  if (next === data) return
  data = next
  customersById = new Map(data.customers.map((c) => [c.id, c]))
  salesBy = byCustomer(data.sales)
  paymentsBy = byCustomer(data.payments)
}

const go = (hash) => { location.hash = hash }
const loadPhoto = (productId) => call('photo', { productId })
const thumb = (p) => picture(p.id, p.name, p.photo_version, loadPhoto)
const customer = (id) => customersById.get(Number(id))
const salesOf = (id) => salesBy.get(id) || []
const paymentsOf = (id) => paymentsBy.get(id) || []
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
const months = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const month = (d) => months.format(new Date(d))
const act = async (action, body, message, next) => {
  const result = await call(action, body)
  if (next) history.replaceState(null, '', next)
  await reload()
  if (message) toast(message)
  return result
}
const webLink = (token) => `${server() || location.origin}/#/c/${token}`
const statusPill = (s) => s.items.length > 0 && pill(s.status, s.status === 'Delivered' ? 'grey' : '')

/** One line that works as a list row on a phone and as a table row on a computer. */
const line = (href, ...cells) => h(href ? 'a' : 'div', { class: 'tr', href }, cells)
const cell = (kind, ...content) => h('span', { class: `td ${kind}` }, content)
const table = (kind, headings, body) => h('div', { class: `table ${kind}` }, h('div', { class: 'thead', 'aria-hidden': 'true' }, headings.map(([k, text]) => h('span', { class: `td ${k}` }, text))), body)

/** How a customer stands, in the words and colour used everywhere. */
function standing(id, late) {
  const due = balance(id)
  if (late) return pill('Overdue', 'red')
  return due > 0 ? pill('To collect') : due < 0 ? pill('Advance', 'grey') : pill('Clear', 'grey')
}
const lateBy = (date) => {
  const days = Math.round((new Date(new Date().toLocaleDateString('en-CA')) - new Date(date)) / 86400000)
  return days <= 0 ? 'Due today' : `${days} ${days === 1 ? 'day' : 'days'} late`
}

const ORDER_HEAD = [['c-main', 'Customer'], ['c-date', 'Date'], ['c-status', 'Status'], ['c-num', 'Total']]
const orderTable = (body) => table('orders', ORDER_HEAD, body)
function saleRow(s) {
  const what = s.items.map((i) => `${i.name} × ${i.qty}`).join(', ') || 'Previous balance'
  return line(`#/sale/${s.id}`,
    cell('c-main', h('strong', {}, customer(s.customer_id)?.name), h('small', {}, `${orderName(s)} · ${what}`)),
    cell('c-date', day(s.created_at)), cell('c-status', statusPill(s)), cell('c-num', money(s.total)))
}

/** A new shop is walked through its first three steps. */
function welcome() {
  const step = (n, title, sub, href, done) => h('a', { class: `step ${done ? 'done' : ''}`, href },
    h('span', { class: 'mark' }, done ? '✓' : n), h('span', { class: 'grow' }, h('strong', {}, title), h('small', {}, sub)), icon('next'))
  return [top(data.shop, 'Three small steps and you can make your first sale'),
    card(step(1, 'Add a category', 'For example Lawn', '#/categories', data.categories.length),
      step(2, 'Add your cloth', 'Price, sizes and stock', '#/item/new', data.products.length),
      step(3, 'Add a customer', 'Only a name and a number', '#/customer/new', data.customers.length))]
}

function home() {
  if (!data.sales.length && !data.payments.length && (!data.products.length || !data.customers.length)) return welcome()
  const now = month(Date.now())
  const sales = goods().filter((s) => month(s.created_at) === now)
  const owing = data.customers.filter((c) => balance(c.id) > 0)
  const pending = sum(owing, (c) => balance(c.id))
  const credit = sum(data.customers, (c) => Math.max(0, -balance(c.id)))
  const low = data.products.flatMap((p) => p.variants.filter((v) => v.stock <= 2).map((v) => ({ p, v })))
  const owed = dueOrders()
  const sold = sum(sales, (s) => s.total)
  const received = sum(data.payments.filter((p) => month(p.created_at) === now), (p) => p.amount)
  return [
    top(data.shop, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), null, [button('Refresh', reload, 'plain small'), link('Add cloth', '#/item/new', 'plain small desk'), link('Add customer', '#/customer/new', 'plain small desk')]),
    h('div', { class: 'stats' },
      stat('Money to collect', money(pending), `From ${owing.length} ${owing.length === 1 ? 'customer' : 'customers'}`, 'lead'),
      stat('Sales this month', money(sold), `${sales.length} ${sales.length === 1 ? 'sale' : 'sales'}`),
      stat('Received this month', money(received), 'Cash, bank and wallets'),
      stat('Profit this month', money(profit(sales)), 'After cloth and tailor cost')),
    h('div', { class: 'quick' }, link('New sale', '#/new'), link('Receive payment', '#/customers', 'ghost')),
    h('div', { class: 'columns' },
      h('div', { class: 'stack' },
        panel(owed.length ? `Payments due (${owed.length})` : 'Payments due', owed.length ? h('div', { class: 'list' }, owed.slice(0, 8).map(({ c, s, left }) => h('div', { class: 'item' },
          h('a', { class: 'grow', href: `#/customer/${c.id}` }, h('strong', {}, c.name), h('small', {}, `${orderName(s)} · ${lateBy(s.due_date)}`)),
          h('span', { class: 'amount' }, money(left)), button('Remind', () => remind(c, left, s.due_date), 'ghost small')))) : h('p', { class: 'muted' }, 'Nothing is due today.')),
        (low.length > 0 || credit > 0) && panel('Stock and advance', h('div', { class: 'list' },
          low.slice(0, 8).map(({ p, v }) => h('a', { class: 'item', href: `#/item/${p.id}` }, h('span', { class: 'grow' }, `${p.name} (${v.label})`), pill(`${v.stock} left`, 'red'))),
          credit > 0 && h('div', { class: 'item' }, h('span', { class: 'grow' }, 'Customer advance held'), h('span', { class: 'amount' }, money(credit)))))),
      panel('Recent orders', goods().length ? h('div', { class: 'list' }, goods().slice(0, 7).map((s) => h('a', { class: 'item', href: `#/sale/${s.id}` },
        h('span', { class: 'grow' }, h('strong', {}, customer(s.customer_id)?.name), h('small', {}, `${orderName(s)} · ${day(s.created_at)}`)),
        h('span', { class: 'end' }, h('span', { class: 'amount' }, money(s.total)), statusPill(s))))) : h('p', { class: 'muted' }, 'No sales yet.')))
  ]
}

let orderFilter = ''
function sales() {
  const view = searchable('Search by customer, cloth or number', goods(),
    (s, q) => (!orderFilter || s.status === orderFilter) && `#${s.id} ${customer(s.customer_id)?.name} ${customer(s.customer_id)?.phone} ${s.items.map((i) => i.name).join(' ')} ${s.status}`.toLowerCase().includes(q),
    saleRow, 'No sales found.', orderTable)
  const filter = choice('Show orders', [['', 'All'], ...STATUSES.map((x) => [x, x])], orderFilter)
  filter.addEventListener('change', () => { orderFilter = filter.value; view.show() })
  return [top('Orders', `${goods().length} in total`, '#/more', link('New sale', '#/new', 'small desk')), goods().length ? [h('div', { class: 'filters' }, view.search, filter), view.list] : empty('No sales yet.', link('New sale', '#/new'))]
}

const PAGE = 40
const shownCount = {}
/** Draws a long list a page at a time, so thousands of records stay quick. */
function paged(key, items, draw, list, nothing, wrap = (rows) => rows) {
  const count = shownCount[key] || PAGE
  const more = () => button(`Show more (${items.length - count} left)`, () => { shownCount[key] = count + PAGE; paged(key, items, draw, list, nothing, wrap) }, 'ghost wide')
  list.replaceChildren(...(items.length ? [wrap(items.slice(0, count).map(draw))] : [empty(nothing)]), ...(items.length > count ? [more()] : []))
  return list
}

/** A list that filters as you type, without redrawing the search box. */
const searches = {}
function searchable(placeholder, items, matches, draw, nothing, wrap) {
  const list = h('div', { class: 'results' })
  const search = input({ type: 'search', placeholder, 'aria-label': placeholder, value: searches[placeholder] || '' })
  const show = () => {
    searches[placeholder] = search.value
    paged(placeholder, items.filter((i) => matches(i, search.value.trim().toLowerCase())), draw, list, nothing, wrap)
  }
  search.addEventListener('input', () => { shownCount[placeholder] = PAGE; show() })
  show()
  return { search, list, show }
}

let category = ''
function catalog() {
  if (category && !data.categories.some((c) => c.name === category)) category = ''
  const view = searchable('Search cloth', data.products,
    (p, q) => (!category || p.category === category) && p.name.toLowerCase().includes(q),
    (p) => {
      const stock = sum(p.variants, (v) => v.stock)
      return h('a', { class: 'tile', href: `#/item/${p.id}` }, h('span', { class: 'photo' }, thumb(p)),
        h('span', { class: 'grow' }, h('strong', {}, p.name), h('small', {}, `${p.category} · ${stock} in stock`),
          h('span', { class: 'tags' }, p.variants.map((v) => pill(`${v.label}: ${money(v.price)}`, v.stock <= 2 ? 'red' : 'grey')))),
        h('span', { class: 'amount' }, money(Math.min(...p.variants.map((v) => v.price)))))
    },
    'No cloth here yet.', (rows) => h('div', { class: 'tiles' }, rows))
  const filter = choice('Category', [['', 'All'], ...data.categories.map((c) => [c.name, c.name])], category)
  filter.addEventListener('change', () => { category = filter.value; view.show() })
  return [top('Cloth', `${data.products.length} ${data.products.length === 1 ? 'item' : 'items'}`, null, [link('Categories', '#/categories', 'plain small'), link('Add cloth', '#/item/new', 'small')]),
    h('div', { class: 'filters' }, view.search, filter), view.list]
}

function categories() {
  const name = input({ required: true, maxlength: 40, placeholder: 'For example Lawn' })
  return [top('Categories', 'Groups for your cloth', '#/catalog'),
    form(() => act('addCategory', { name: name.value }, 'Category added'), field('New category', name), button('Add category', null, '', 'submit')),
    data.categories.length ? card(h('div', { class: 'list' }, data.categories.map((c) => h('div', { class: 'item' },
      h('span', { class: 'grow' }, h('strong', {}, c.name), h('small', {}, ((n) => `${n} ${n === 1 ? 'item' : 'items'}`)(data.products.filter((p) => p.category === c.name).length))),
      button('Rename', async () => {
        const next = await ask('Rename category', 'Cloth in it moves to the new name.', { yes: 'Save', value: c.name })
        if (next && next !== c.name) await act('renameCategory', { id: c.id, name: next }, 'Category renamed')
      }, 'ghost small'),
      button('Delete', async () => { if (await ask(`Delete ${c.name}?`, 'Only an empty category can be deleted.', { yes: 'Delete', danger: true })) await act('deleteCategory', { id: c.id }, 'Deleted') }, 'danger small'))))) : empty('Add your first category.')]
}

function itemForm(id) {
  const old = data.products.find((p) => p.id === Number(id))
  const name = input({ required: true, maxlength: 80, value: old?.name || '', placeholder: 'For example Printed lawn 3 piece' })
  const names = [...new Set([...data.categories.map((c) => c.name), old?.category].filter(Boolean))]
  const cat = choice('Category', names.map((n) => [n, n]), old?.category || names[0])
  const discount = numberInput({ value: old?.max_discount ?? 0, max: 100 })
  const stitch = numberInput({ value: old?.stitch_price ?? 0 })
  const tailor = numberInput({ value: old?.tailor_cost ?? 0 })

  const rows = h('div', { class: 'sizes' })
  const sizes = []
  const addSize = (v, added) => {
    const row = {
      id: v?.id, was: v?.stock,
      label: input({ required: true, maxlength: 40, value: v?.label || '', placeholder: 'For example Large or Blue' }),
      cost: numberInput({ value: v?.cost ?? '' }), price: numberInput({ value: v?.price ?? '' }), stock: numberInput({ value: v?.stock ?? '' })
    }
    const margin = h('p', { class: 'muted' })
    const update = () => { margin.textContent = row.price.value && row.cost.value ? `Profit per piece: ${money(row.price.value - row.cost.value)}` : '' }
    row.cost.addEventListener('input', update); row.price.addEventListener('input', update); update()
    const box = h('div', { class: `size ${added ? 'enter' : ''}` }, field('Size / variant', row.label),
      h('div', { class: 'two' }, field('Cost price (Rs)', row.cost), field('Sale price (Rs)', row.price)),
      field('Stock (pieces)', row.stock), margin, button('Remove size', () => {
        if (sizes.length === 1) throw new Error('Keep at least one size')
        sizes.splice(sizes.indexOf(row), 1); box.classList.add('leaving'); setTimeout(() => box.remove(), 160)
      }, 'danger small'))
    sizes.push(row); rows.append(box)
  }
  ;(old?.variants.length ? old.variants : [null]).forEach((v) => addSize(v))

  let photo // undefined = unchanged, null = remove
  const none = () => h('span', { class: 'swatch blank large', 'aria-hidden': 'true' }, icon('camera'))
  const shown = h('div', { class: 'shown' }, old?.photo_version ? thumb(old) : none())
  const pick = (capture) => {
    const file = input({ type: 'file', accept: 'image/*', capture, style: 'display:none', 'aria-hidden': 'true' })
    file.addEventListener('change', async () => {
      if (!file.files[0]) return
      try {
        photo = await shrink(file.files[0])
        const src = photo
        shown.replaceChildren(h('img', { class: 'swatch fresh', src, alt: 'Selected picture', onclick: () => preview(src, name.value || 'Cloth') }))
      } catch { toast('This picture could not be read') }
    })
    return file
  }
  const camera = pick('environment'), gallery = pick()

  return [top(old ? 'Cloth details' : 'Add cloth', 'These prices fill in by themselves on every sale', '#/catalog'),
    !names.length ? empty('First add a category.', link('Add category', '#/categories')) : bare(form(async () => {
      await act('saveProduct', {
        id: old?.id, name: name.value, category: cat.value, maxDiscount: discount.value, stitchPrice: stitch.value, tailorCost: tailor.value, photo,
        variants: sizes.map((s) => ({ id: s.id, label: s.label.value, cost: s.cost.value, price: s.price.value, stock: s.stock.value, was: s.was }))
      }, 'Saved', '#/catalog')
    },
    h('div', { class: 'cloth' },
      h('section', { class: 'card picture' }, h('h2', {}, 'Picture (optional)'), shown,
        h('div', { class: 'wrap' }, button('Take photo', () => camera.click(), 'ghost small'), button('From gallery', () => gallery.click(), 'ghost small'),
          button('Remove', () => { photo = null; shown.replaceChildren(none()) }, 'plain small'), camera, gallery)),
      h('div', { class: 'stack' },
        panel('Details', field('Name', name), captioned('Category', cat)),
        panel('Sizes and prices', rows, button('Add another size', () => addSize(undefined, true), 'ghost')),
        panel('Discount and stitching', field('Maximum discount allowed (%)', discount),
          h('div', { class: 'two' }, field('Stitching charge (Rs)', stitch), field('You pay the tailor (Rs)', tailor))))),
    h('div', { class: 'submit' }, old && button('Delete cloth', async () => {
      if (await ask(`Delete ${old.name}?`, 'Old sales stay in your records.', { yes: 'Delete', danger: true })) await act('deleteProduct', { id: old.id }, 'Deleted', '#/catalog')
    }, 'danger'), button('Save cloth', null, '', 'submit'))))]
}

/** A form whose parts are cards themselves. */
const bare = (el) => { el.className = 'bare'; return el }

const lineTotal = (l) => (l.price + (l.stitched ? l.stitchPrice : 0)) * l.qty - Math.round((l.price * l.qty * l.discountPct) / 100)
const findSize = (variantId) => {
  for (const p of data.products) {
    const v = p.variants.find((x) => x.id === variantId)
    if (v) return { p, v }
  }
  return {}
}

/** Makes a new bill, or corrects the one passed in. Every line on the bill can be changed in place. */
function billForm(customerId, editing) {
  const requestId = newId()
  const before = editing?.items || []
  const lines = before.map((i) => {
    const { p } = findSize(i.variant_id)
    return { itemId: i.id, variantId: i.variant_id, name: i.name, label: i.label, qty: i.qty, stitched: i.stitched, discountPct: i.discount_pct, price: i.price,
      stitchPrice: i.stitched ? i.stitch_price : p?.stitch_price || 0, maxDiscount: Math.max(p?.max_discount || 0, i.discount_pct) }
  })
  /** Pieces that can be on this bill: what is on the shelf, plus what this order already holds. */
  const available = (variantId) => (findSize(variantId).v?.stock || 0) + sum(before.filter((i) => i.variant_id === variantId), (i) => i.qty)

  // ---- who is buying ----
  const find = input({ type: 'search', placeholder: 'Type a name or number', autocomplete: 'off', 'aria-label': 'Find customer' })
  const who = choice('Customer', [], '', 'people')
  let chosen = customerId ? Number(customerId) : 0
  const fillWho = () => {
    const q = find.value.trim().toLowerCase()
    const found = data.customers.filter((c) => `${c.name} ${c.phone}`.toLowerCase().includes(q))
    if (q && found.length === 1) chosen = found[0].id
    const list = found.slice(0, 30)
    if (chosen && !q && !list.some((c) => c.id === chosen)) list.unshift(customer(chosen))
    who.fill(list.map((c) => [c.id, [h('strong', {}, c.name), h('small', {}, `${c.phone}${balance(c.id) ? ` · ${money(Math.abs(balance(c.id)))} ${balance(c.id) > 0 ? 'to pay' : 'advance'}` : ''}`)]]), chosen)
  }
  const stay = (e) => { if (e.key === 'Enter') e.preventDefault() }
  find.addEventListener('keydown', stay)
  find.addEventListener('input', () => { fillWho(); drawSummary() })
  who.addEventListener('change', () => { chosen = Number(who.value); drawSummary(); goSteps() })

  // ---- cloth ----
  const cart = h('div', { class: 'cart' })
  const hasCloth = data.products.length > 0
  const item = choice('Cloth', [], '', 'cloths')
  const findCloth = input({ type: 'search', placeholder: 'Search cloth', 'aria-label': 'Search cloth' })
  let picked = data.products[0]?.id
  const clothLabel = (p) => [thumb(p), h('span', { class: 'grow' }, h('strong', {}, p.name), h('small', {}, `${money(Math.min(...p.variants.map((v) => v.price)))} · ${sum(p.variants, (v) => v.stock)} in stock`))]
  const fillCloth = () => {
    const q = findCloth.value.trim().toLowerCase()
    item.fill(data.products.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q)).slice(0, 40).map((p) => [p.id, clothLabel(p)]), picked)
  }
  const size = choice('Size', [], '')
  const stitched = choice('Stitching', [['no', 'Not stitched'], ['yes', 'Stitched by tailor']], 'no')
  const priceText = h('p', { class: 'muted', 'aria-live': 'polite' })
  const qty = numberInput({ value: 1, min: 1, required: false })
  const discount = numberInput({ value: 0, required: false })
  const sewn = () => stitched.value === 'yes'
  const product = () => data.products.find((p) => p.id === Number(picked))
  const current = () => product().variants.find((v) => v.id === Number(size.value))
  const price = () => {
    const p = product(), v = current()
    const one = { price: v.price, stitchPrice: p.stitch_price, stitched: sewn(), qty: Number(qty.value || 0), discountPct: Number(discount.value || 0) }
    priceText.textContent = `Price ${money(v.price)}${sewn() ? ` + stitching ${money(p.stitch_price)}` : ''} · ${v.stock} in stock · discount up to ${p.max_discount}% · this item ${money(lineTotal(one))}`
  }
  const pickItem = () => {
    size.fill(product().variants.map((v) => [v.id, `${v.label} · ${money(v.price)}`]), product().variants[0]?.id)
    discount.value = 0
    price()
  }
  item.addEventListener('change', () => { picked = Number(item.value); pickItem() })
  findCloth.addEventListener('input', fillCloth)
  findCloth.addEventListener('keydown', stay)
  for (const el of [size, stitched]) el.addEventListener('change', price)
  for (const el of [qty, discount]) el.addEventListener('input', price)

  // ---- money ----
  const summary = h('div', { class: 'summary', 'aria-live': 'polite' })
  const advance = numberInput({ value: 0, required: false })
  const method = paidBy()
  const due = input({ type: 'date', value: editing?.due_date || '' })
  const grand = () => sum(lines, lineTotal)
  const foot = h('b')
  function drawSummary() {
    const id = editing ? editing.customer_id : chosen
    const earlier = id ? balance(id) - (editing?.total || 0) : 0
    const paid = editing ? 0 : Number(advance.value || 0)
    const after = earlier + grand() - paid
    foot.textContent = money(grand())
    summary.replaceChildren(total('This bill', money(grand()), true), ...(editing ? [] : [total('Paid now', money(paid))]),
      ...(id ? [total(earlier < 0 ? 'Advance already held' : editing ? 'Other balance' : 'Earlier remaining', money(Math.abs(earlier))),
        total(after < 0 ? 'Advance left after this bill' : 'Total remaining after this bill', money(Math.abs(after)), true)] : []))
  }

  const lineCard = (l, fresh) => {
    const amount = h('span', { class: 'amount' }, money(lineTotal(l)))
    const count = numberInput({ value: l.qty, min: 1, required: false })
    const off = numberInput({ value: l.discountPct, max: l.maxDiscount, required: false })
    const sew = h('input', { type: 'checkbox' })
    sew.checked = l.stitched
    const change = () => {
      l.qty = Number(count.value || 0); l.discountPct = Number(off.value || 0); l.stitched = sew.checked
      amount.textContent = money(lineTotal(l))
      drawSummary()
    }
    for (const el of [count, off, sew]) el.addEventListener('input', change)
    const box = h('div', { class: `line ${fresh ? 'enter' : ''}` },
      h('div', { class: 'item' }, h('span', { class: 'grow' }, h('strong', {}, l.name), h('small', {}, `${l.label} · ${money(l.price)} each`)), amount,
        h('button', { type: 'button', class: 'back remove', 'aria-label': `Remove ${l.name}`, onclick: () => {
          lines.splice(lines.indexOf(l), 1); box.classList.add('leaving'); drawSummary(); setTimeout(() => { box.remove(); if (!lines.length) drawCart() }, 160)
        } }, icon('close'))),
      h('div', { class: 'two' }, field('Pieces', count), field('Discount %', off)),
      h('label', { class: 'check' }, sew, l.stitchPrice ? `Stitched (+ ${money(l.stitchPrice)} each)` : 'Stitched by tailor'))
    return box
  }
  function drawCart(added) {
    cart.replaceChildren(...(lines.length ? lines.map((l, i) => lineCard(l, added && i === lines.length - 1)) : [h('p', { class: 'muted' }, 'Nothing on the bill yet.')]))
    drawSummary()
  }
  advance.addEventListener('input', drawSummary)

  /** Says what is wrong with the bill, in words, before it is sent. */
  const check = () => {
    for (const l of lines) {
      if (!Number.isInteger(l.qty) || l.qty < 1) throw new Error(`${l.name}: enter the number of pieces`)
      if (!Number.isInteger(l.discountPct) || l.discountPct < 0 || l.discountPct > l.maxDiscount) throw new Error(`${l.name}: discount can be 0 to ${l.maxDiscount}%`)
      const most = available(l.variantId)
      if (sum(lines.filter((x) => x.variantId === l.variantId), (x) => x.qty) > most) throw new Error(`${l.name} (${l.label}): only ${most} in stock`)
    }
  }
  const add = () => {
    const p = product(), v = current(), n = Number(qty.value), pct = Number(discount.value || 0)
    if (!Number.isInteger(n) || n < 1) throw new Error('Enter the quantity')
    if (!Number.isInteger(pct) || pct < 0 || pct > p.max_discount) throw new Error(`Discount can be 0 to ${p.max_discount}%`)
    const most = available(v.id)
    if (n + sum(lines.filter((l) => l.variantId === v.id), (l) => l.qty) > most) throw new Error(`Only ${most} in stock`)
    lines.push({ variantId: v.id, name: p.name, label: v.label, qty: n, stitched: sewn(), discountPct: pct, price: v.price, stitchPrice: p.stitch_price, maxDiscount: p.max_discount })
    qty.value = 1; discount.value = 0; stitched.value = 'no'
    price(); drawCart(true)
  }

  const wanted = () => lines.map(({ itemId, variantId, qty, stitched, discountPct }) => ({ itemId, variantId, qty, stitched, discountPct }))
  const save = async () => {
    // On a phone, pressing Enter on an early step moves on; it never saves a bill that has not been seen.
    if (!editing && step < 3 && !window.matchMedia('(min-width: 900px)').matches) return goSteps(step + 1)
    if (!lines.length) throw new Error(editing ? 'Keep at least one cloth, or delete the sale' : 'Press "Add to bill" first')
    check()
    if (editing) return act('updateSale', { id: editing.id, dueDate: due.value, lines: wanted() }, 'Order updated', `#/sale/${editing.id}`)
    if (!chosen) throw new Error('Choose the customer first')
    const result = await call('createSale', { requestId, customerId: chosen, advance: Number(advance.value || 0), method: method.value, dueDate: due.value, lines: wanted() })
    history.replaceState(null, '', `#/sale/${result.id}`)
    await reload()
    toast('Sale saved')
  }

  if (hasCloth) { fillCloth(); pickItem() }
  if (!editing) fillWho()
  drawCart()

  // On a phone the bill is made in three steps. On a computer everything is on one screen.
  const picker = hasCloth && h('section', { class: 'card picker', 'data-step': '2' }, h('h2', {}, editing ? 'Add more cloth' : 'Cloth'),
    data.products.length > 4 && findCloth, item, size, stitched,
    h('div', { class: 'two' }, field('Quantity', qty), field('Discount (%)', discount)), priceText, button('Add to bill', add, 'ghost'))
  const bill = h('section', { class: 'card bill', 'data-step': '2 3' }, h('h2', {}, editing ? 'On this order' : 'Bill'),
    editing && h('p', { class: 'muted' }, 'Items already on the order keep the price they were sold at. To correct money received, edit that payment in the customer account.'), cart)
  const pay = h('section', { class: 'card pay', 'data-step': '3' }, h('h2', {}, editing ? 'New total' : 'Payment'), summary,
    !editing && [field('Money received now (Rs)', advance), captioned('Paid by', method)], field('Due date (optional)', due),
    button(editing ? 'Save changes' : 'Save sale', null, 'wide', 'submit'))
  const buyer = !editing && h('section', { class: 'card buyer', 'data-step': '1' }, h('h2', {}, 'Who is buying?'), data.customers.length > 6 && find, who, link('New customer', '#/customer/new', 'ghost'))

  const body = bare(form(save, h('div', { class: editing ? 'sale editing' : 'sale' }, h('div', { class: 'stack' }, buyer, picker), h('div', { class: 'stack' }, bill, pay))))

  let step = chosen ? 2 : 1
  const STEPS = ['Customer', 'Cloth', 'Payment']
  const tabs = h('ol', { class: 'steps' }, STEPS.map((label, i) => h('li', {}, h('button', { type: 'button', onclick: () => goSteps(i + 1) }, `${i + 1}. ${label}`))))
  const back = button('Back', () => goSteps(step - 1), 'plain')
  const next = button('Next', () => goSteps(step + 1))
  const stepBar = h('div', { class: 'stepbar' }, h('div', { class: 'total big' }, h('span', {}, 'Bill total'), foot), h('div', { class: 'two' }, back, next))
  function goSteps(to) {
    if (editing) return
    if (to !== undefined) {
      if (to > 1 && !chosen) { toast('Choose the customer first'); to = 1 }
      if (to > 2 && !lines.length) { toast('Press "Add to bill" first'); to = 2 }
      step = Math.max(1, Math.min(3, to))
      window.scrollTo({ top: 0 })
    } else step = 2
    body.dataset.on = step
    tabs.querySelectorAll('li').forEach((li, i) => { li.className = i + 1 === step ? 'on' : i + 1 < step ? 'done' : '' })
    back.style.visibility = step === 1 ? 'hidden' : 'visible'
    stepBar.classList.toggle('last', step === 3)
  }
  if (!editing) goSteps(step)

  return [top(editing ? `Edit order #${editing.id}` : 'New sale', editing ? customer(editing.customer_id).name : 'Prices and totals are filled in for you', editing ? `#/sale/${editing.id}` : '#/'),
    !editing && tabs, body, !editing && stepBar]
}

function newSale(customerId) {
  if (!data.customers.length || !data.products.length) {
    return [top('New sale', '', '#/'), empty('Add at least one cloth item and one customer first.', link('Add cloth', '#/item/new'), link('Add customer', '#/customer/new', 'ghost'))]
  }
  return billForm(customerId)
}

function editSale(id) {
  const s = data.sales.find((x) => x.id === Number(id))
  if (!s) return [top('Sale not found', '', '#/')]
  if (s.items.length) return billForm(s.customer_id, s)
  const amount = numberInput({ min: 1, value: s.total })
  const due = input({ type: 'date', value: s.due_date })
  return [top('Edit previous balance', customer(s.customer_id).name, `#/sale/${s.id}`), form(async () => {
    await act('updateOldBalance', { id: s.id, amount: Number(amount.value), dueDate: due.value }, 'Saved', `#/sale/${s.id}`)
  }, field('Amount they owed (Rs)', amount), field('Due date (optional)', due), button('Save changes', null, '', 'submit'))]
}

const removeEntry = async (p, next) => {
  if (await ask('Delete this entry?', `${money(Math.abs(p.amount))} will be taken off the account.`, { yes: 'Delete', danger: true })) await act('deletePayment', { id: p.id }, 'Deleted', next)
}

/** Corrects a payment, or a money return, that was typed wrongly. */
function editEntry(id) {
  const p = data.payments.find((x) => x.id === Number(id))
  if (!p) return [top('Entry not found', '', '#/customers')]
  const c = customer(p.customer_id)
  const was = new Date(p.created_at).toLocaleDateString('en-CA')
  const amount = numberInput({ min: 1, value: Math.abs(p.amount) })
  const method = paidBy(p.method)
  const note = input({ maxlength: 120, value: p.note })
  const date = input({ type: 'date', required: true, value: was, max: new Date().toLocaleDateString('en-CA') })
  return [top(p.amount < 0 ? 'Edit money returned' : 'Edit payment', c.name, `#/customer/${c.id}`), form(async () => {
    await act('updatePayment', { id: p.id, amount: Number(amount.value), method: method.value, note: note.value, date: date.value === was ? '' : date.value }, 'Saved', `#/customer/${c.id}`)
  }, field('Amount (Rs)', amount), field('Date', date), captioned('Paid by', method), field('Note (optional)', note),
  h('div', { class: 'two' }, button('Send receipt', () => openPaper(paymentReceipt(accountOf(c), p), { phone: c.phone }), 'plain'), button('Delete', () => removeEntry(p, `#/customer/${c.id}`), 'danger')),
  button('Save changes', null, '', 'submit'))]
}

function sale(id) {
  const s = data.sales.find((x) => x.id === Number(id))
  if (!s) return [top('Sale not found', '', '#/')]
  const c = customer(s.customer_id)
  const advance = sum(data.payments.filter((p) => p.sale_id === s.id), (p) => p.amount)
  const state = paidByOrder(salesOf(c.id), paymentsOf(c.id)).get(s.id)
  const old = !s.items.length
  const status = choice('Order status', STATUSES.map((x) => [x, x]), s.status)
  status.addEventListener('change', () => act('setStatus', { id: s.id, status: status.value }, 'Status updated').catch((e) => { status.value = s.status; toast(e.message) }))
  return [top(old ? 'Previous balance' : `Order #${s.id}`, `${c.name} · ${day(s.created_at)}`, `#/customer/${c.id}`, link('Open account', `#/customer/${c.id}`, 'plain small')),
    h('div', { class: 'columns order' },
      h('div', { class: 'stack' },
        old ? card(h('p', { class: 'muted' }, 'Money owed from before this app was used.'))
          : panel('Items', h('div', { class: 'list' }, s.items.map((i) => h('div', { class: 'item' }, h('span', { class: 'grow' }, h('strong', {}, i.name),
            h('small', {}, `${i.label} × ${i.qty} · ${i.stitched ? 'Stitched' : 'Unstitched'}${i.discount ? ` · discount ${money(i.discount)}` : ''}`),
            h('small', {}, `Your profit: ${money(i.total - (i.cost + i.tailor_cost) * i.qty)}`)), h('span', { class: 'amount' }, money(i.total)))))),
        !old && panel('Order status', status)),
      h('div', { class: 'stack' },
        panel('Payment', total('Total', money(s.total), true), !old && total('Received with this order', money(advance)), total(old ? 'Paid' : 'Paid on this order', money(state.paid)), total(old ? 'Left to pay' : 'Left on this order', money(state.left), true),
          total(`Customer account: ${balanceLabel(balance(c.id))}`, money(Math.abs(balance(c.id)))),
          s.due_date && total('Due date', day(s.due_date)),
          button('Send receipt', () => openPaper(saleReceipt(accountOf(c), s), { phone: c.phone })),
          h('div', { class: 'two' }, link(old ? 'Edit balance' : 'Edit order', `#/editsale/${s.id}`, 'plain'),
            button(old ? 'Delete balance' : 'Delete sale', async () => {
              if (await ask(old ? 'Delete this previous balance?' : 'Delete this sale?', old ? 'It is taken off the account.' : 'Stock goes back and its advance is removed.', { yes: 'Delete', danger: true })) await act('deleteSale', { id: s.id }, old ? 'Deleted' : 'Sale deleted', `#/customer/${c.id}`)
            }, 'danger')))))]
}

let customerFilter = ''
function customers() {
  const late = new Set(dueOrders().map((d) => d.c.id))
  const count = new Map(data.customers.map((c) => [c.id, salesOf(c.id).filter((s) => s.items.length).length]))
  const view = searchable('Search by name or phone', data.customers,
    (c, q) => (!customerFilter || (customerFilter === 'owing' ? balance(c.id) > 0 : balance(c.id) < 0)) && `${c.name} ${c.phone}`.toLowerCase().includes(q),
    (c) => {
      const due = balance(c.id)
      return line(`#/customer/${c.id}`,
        cell('c-main', h('strong', {}, c.name), h('small', {}, c.phone)), cell('c-phone', c.phone), cell('c-count', count.get(c.id)),
        cell('c-num', money(Math.abs(due)), h('small', {}, late.has(c.id) ? 'overdue' : due > 0 ? 'remaining' : due < 0 ? 'advance credit' : 'clear')),
        cell('c-status', standing(c.id, late.has(c.id))))
    },
    'No customers found.', (rows) => table('people', [['c-main', 'Customer'], ['c-phone', 'Phone'], ['c-count', 'Orders'], ['c-num', 'Balance'], ['c-status', 'Status']], rows))
  const filter = choice('Show customers', [['', 'All'], ['owing', 'To collect'], ['advance', 'Advance']], customerFilter)
  filter.addEventListener('change', () => { customerFilter = filter.value; view.show() })
  return [top('Customers', `${data.customers.length} ${data.customers.length === 1 ? 'account' : 'accounts'}`, null, link('Add customer', '#/customer/new', 'small')),
    data.customers.length ? [h('div', { class: 'filters' }, view.search, filter), view.list] : empty('No customers yet.', link('Add customer', '#/customer/new'))]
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

const tabFor = {}
function ledger(id) {
  const c = customer(id)
  if (!c) return [top('Customer not found', '', '#/customers')]
  const mine = salesOf(c.id), paid = paymentsOf(c.id), due = balance(c.id)
  const nextDue = mine.map((s) => s.due_date).filter((d) => d && d >= new Date().toLocaleDateString('en-CA')).sort()[0]
  const late = dueOrders().find((d) => d.c.id === c.id)
  const paper = () => openPaper(statementPaper(accountOf(c)), { phone: c.phone })

  const views = h('div', { class: 'views', 'data-tab': tabFor[c.id] || 'orders' },
    h('section', { class: 'card v-orders' }, h('h2', {}, 'Orders'), mine.length ? paged(`orders${c.id}`, mine,
      (s) => h('a', { class: 'item', href: `#/sale/${s.id}` },
        h('span', { class: 'grow' }, h('strong', {}, orderName(s)), h('small', {}, `${day(s.created_at)} · ${s.items.map((i) => `${i.name} × ${i.qty}`).join(', ') || 'from before the app'}`)),
        h('span', { class: 'end' }, h('span', { class: 'amount' }, money(s.total)), statusPill(s))),
      h('div'), 'No orders yet.', (rows) => h('div', { class: 'list' }, rows)) : h('p', { class: 'muted' }, 'No orders yet.')),
    h('section', { class: 'card v-payments' }, h('h2', {}, 'Payments'), paid.length ? paged(`payments${c.id}`, paid,
      (e) => h('div', { class: 'item' },
        h('span', { class: 'grow' }, h('strong', {}, `${money(Math.abs(e.amount))} ${e.amount < 0 ? 'returned' : 'received'}`), h('small', {}, [day(e.created_at), e.method, e.note].filter(Boolean).join(' · '))),
        button('Receipt', () => openPaper(paymentReceipt(accountOf(c), e), { phone: c.phone }), 'plain small'), link('Edit', `#/entry/${e.id}`, 'ghost small')),
      h('div'), 'No payments yet.', (rows) => h('div', { class: 'list' }, rows)) : h('p', { class: 'muted' }, 'No payments yet.'),
    due < 0 && link('Return money to customer', `#/pay/${c.id}/return`, 'ghost wide')),
    h('section', { class: 'card v-statement' }, h('h2', {}, 'Account statement'), mine.length || paid.length ? [paged(`statement${c.id}`, statement(mine, paid),
      (e) => h('a', { class: 'item', href: e.payment ? `#/entry/${e.id}` : `#/sale/${e.id}` },
        h('span', { class: 'grow' }, h('strong', {}, e.title), h('small', {}, [day(e.at), e.payment?.method].filter(Boolean).join(' · '))),
        h('span', { class: 'end' }, h('span', { class: `amount ${e.change < 0 ? 'good' : ''}` }, `${e.change < 0 ? '−' : '+'} ${money(Math.abs(e.change))}`),
          h('small', {}, e.balance < 0 ? `Credit ${money(-e.balance)}` : `Remaining ${money(e.balance)}`))),
      h('div'), '', (rows) => h('div', { class: 'list' }, rows)), button('Statement: send or download', paper, 'ghost wide')] : h('p', { class: 'muted' }, 'No orders or payments yet.')))
  const tabs = choice('Show', [['orders', 'Orders'], ['payments', 'Payments'], ['statement', 'Statement']], tabFor[c.id] || 'orders', 'tabs')
  tabs.addEventListener('change', () => { tabFor[c.id] = tabs.value; views.dataset.tab = tabs.value })

  return [top(c.name, c.phone, '#/customers', [due > 0 && button('Send reminder', () => remind(c, due, late?.s.due_date), 'plain small'), link('Account options', `#/options/${c.id}`, 'ghost small')]),
    hero(balanceLabel(due), money(Math.abs(due)), late ? `${money(late.left)} · ${lateBy(late.s.due_date).toLowerCase()}` : nextDue ? `Next due ${day(nextDue)}` : `Total ${money(sum(mine, (s) => s.total))} · Paid ${money(sum(paid, (p) => p.amount))}`,
      link('Receive payment', `#/pay/${c.id}`, 'light'), link('New sale', `#/new/${c.id}`, 'outline')),
    tabs, views]
}

/** The things done now and then: the private link, the login, and the customer's details. */
function options(id) {
  const c = customer(id)
  if (!c) return [top('Customer not found', '', '#/customers')]
  const used = salesOf(c.id).length || paymentsOf(c.id).length
  const login = () => `${data.shop}\nYour account login\nName: ${c.username}\n${c.default_password ? 'Password: your phone number (digits only)' : 'Password: the one you chose'}\n${native() || location.hostname !== 'localhost' ? `Website: ${server() || location.origin}` : ''}`
  return [top('Account options', c.name, `#/customer/${c.id}`), card(
    h('h2', {}, 'Private web link'), h('p', { class: 'muted' }, 'Opens this account in any browser, with no login. Anyone who has the link can see it, so send it only to this customer.'),
    c.link_token ? [button('Share link', () => share(`${data.shop}: your account\n${webLink(c.link_token)}`)),
      h('div', { class: 'two' }, button('New link', async () => { if (await ask('Make a new link?', 'The old link will stop working.', { yes: 'New link' })) await act('setLink', { id: c.id, enabled: true }, 'New link made') }, 'plain'),
        button('Turn off', () => act('setLink', { id: c.id, enabled: false }, 'Link turned off'), 'plain'))]
      : button('Make a link', () => act('setLink', { id: c.id, enabled: true }, 'Link ready')),
    h('h2', {}, 'App login'), total('Name', c.username), total('Password', c.default_password ? 'Their phone number' : 'Changed by the customer'),
    h('div', { class: 'two' }, button('Share login', () => share(login()), 'ghost'),
      button('Reset password', async () => { if (await ask('Reset password?', `${c.name} will sign in with the phone number again.`, { yes: 'Reset' })) await act('resetPassword', { id: c.id }, 'Password reset') }, 'plain')),
    h('h2', {}, 'Details'),
    h('div', { class: 'two' }, link('Edit name or number', `#/edit/${c.id}`, 'plain'), link('Add old balance', `#/old/${c.id}`, 'plain')),
    !used && button('Delete customer', async () => { if (await ask(`Delete ${c.name}?`, 'This cannot be undone.', { yes: 'Delete', danger: true })) await act('deleteCustomer', { id: c.id }, 'Customer deleted', '#/customers') }, 'danger'))]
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
  const method = paidBy()
  const note = input({ maxlength: 120 })
  const after = h('div', { class: 'summary', 'aria-live': 'polite' })
  const draw = () => {
    const next = refund ? due + Number(amount.value || 0) : due - Number(amount.value || 0)
    after.replaceChildren(total('Now: ' + balanceLabel(due), money(Math.abs(due))), total('After: ' + balanceLabel(next), money(Math.abs(next)), true))
  }
  amount.addEventListener('input', draw)
  draw()
  const all = Math.abs(due)
  const use = (value) => () => { amount.value = value; draw() }
  return [top(refund ? 'Return money' : 'Receive payment', c.name, `#/customer/${c.id}`), form(async () => {
    const value = Number(amount.value)
    if (!refund && value > Math.max(0, due) && !await ask(`${money(value - Math.max(0, due))} is extra`, 'Keep it as advance credit for the next order?', { yes: 'Keep as advance', no: 'No' })) return
    await act('addPayment', { requestId, refund, customerId: c.id, amount: value, method: method.value, note: note.value }, refund ? 'Money return saved' : 'Payment saved', `#/customer/${c.id}`)
    const saved = paymentsOf(c.id).reduce((a, b) => (a && a.id > b.id ? a : b), null)
    if (saved) await openPaper(paymentReceipt(accountOf(customer(c.id)), saved), { phone: c.phone })
  }, field('Amount (Rs)', amount),
  (refund || due > 0) && h('div', { class: 'wrap' }, button(`${refund ? 'Whole credit' : 'Full remaining'} ${money(all)}`, use(all), 'plain small'), !refund && due > 1 && button(`Half ${money(Math.round(due / 2))}`, use(Math.round(due / 2)), 'plain small')),
  captioned('Paid by', method), field('Note (optional)', note), after, button(refund ? 'Save returned money' : 'Save payment', null, '', 'submit'))]
}

/** Every customer's bills and payments, oldest first, as a file that opens in Excel. */
function recordsFile() {
  // A leading quote stops a spreadsheet from running typed text as a formula.
  const cell = (v) => `"${String(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
  const rows = [['Customer', 'Phone', 'Date', 'Entry', 'Details', 'Billed', 'Received', 'Balance after']]
  for (const c of data.customers) {
    const bills = new Map(salesOf(c.id).map((s) => [s.id, s]))
    for (const e of statement(salesOf(c.id), paymentsOf(c.id)).reverse()) {
      const sale = !e.payment && bills.get(e.id)
      const details = e.payment ? [e.payment.method, e.payment.note].filter(Boolean).join(' · ') : sale.items.map((i) => `${i.name} (${i.label}) × ${i.qty}`).join(', ')
      rows.push([c.name, c.phone, new Date(e.at).toLocaleDateString('en-CA'), e.title, details, e.payment ? '' : e.change, e.payment ? e.payment.amount : '', e.balance])
    }
  }
  return new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' })
}

let period = 'month'
const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short' })
const brief = (n) => (n >= 1000000 ? `${Math.round(n / 100000) / 10}m` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
function reports() {
  const byMonth = new Map()
  for (const s of goods()) {
    const m = month(s.created_at)
    byMonth.get(m)?.push(s) || byMonth.set(m, [s])
  }
  const now = month(Date.now())
  const value = sum(data.products, (p) => sum(p.variants, (v) => v.cost * v.stock))
  const figures = h('div', { class: 'stats' }), best = h('div')
  const draw = () => {
    const within = (at) => period === 'all' || month(at) === now
    const list = goods().filter((s) => within(s.created_at))
    figures.replaceChildren(stat('Sales', money(sum(list, (s) => s.total)), `${list.length} ${list.length === 1 ? 'sale' : 'sales'}`, 'lead'),
      stat('Money received', money(sum(data.payments.filter((p) => within(p.created_at)), (p) => p.amount))),
      stat('Profit', money(profit(list))),
      stat('Money to collect', money(sum(data.customers, (c) => Math.max(0, balance(c.id))))))
    const items = new Map()
    for (const i of list.flatMap((s) => s.items)) {
      const row = items.get(i.name) || { qty: 0, amount: 0, profit: 0 }
      row.qty += i.qty; row.amount += i.total; row.profit += i.total - (i.cost + i.tailor_cost) * i.qty
      items.set(i.name, row)
    }
    best.replaceChildren(items.size ? h('div', { class: 'list' }, [...items].sort((a, b) => b[1].amount - a[1].amount).map(([name, r]) =>
      h('div', { class: 'item' }, h('span', { class: 'grow' }, h('strong', {}, name), h('small', {}, `${r.qty} sold`)), h('span', { class: 'end' }, h('span', { class: 'amount' }, money(r.amount)), h('small', {}, `profit ${money(r.profit)}`))))) : h('p', { class: 'muted' }, 'No sales in this time.'))
  }
  const filter = choice('Time', [['month', 'This month'], ['all', 'All time']], period)
  filter.addEventListener('change', () => { period = filter.value; draw() })
  draw()

  // The last six months, oldest on the left.
  const today = new Date()
  const bars = [5, 4, 3, 2, 1, 0].map((back) => {
    const at = new Date(today.getFullYear(), today.getMonth() - back, 1)
    return { label: shortMonth.format(at), value: sum(byMonth.get(month(at)) || [], (s) => s.total), current: back === 0 }
  })
  const highest = Math.max(1, ...bars.map((b) => b.value))

  return [top('Reports', 'Sales, profit and stock', '#/more', button('Download all records (Excel CSV)', () => saveFile(recordsFile(), `records-${new Date().toLocaleDateString('en-CA')}.csv`), 'ghost small')),
    h('div', {}, filter), figures,
    h('div', { class: 'columns' },
      h('div', { class: 'stack' },
        panel('Sales, last six months', h('div', { class: 'chart' }, bars.map((b) => h('div', { class: `bar ${b.current ? 'current' : ''}` },
          h('b', {}, b.value ? brief(b.value) : ''), h('i', { style: `height:${Math.round((b.value / highest) * 120) + 4}px` }), h('span', {}, b.label))))),
        panel('By month', byMonth.size ? h('div', { class: 'list' }, [...byMonth].map(([m, list]) =>
          h('div', { class: 'item' }, h('span', { class: 'grow' }, h('strong', {}, m), h('small', {}, `${list.length} ${list.length === 1 ? 'sale' : 'sales'}`)), h('span', { class: 'end' }, h('span', { class: 'amount' }, money(sum(list, (s) => s.total))), h('small', {}, `profit ${money(profit(list))}`))))) : h('p', { class: 'muted' }, 'No sales yet.'))),
      h('div', { class: 'stack' },
        panel('Best selling', best),
        panel('Right now', total('Stock value (at cost)', money(value)), total('Customer advance held', money(sum(data.customers, (c) => Math.max(0, -balance(c.id))))))))]
}

function more() {
  const item = (href, name, title, sub) => h('a', { class: 'item', href }, h('span', { class: 'mark' }, icon(name)), h('span', { class: 'grow' }, h('strong', {}, title), h('small', {}, sub)), icon('next'))
  return [top('More'), card(h('div', { class: 'list' }, item('#/new', 'plus', 'New sale', 'Make a bill'), item('#/sales', 'orders', 'All orders', 'Every bill and its status'), item('#/reports', 'chart', 'Reports', 'Profit, months and stock'),
    item('#/categories', 'groups', 'Categories', 'Groups for your cloth'), item('#/calc', 'calc', 'Calculator', 'Quick maths'), item('#/settings', 'gear', 'Settings', 'Shop details and password'))),
  button('Sign out', signOut, 'plain')]
}

function settings() {
  const shop = input({ required: true, maxlength: 80, value: data.shop })
  const phone = input({ type: 'tel', maxlength: 25, value: data.shopPhone })
  const address = input({ maxlength: 140, value: data.shopAddress })
  const username = input({ required: true, maxlength: 60, value: data.username, autocomplete: 'username' })
  const current = input({ type: 'password', required: true, autocomplete: 'current-password' })
  const next = input({ type: 'password', minlength: 8, autocomplete: 'new-password' })
  return [top('Settings', '', '#/more'), bare(form(async () => {
    const result = await call('saveSettings', { shop: shop.value, phone: phone.value, address: address.value, username: username.value, current: current.value, password: next.value })
    signIn(result.token, 'a')
    await reload()
    toast('Settings saved')
  }, h('div', { class: 'columns even' },
    panel('Shop', field('Shop name', shop), field('Shop phone (printed on receipts)', phone), field('Shop address (printed on receipts)', address)),
    panel('Login', field('Your login name', username), field('Current password (needed to save)', current), field('New password (leave empty to keep)', next))),
  h('div', { class: 'submit' }, button('Sign out', signOut, 'plain'), button('Save', null, '', 'submit'))))]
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
  return [top('Calculator', 'For your own quick maths', '#/more'), h('div', { class: 'card display', 'aria-live': 'polite' }, typed, result),
    h('div', { class: 'keys' }, keys.map((k) => h('button', { class: k === '=' ? 'eq' : /[C⌫÷×+-]/.test(k) ? 'op' : '', 'aria-label': k === '⌫' ? 'Delete' : k, onclick: () => press(k) }, k)))]
}

export const screens = { '': home, sales, catalog, categories, item: itemForm, new: newSale, sale, editsale: editSale, entry: editEntry, customers, edit: customerForm, options, pay: payment, old: oldBalance, reports, more, calc: calculator, settings,
  customer: (id) => (id === 'new' ? customerForm() : ledger(id)) }
export const narrow = new Set(['entry', 'edit', 'pay', 'old', 'calc', 'categories', 'options', 'editsale'])
/** Screens that are safe to redraw when fresh data arrives, because nothing is being typed. */
export const live = new Set(['', 'sales', 'sale', 'reports', 'more', 'customer'])

/** On a computer some screens open as a window over the screen they came from. */
export function behind(first, second) {
  if (first === 'calc') return { screen: '', close: '#/' }
  if (first === 'customer' && second === 'new') return { screen: 'customers', close: '#/customers', side: true }
  const id = first === 'entry' ? data.payments.find((p) => p.id === Number(second))?.customer_id : ['pay', 'old', 'edit', 'options'].includes(first) ? Number(second) : 0
  return id && customer(id) ? { screen: 'customer', id, close: `#/customer/${id}`, side: first === 'options' } : null
}
