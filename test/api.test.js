import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../lib/api.js'
import { memoryDb } from './pglite.js'

test('shop flow and permissions', async () => {
  const db = await memoryDb()
  const call = (action, body = {}, token, ip = '1') => handle({ db, token, ip, setupCode: 'code-123' }, { action, ...body })
  const rejects = (p, pattern) => assert.rejects(p, pattern)

  assert.equal((await call('status')).needsSetup, true)
  await rejects(call('setup', { code: 'bad', shop: 'S', username: 'owner', password: 'password123' }), /Setup code/)
  const { token: admin } = await call('setup', { code: 'code-123', shop: 'My Shop', username: 'owner', password: 'password123' })
  await rejects(call('setup', { code: 'code-123', shop: 'X', username: 'x', password: 'password123' }), /already/)
  await rejects(call('data'), /sign in/)
  await rejects(call('data', {}, admin.slice(0, -2) + 'xx'), /sign in/)

  await call('addCategory', { name: 'Lawn' }, admin)
  const photo = 'data:image/jpeg;base64,AAAA'
  const product = { name: 'Printed lawn', category: 'Lawn', maxDiscount: 15, stitchPrice: 1500, tailorCost: 1100, photo,
    variants: [{ label: 'Small', cost: 2400, price: 3500, stock: 5 }, { label: 'Large', cost: 2600, price: 3900, stock: 1 }] }
  await call('saveProduct', product, admin)
  const a = await call('saveCustomer', { name: 'Ayesha', phone: '0300-1234567' }, admin)
  const b = await call('saveCustomer', { name: 'Ayesha', phone: '0311 7654321' }, admin)
  assert.equal(a.username, 'Ayesha')
  assert.equal(b.username, 'Ayesha 2')

  let data = await call('data', {}, admin)
  const [small, large] = data.products[0].variants
  const sale = { customerId: a.id, requestId: 'r1', advance: 5000, lines: [{ variantId: small.id, qty: 2, stitched: true, discountPct: 10, price: 1 }] }
  await rejects(call('createSale', { ...sale, requestId: 'x', lines: [{ variantId: small.id, qty: 1, discountPct: 50 }] }, admin), /discount/)
  await rejects(call('createSale', { ...sale, requestId: 'y', lines: [{ variantId: small.id, qty: 1 }, { variantId: large.id, qty: 2 }] }, admin), /stock/)
  assert.equal((await call('data', {}, admin)).products[0].variants[0].stock, 5, 'failed sale must not change stock')
  const { id } = await call('createSale', sale, admin)
  assert.equal((await call('createSale', sale, admin)).id, id, 'double tap makes one sale')
  data = await call('data', {}, admin)
  assert.equal(data.sales.length, 1)
  assert.equal(data.sales[0].total, 9300)
  assert.equal(data.products[0].variants[0].stock, 3)

  await rejects(call('addPayment', { customerId: a.id, amount: 10, refund: true, requestId: 'p0' }, admin), /advance credit/)
  await call('addPayment', { customerId: a.id, amount: 300, method: 'Cash', requestId: 'p1' }, admin)
  await call('addPayment', { customerId: a.id, amount: 300, method: 'Cash', requestId: 'p1' }, admin)

  const { token: ayesha } = await call('login', { username: 'ayesha', password: '0300-1234567' })
  const me = await call('me', {}, ayesha)
  assert.equal(me.sales[0].total, 9300)
  assert.equal(me.payments.reduce((s, p) => s + p.amount, 0), 5300)
  assert.ok(!/"(cost|tailor_cost|pass_hash|link_token|stock|max_discount)"/.test(JSON.stringify(me)), 'customer must not see costs or secrets')
  for (const action of ['data', 'createSale', 'saveProduct', 'addPayment', 'saveCustomer', 'setLink', '__proto__', 'constructor']) {
    await rejects(call(action, {}, ayesha), /Not allowed/)
  }
  const productId = data.products[0].id
  assert.equal((await call('photo', { productId }, ayesha)).photo, photo)
  const { token: other } = await call('login', { username: 'Ayesha 2', password: '03117654321' })
  assert.equal((await call('me', {}, other)).sales.length, 0)
  assert.equal((await call('photo', { productId }, other)).photo, null, 'no photo for cloth not bought')

  const link = (await call('data', {}, admin)).customers.find((c) => c.id === a.id).link_token
  assert.equal((await call('link', { link })).sales.length, 1)
  await rejects(call('link', { link: null }), /not valid/)
  await call('setLink', { id: a.id, enabled: true }, admin)
  await rejects(call('link', { link }), /not valid/)
  await call('setLink', { id: a.id, enabled: false }, admin)
  await rejects(call('link', { link: '' }), /not valid/)

  const changed = await call('changePassword', { current: '0300 1234567', password: 'mynewpass' }, ayesha)
  await rejects(call('me', {}, ayesha), /sign in/)
  assert.equal((await call('me', {}, changed.token)).defaultPassword, false)
  await rejects(call('login', { username: 'Ayesha', password: '03001234567' }), /wrong/)
  await call('resetPassword', { id: a.id }, admin)
  await rejects(call('me', {}, changed.token), /sign in/)
  await call('login', { username: 'Ayesha', password: '03001234567' })

  for (let i = 0; i < 8; i++) await rejects(call('login', { username: 'Ayesha 2', password: 'guess' + i }, undefined, '9'), /wrong/)
  await rejects(call('login', { username: 'Ayesha 2', password: '03117654321' }, undefined, '9'), /Too many/)

  // Extra money becomes advance credit, and only that credit can be returned.
  await call('addPayment', { customerId: a.id, amount: 5000, requestId: 'extra' }, admin)
  const balance = async () => { const d = await call('data', {}, admin); return d.sales.reduce((s, x) => s + x.total, 0) - d.payments.reduce((s, x) => s + x.amount, 0) }
  assert.equal(await balance(), 9300 - 10300)
  await rejects(call('addPayment', { customerId: a.id, amount: 1001, refund: true, requestId: 'back0' }, admin), /advance credit/)
  await call('addPayment', { customerId: a.id, amount: 1000, refund: true, requestId: 'back' }, admin)
  assert.equal(await balance(), 0)
  // Deleting money that was already handed back would leave the books wrong, so it is refused.
  const entries = (await call('data', {}, admin)).payments.filter((p) => p.amount > 0).sort((x, y) => y.amount - x.amount)
  for (const p of entries.slice(1)) await call('deletePayment', { id: p.id }, admin).catch(() => {})
  const left = (await call('data', {}, admin)).payments
  assert.ok(left.reduce((sum, p) => sum + p.amount, 0) >= 0, 'returned money stays covered')
  await rejects(call('deletePayment', { id: left.filter((p) => p.amount > 0).sort((x, y) => y.amount - x.amount)[0].id }, admin), /Money was returned/)
  const settings = await call('saveSettings', { shop: 'My Shop', username: 'owner', current: 'password123', phone: '0300 0000000', address: 'Karachi' }, admin)
  const seen = await call('link', { link: (await call('data', {}, settings.token)).customers.find((c) => c.id === b.id).link_token })
  assert.equal(seen.shopPhone, '0300 0000000')
  const carried = { customerId: b.id, amount: 2500, requestId: 'old1' }
  const { id: oldId } = await call('addOldBalance', carried, admin)
  assert.equal((await call('addOldBalance', carried, admin)).id, oldId, 'double tap makes one old balance')
  await rejects(call('addOldBalance', { ...carried, requestId: 'old2', amount: 0 }, admin), /Amount/)
  await rejects(call('addOldBalance', carried, other), /sign in|Not allowed/)
  const owing = await call('me', {}, other)
  assert.deepEqual([owing.sales[0].total, owing.sales[0].items.length], [2500, 0])
  await call('deleteSale', { id: oldId }, admin)
  await call('deleteSale', { id }, admin)
  data = await call('data', {}, admin)
  assert.equal(data.products[0].variants[0].stock, 5)
  assert.equal(data.sales.length, 0)
})

