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