test('corrections keep stock, prices and balances right', async () => {
  const db = await memoryDb()
  let token
  const call = (action, body = {}, as = token) => handle({ db, token: as, ip: '1', setupCode: 'code-123' }, { action, ...body })
  token = (await call('setup', { code: 'code-123', shop: 'S', username: 'owner', password: 'password123' })).token
  await call('addCategory', { name: 'Lawn' })
  await assert.rejects(call('addCategory', { name: 'lawn' }), /already exists/)
  const sizes = [{ label: 'S', cost: 100, price: 200, stock: 5 }]
  await call('saveProduct', { name: 'Suit', category: 'Lawn', maxDiscount: 10, stitchPrice: 50, tailorCost: 40, variants: sizes })
  const { id: customerId } = await call('saveCustomer', { name: 'Sana', phone: '0300 1112222' })
  const read = () => call('data')
  const stock = async () => (await read()).products[0].variants[0].stock
  let data = await read()
  const [product] = data.products, [size] = product.variants
  assert.deepEqual(await call('data', { rev: data.rev }), { same: true })
  const { id } = await call('createSale', { customerId, requestId: 'a', advance: 100, lines: [{ variantId: size.id, qty: 2 }] })
  assert.equal((await call('data', { rev: data.rev })).same, undefined, 'a write must be noticed')

  // A later price change does not reprice the order, and a removed size can still be edited.
  await call('saveProduct', { id: product.id, name: 'Suit', category: 'Lawn', maxDiscount: 0, stitchPrice: 90, tailorCost: 60, variants: [{ ...size, price: 999, stock: 3, was: 3 }] })
  let item = (await read()).sales[0].items[0]
  await call('updateSale', { id, lines: [{ itemId: item.id, qty: 5, stitched: true, discountPct: 0 }] })
  data = await read()
  assert.deepEqual([data.sales[0].total, data.sales[0].status, data.products[0].variants[0].stock], [(200 + 90) * 5, 'With tailor', 0])
  item = data.sales[0].items[0]
  await assert.rejects(call('updateSale', { id, lines: [{ itemId: item.id, qty: 6 }] }), /not enough stock/)
  await assert.rejects(call('updateSale', { id, lines: [{ itemId: item.id + 100, qty: 1 }] }), /changed/)
  await assert.rejects(call('updateSale', { id, lines: [] }), /at least one/)
  assert.equal(await stock(), 0, 'refused edits change nothing')
  await call('updateSale', { id, lines: [{ itemId: item.id, qty: 1 }] })
  assert.deepEqual([(await read()).sales[0].total, await stock()], [200, 4])

  const paymentId = (await read()).payments[0].id
  await call('updatePayment', { id: paymentId, amount: 300, method: 'Bank', note: 'typed wrong', date: '2026-01-02' })
  let entry = (await read()).payments[0]
  assert.deepEqual([entry.amount, entry.method, new Date(entry.created_at).getUTCFullYear()], [300, 'Bank', 2026])
  await assert.rejects(call('updatePayment', { id: paymentId, amount: 1, date: '2999-01-01' }), /future/)
  await call('addPayment', { customerId, amount: 100, refund: true, requestId: 'r' })
  const returned = (await read()).payments[0].id
  await assert.rejects(call('updatePayment', { id: returned, amount: 101 }), /advance credit/)
  await assert.rejects(call('updatePayment', { id: paymentId, amount: 50 }), /Money was returned/)
  await call('updatePayment', { id: returned, amount: 60 })
  assert.equal((await read()).payments[0].amount, -60)

  const { id: oldId } = await call('addOldBalance', { customerId, amount: 500, requestId: 'o' })
  await call('updateOldBalance', { id: oldId, amount: 650, dueDate: '2026-02-01' })
  assert.equal((await read()).sales.find((s) => s.id === oldId).total, 650)
  await assert.rejects(call('updateSale', { id: oldId, lines: [{ variantId: size.id, qty: 1 }] }), /previous balance/)
  await assert.rejects(call('updateOldBalance', { id, amount: 1 }), /order/)

  const category = (await read()).categories[0].id
  await call('renameCategory', { id: category, name: 'Summer' })
  data = await read()
  assert.equal(data.products[0].category, 'Summer')

  const { token: sana } = await call('login', { username: 'sana', password: '03001112222' })
  for (const action of ['updateSale', 'updatePayment', 'updateOldBalance', 'renameCategory']) {
    await assert.rejects(call(action, {}, sana), /Not allowed/)
  }
})
