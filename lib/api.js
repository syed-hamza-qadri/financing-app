import { timingSafeEqual, createHash } from 'node:crypto'
import { schema, SCHEMA_VERSION } from './schema.js'
import { randomToken, hashPassword, checkPassword, makeSession, readSession } from './auth.js'

export class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
const fail = (message, status) => { throw new ApiError(message, status) }

const text = (value, label, max = 80, required = true) => {
  const v = String(value ?? '').trim()
  if (required && !v) fail(`${label} is required`)
  if (v.length > max) fail(`${label} is too long`)
  return v
}
const whole = (value, label, min = 0, max = 100000000) => {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) fail(`${label} must be a whole number from ${min} to ${max}`)
  return n
}
const dueOn = (value) => {
  const v = text(value, 'Due date', 10, false)
  // A real calendar day, written the way the date box sends it, or nothing.
  if (v && (!/^20\d\d-\d\d-\d\d$/.test(v) || new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) !== v)) fail('Pick a proper due date')
  return v
}
const digits = (v) => String(v).replace(/\D/g, '')
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
const METHODS = ['Cash', 'Bank', 'Easypaisa', 'JazzCash']
const STATUSES = ['With tailor', 'Ready', 'Delivered']
const DUMMY = hashPassword('not-a-real-password')

const prepared = new WeakMap()
/** Makes the tables the first time only. Later server starts just read two settings. */
async function prepare(db) {
  if (!prepared.has(db)) {
    prepared.set(db, (async () => {
      const read = async () => Object.fromEntries((await db.q("SELECT key, value FROM settings WHERE key IN ('secret', 'schema')")).map((r) => [r.key, r.value]))
      let found = await read().catch((error) => { if (error.code !== '42P01') throw error; return {} })
      if (found.schema !== SCHEMA_VERSION) {
        await db.exec(schema)
        await db.q("INSERT INTO settings (key, value) VALUES ('secret', $1), ('rev', '1') ON CONFLICT (key) DO NOTHING", [randomToken()])
        await db.q("INSERT INTO settings (key, value) VALUES ('schema', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [SCHEMA_VERSION])
        found = await read()
      }
      return found.secret
    })().catch((error) => { prepared.delete(db); throw error }))
  }
  return prepared.get(db)
}

/** Changes after every write, so a screen that is up to date costs one tiny query to check. */
const revision = async (db) => `${SCHEMA_VERSION}.${(await db.q("SELECT value FROM settings WHERE key = 'rev'"))[0]?.value}`
const touch = (db) => db.q("UPDATE settings SET value = (value::bigint + 1)::text WHERE key = 'rev'")

function group(rows, key) {
  const map = new Map()
  for (const row of rows) {
    const list = map.get(row[key])
    if (list) list.push(row)
    else map.set(row[key], [row])
  }
  return map
}

async function limit(db, key, max) {
  const [row] = await db.q(
    `INSERT INTO attempts (key, count, reset_at) VALUES ($1, 1, now() + interval '15 minutes')
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN attempts.reset_at < now() THEN 1 ELSE attempts.count + 1 END,
       reset_at = CASE WHEN attempts.reset_at < now() THEN now() + interval '15 minutes' ELSE attempts.reset_at END
     RETURNING count`, [key])
  if (row.count > max) fail('Too many attempts. Try again in 15 minutes.', 429)
}

async function account(db, customerId, known) {
  const rev = await revision(db)
  if (known === rev) return { same: true }
  const [[c], [admin], sales, items, payments] = await Promise.all([
    db.q('SELECT id, name, phone FROM customers WHERE id = $1', [customerId]),
    db.q('SELECT shop, phone, address FROM admin WHERE id = 1'),
    db.q('SELECT id, created_at, due_date, status, total FROM sales WHERE customer_id = $1 ORDER BY id DESC', [customerId]),
    db.q(
    `SELECT i.sale_id, i.product_id, i.name, i.label, i.qty, i.stitched, i.price, i.stitch_price, i.discount_pct, i.discount, i.total,
            CASE WHEN p.photo IS NULL THEN 0 ELSE p.photo_version END AS photo_version
     FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products p ON p.id = i.product_id
     WHERE s.customer_id = $1 ORDER BY i.id`, [customerId]),
    db.q('SELECT id, sale_id, amount, method, note, created_at FROM payments WHERE customer_id = $1 ORDER BY id DESC', [customerId])
  ])
  const bySale = group(items, 'sale_id')
  return { rev, shop: admin.shop, shopPhone: admin.phone, shopAddress: admin.address, name: c.name, phone: c.phone, sales: sales.map((s) => ({ ...s, items: bySale.get(s.id) || [] })), payments }
}

async function customerPhoto(db, customerId, productId) {
  const [row] = await db.q(
    `SELECT p.photo FROM products p WHERE p.id = $2 AND EXISTS
     (SELECT 1 FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.customer_id = $1 AND i.product_id = p.id)`,
    [customerId, whole(productId, 'Product', 1)])
  return { photo: row?.photo || null }
}

const open = {
  async status({ db }) {
    const [admin] = await db.q('SELECT shop FROM admin WHERE id = 1')
    return { needsSetup: !admin, shop: admin?.shop || '' }
  },
  async setup({ db, secret, setupCode, ip }, body) {
    await limit(db, `setup:${ip}`, 10)
    if (!setupCode) fail('SETUP_CODE is not set on the server', 500)
    const hash = (v) => createHash('sha256').update(String(v)).digest()
    if (!timingSafeEqual(hash(body.code), hash(setupCode))) fail('Setup code is wrong', 403)
    const shop = text(body.shop, 'Shop name')
    const username = text(body.username, 'Username', 60)
    if (String(body.password || '').length < 8) fail('Password needs 8 or more characters')
    const rows = await db.q('INSERT INTO admin (id, shop, username, pass_hash) VALUES (1, $1, $2, $3) ON CONFLICT (id) DO NOTHING RETURNING id',
      [shop, username, hashPassword(body.password)])
    if (!rows.length) fail('Setup is already done', 403)
    await touch(db)
    return { token: makeSession({ r: 'a', id: 1, v: 1 }, secret), role: 'admin' }
  },
  async login({ db, secret, ip }, body) {
    const username = text(body.username, 'Name', 80).toLowerCase()
    const password = String(body.password || '').slice(0, 200)
    await limit(db, `ip:${ip}`, 100)
    await limit(db, `user:${username}:${ip}`, 8)
    await limit(db, `user:${username}`, 40)
    const [admin] = await db.q('SELECT * FROM admin WHERE id = 1')
    if (admin && admin.username.toLowerCase() === username && checkPassword(password, admin.pass_hash)) {
      await db.q('DELETE FROM attempts WHERE key IN ($1, $2) OR reset_at < now()', [`user:${username}`, `user:${username}:${ip}`])
      return { token: makeSession({ r: 'a', id: 1, v: admin.token_version }, secret), role: 'admin' }
    }
    const [c] = await db.q('SELECT * FROM customers WHERE lower(username) = $1', [username])
    let ok = checkPassword(password, c?.pass_hash || DUMMY)
    if (c && !ok && c.default_password) ok = checkPassword(digits(password), c.pass_hash)
    if (!c || !ok) fail('Name or password is wrong', 401)
    await db.q('DELETE FROM attempts WHERE key IN ($1, $2)', [`user:${username}`, `user:${username}:${ip}`])
    return { token: makeSession({ r: 'c', id: c.id, v: c.token_version }, secret), role: 'customer' }
  },
  async link({ db }, body) {
    const c = await byLink(db, body.link)
    return account(db, c.id, body.rev)
  },
  async linkPhoto({ db }, body) {
    const c = await byLink(db, body.link)
    return customerPhoto(db, c.id, body.productId)
  }
}

async function byLink(db, link) {
  const [c] = await db.q('SELECT id FROM customers WHERE link_token = $1', [String(link || '')])
  if (!c) fail('This link is not valid any more. Ask the shop for a new one.', 404)
  return c
}

const customer = {
  async me({ db, user }, body) {
    const data = await account(db, user.id, body.rev)
    return data.same ? data : { ...data, username: user.username, defaultPassword: user.default_password }
  },
  async photo({ db, user }, body) { return customerPhoto(db, user.id, body.productId) },
  async changePassword({ db, user, secret }, body) {
    await limit(db, `change:${user.id}`, 8)
    const current = String(body.current || '')
    const ok = checkPassword(current, user.pass_hash) || (user.default_password && checkPassword(digits(current), user.pass_hash))
    if (!ok) fail('Current password is wrong')
    const next = String(body.password || '')
    if (next.length < 6 || next.length > 100) fail('New password needs 6 or more characters')
    if (digits(next) === digits(user.phone)) fail('Do not use your phone number as the new password')
    const [row] = await db.q('UPDATE customers SET pass_hash = $1, default_password = false, token_version = token_version + 1 WHERE id = $2 RETURNING token_version',
      [hashPassword(next), user.id])
    return { token: makeSession({ r: 'c', id: user.id, v: row.token_version }, secret) }
  }
}

async function uniqueUsername(db, name, adminName, ownId) {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name} ${n}`
    const taken = await db.q('SELECT id FROM customers WHERE lower(username) = lower($1) AND id <> $2', [candidate, ownId])
    if (!taken.length && candidate.toLowerCase() !== adminName.toLowerCase()) return candidate
  }
}

// Money given back must always be covered by money received. Throwing here undoes the delete.
async function keepReturnsCovered(q, customerId) {
  const [{ net }] = await q('SELECT COALESCE(SUM(amount),0) AS net FROM payments WHERE customer_id = $1', [customerId])
  if (Number(net) < 0) fail('Money was returned to this customer. First delete the "Money returned" entry.')
}

/**
 * Prices the lines of a bill and takes them out of stock. A line that was already on the bill
 * (itemId) keeps the price it was sold at, even if the catalogue has changed since.
 */
async function takeLines(q, wanted, before = []) {
  const kept = new Map(before.map((i) => [i.id, i]))
  const requested = wanted.map((line) => {
    const old = line.itemId ? kept.get(whole(line.itemId, 'Item', 1)) : null
    if (line.itemId && !old) fail('This order changed on another device. Open it again.')
    if (old) kept.delete(old.id)
    return { line, old, variantId: old ? old.variant_id : whole(line.variantId, 'Size', 1) }
  })
  // Sizes are always locked in the same order, so two bills made together cannot block each other.
  for (const id of [...new Set([...before.map((i) => i.variant_id), ...requested.map((r) => r.variantId)])].sort((a, b) => a - b)) {
    await q('SELECT id FROM variants WHERE id = $1 FOR UPDATE', [id])
  }
  for (const i of before) await q('UPDATE variants SET stock = stock + $1 WHERE id = $2', [i.qty, i.variant_id])
  const lines = []
  for (const { line, old, variantId } of requested) {
    const qty = whole(line.qty, 'Quantity', 1, 10000)
    const [v] = await q(
      `SELECT v.*, v.archived OR p.archived AS gone, p.name, p.max_discount, p.stitch_price, p.tailor_cost
       FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1`, [variantId])
    if (!v || (v.gone && !old)) fail('A selected cloth is no longer available')
    const name = old ? old.name : v.name, label = old ? old.label : v.label, price = old ? old.price : v.price
    const pct = whole(line.discountPct || 0, 'Discount', 0, 100)
    const most = Math.max(v.max_discount, old ? old.discount_pct : 0)
    if (pct > most) fail(`${name}: discount cannot be more than ${most}%`)
    const taken = await q('UPDATE variants SET stock = stock - $1 WHERE id = $2 AND stock >= $1 RETURNING id', [qty, v.id])
    if (!taken.length) fail(`${name} (${label}): not enough stock`)
    const stitched = !!line.stitched
    const stitchPrice = !stitched ? 0 : old?.stitched ? old.stitch_price : v.stitch_price
    const tailor = !stitched ? 0 : old?.stitched ? old.tailor_cost : v.tailor_cost
    const discount = Math.round((price * qty * pct) / 100)
    lines.push({ productId: old ? old.product_id : v.product_id, variantId: v.id, name, label, qty, stitched, price, stitchPrice, pct, discount,
      cost: old ? old.cost : v.cost, tailor, total: (price + stitchPrice) * qty - discount })
  }
  return lines
}

function billTotal(lines) {
  const total = lines.reduce((sum, l) => sum + l.total, 0)
  if (total > 2000000000) fail('Total is too large')
  return total
}

async function saveLines(q, saleId, lines) {
  for (const l of lines) {
    await q(`INSERT INTO sale_items (sale_id, product_id, variant_id, name, label, qty, stitched, price, stitch_price, discount_pct, discount, cost, tailor_cost, total)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [saleId, l.productId, l.variantId, l.name, l.label, l.qty, l.stitched, l.price, l.stitchPrice, l.pct, l.discount, l.cost, l.tailor, l.total])
  }
}

/** Finds a bill and locks its customer, so money and orders cannot change under an edit. */
async function lockSale(q, id) {
  const [found] = await q('SELECT customer_id FROM sales WHERE id = $1', [id])
  if (!found) fail('This order was deleted', 404)
  await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [found.customer_id])
  const [sale] = await q('SELECT customer_id, status FROM sales WHERE id = $1', [id])
  if (!sale) fail('This order was deleted', 404)
  return { ...sale, items: await q('SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY id', [id]) }
}

const admin = {
  async data({ db, user }, body) {
    const rev = await revision(db)
    if (body.rev === rev) return { same: true }
    const [categories, products, variants, customers, sales, items, payments] = await Promise.all([
      'SELECT id, name FROM categories ORDER BY name',
      `SELECT id, name, category, max_discount, stitch_price, tailor_cost, CASE WHEN photo IS NULL THEN 0 ELSE photo_version END AS photo_version
       FROM products WHERE NOT archived ORDER BY id DESC`,
      'SELECT id, product_id, label, cost, price, stock FROM variants WHERE NOT archived ORDER BY id',
      'SELECT id, name, phone, username, default_password, link_token FROM customers ORDER BY lower(name), id',
      'SELECT id, customer_id, created_at, due_date, status, total FROM sales ORDER BY id DESC',
      'SELECT * FROM sale_items ORDER BY id',
      'SELECT id, customer_id, sale_id, amount, method, note, created_at FROM payments ORDER BY id DESC'
    ].map((sql) => db.q(sql)))
    const sizes = group(variants, 'product_id'), bySale = group(items, 'sale_id')
    return {
      rev, shop: user.shop, shopPhone: user.phone, shopAddress: user.address, username: user.username, categories, customers, payments,
      products: products.map((p) => ({ ...p, variants: sizes.get(p.id) || [] })),
      sales: sales.map((s) => ({ ...s, items: bySale.get(s.id) || [] }))
    }
  },
  async photo({ db }, body) {
    const [row] = await db.q('SELECT photo FROM products WHERE id = $1', [whole(body.productId, 'Product', 1)])
    return { photo: row?.photo || null }
  },
  async addCategory({ db }, body) {
    const rows = await db.q('INSERT INTO categories (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [text(body.name, 'Category', 40)])
    if (!rows.length) fail('This category already exists')
    return {}
  },
  async renameCategory({ db }, body) {
    const id = whole(body.id, 'Category', 1)
    const name = text(body.name, 'Category', 40)
    return db.tx(async (q) => {
      const [old] = await q('SELECT name FROM categories WHERE id = $1 FOR UPDATE', [id])
      if (!old) fail('Category not found', 404)
      if ((await q('SELECT 1 FROM categories WHERE lower(name) = lower($1) AND id <> $2', [name, id])).length) fail('This category already exists')
      await q('UPDATE categories SET name = $1 WHERE id = $2', [name, id])
      await q('UPDATE products SET category = $1 WHERE category = $2', [name, old.name])
      return {}
    })
  },
  async deleteCategory({ db }, body) {
    const id = whole(body.id, 'Category', 1)
    const used = await db.q('SELECT 1 FROM products p JOIN categories c ON c.name = p.category WHERE c.id = $1 AND NOT p.archived LIMIT 1', [id])
    if (used.length) fail('This category still has cloth in it')
    await db.q('DELETE FROM categories WHERE id = $1', [id])
    return {}
  },
  async saveProduct({ db }, body) {
    const name = text(body.name, 'Name')
    const category = text(body.category, 'Category', 40)
    const maxDiscount = whole(body.maxDiscount, 'Maximum discount', 0, 100)
    const stitch = whole(body.stitchPrice, 'Stitching price')
    const tailor = whole(body.tailorCost, 'Tailor cost')
    if (!Array.isArray(body.variants) || !body.variants.length || body.variants.length > 60) fail('Add at least one size')
    const variants = body.variants.map((v) => ({
      id: v.id ? whole(v.id, 'Size', 1) : null, label: text(v.label, 'Size name', 40),
      cost: whole(v.cost, 'Cost price'), price: whole(v.price, 'Sale price'), stock: whole(v.stock, 'Stock', 0, 1000000),
      was: v.was === undefined ? null : whole(v.was, 'Stock', 0, 1000000)
    }))
    if (body.photo && (body.photo.length > 900000 || !PHOTO.test(body.photo))) fail('Picture is too large or not supported')
    return db.tx(async (q) => {
      let id = body.id ? whole(body.id, 'Product', 1) : null
      const fields = [name, category, maxDiscount, stitch, tailor]
      if (id) await q('UPDATE products SET name=$1, category=$2, max_discount=$3, stitch_price=$4, tailor_cost=$5 WHERE id=$6', [...fields, id])
      else id = (await q('INSERT INTO products (name, category, max_discount, stitch_price, tailor_cost) VALUES ($1,$2,$3,$4,$5) RETURNING id', fields))[0].id
      if (body.photo !== undefined) await q('UPDATE products SET photo = $1, photo_version = photo_version + 1 WHERE id = $2', [body.photo || null, id])
      await q('UPDATE variants SET archived = true WHERE product_id = $1', [id])
      for (const v of variants) {
        // Apply the change in stock, not the number itself, so a sale made on another device meanwhile is kept.
        if (v.id) await q('UPDATE variants SET label=$1, cost=$2, price=$3, stock=GREATEST(0, CASE WHEN $4::int IS NULL THEN $5::int ELSE stock + $5::int - $4::int END), archived=false WHERE id=$6 AND product_id=$7', [v.label, v.cost, v.price, v.was, v.stock, v.id, id])
        else await q('INSERT INTO variants (product_id, label, cost, price, stock) VALUES ($1,$2,$3,$4,$5)', [id, v.label, v.cost, v.price, v.stock])
      }
      return { id }
    })
  },
  async deleteProduct({ db }, body) {
    await db.q('UPDATE products SET archived = true WHERE id = $1', [whole(body.id, 'Product', 1)])
    return {}
  },
  async saveCustomer({ db, user }, body) {
    const name = text(body.name, 'Name', 60)
    const phone = text(body.phone, 'Phone number', 25)
    if (digits(phone).length < 7) fail('Enter the full phone number')
    if (body.id) {
      const id = whole(body.id, 'Customer', 1)
      const [old] = await db.q('SELECT * FROM customers WHERE id = $1', [id])
      if (!old) fail('Customer not found', 404)
      const username = old.name === name ? old.username : await uniqueUsername(db, name, user.username, id)
      await db.q('UPDATE customers SET name=$1, phone=$2, username=$3 WHERE id=$4', [name, phone, username, id])
      if (old.default_password && digits(old.phone) !== digits(phone)) {
        await db.q('UPDATE customers SET pass_hash=$1, token_version=token_version+1 WHERE id=$2', [hashPassword(digits(phone)), id])
      }
      return { id, username }
    }
    const username = await uniqueUsername(db, name, user.username, 0)
    const [row] = await db.q('INSERT INTO customers (name, phone, username, pass_hash, link_token) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [name, phone, username, hashPassword(digits(phone)), randomToken()])
    return { id: row.id, username }
  },
  async deleteCustomer({ db }, body) {
    const id = whole(body.id, 'Customer', 1)
    const [{ used }] = await db.q('SELECT (SELECT count(*) FROM sales WHERE customer_id = $1) + (SELECT count(*) FROM payments WHERE customer_id = $1) AS used', [id])
    if (Number(used)) fail('This customer has sales or payments. Turn off the link and keep the records.')
    await db.q('DELETE FROM customers WHERE id = $1', [id])
    return {}
  },
  async resetPassword({ db }, body) {
    const id = whole(body.id, 'Customer', 1)
    const [c] = await db.q('SELECT phone FROM customers WHERE id = $1', [id])
    if (!c) fail('Customer not found', 404)
    await db.q('UPDATE customers SET pass_hash=$1, default_password=true, token_version=token_version+1 WHERE id=$2', [hashPassword(digits(c.phone)), id])
    return {}
  },
  async setLink({ db }, body) {
    await db.q('UPDATE customers SET link_token = $1 WHERE id = $2', [body.enabled ? randomToken() : null, whole(body.id, 'Customer', 1)])
    return {}
  },
  // Prices, discount limits and stock are always taken from the database, never from the app.
  async createSale({ db }, body) {
    const customerId = whole(body.customerId, 'Customer', 1)
    const requestId = text(body.requestId, 'Request', 64)
    if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 50) fail('Add at least one cloth')
    const advance = whole(body.advance || 0, 'Advance')
    const method = METHODS.includes(body.method) ? body.method : 'Cash'
    const dueDate = dueOn(body.dueDate)
    return db.tx(async (q) => {
      // The lock makes a repeated tap wait, then find the sale the first one made.
      if (!(await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId])).length) fail('Customer not found', 404)
      const [done] = await q('SELECT id FROM sales WHERE request_id = $1', [requestId])
      if (done) return { id: done.id }
      const lines = await takeLines(q, body.lines)
      const total = billTotal(lines)
      const status = lines.some((l) => l.stitched) ? 'With tailor' : 'Delivered'
      const [sale] = await q('INSERT INTO sales (customer_id, due_date, status, total, request_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [customerId, dueDate, status, total, requestId])
      await saveLines(q, sale.id, lines)
      if (advance > 0) {
        await q("INSERT INTO payments (customer_id, sale_id, amount, method, note, request_id) VALUES ($1,$2,$3,$4,'Advance',$5)",
          [customerId, sale.id, advance, method, `${requestId}:advance`])
      }
      return { id: sale.id }
    })
  },
  // Money a customer already owed before the shop started using the app: a bill with no cloth on it.
  async addOldBalance({ db }, body) {
    const customerId = whole(body.customerId, 'Customer', 1)
    const amount = whole(body.amount, 'Amount', 1)
    const requestId = text(body.requestId, 'Request', 64)
    const dueDate = dueOn(body.dueDate)
    return db.tx(async (q) => {
      if (!(await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId])).length) fail('Customer not found', 404)
      const [done] = await q('SELECT id FROM sales WHERE request_id = $1', [requestId])
      if (done) return { id: done.id }
      const [sale] = await q("INSERT INTO sales (customer_id, due_date, status, total, request_id) VALUES ($1,$2,'Delivered',$3,$4) RETURNING id",
        [customerId, dueDate, amount, requestId])
      return { id: sale.id }
    })
  },
  async updateSale({ db }, body) {
    const id = whole(body.id, 'Sale', 1)
    if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 50) fail('Keep at least one cloth, or delete the sale')
    const dueDate = dueOn(body.dueDate)
    return db.tx(async (q) => {
      const sale = await lockSale(q, id)
      if (!sale.items.length) fail('This is a previous balance, not an order')
      const lines = await takeLines(q, body.lines, sale.items)
      const status = !lines.some((l) => l.stitched) ? 'Delivered' : sale.items.some((i) => i.stitched) ? sale.status : 'With tailor'
      await q('DELETE FROM sale_items WHERE sale_id = $1', [id])
      await saveLines(q, id, lines)
      await q('UPDATE sales SET total = $1, due_date = $2, status = $3 WHERE id = $4', [billTotal(lines), dueDate, status, id])
      return { id }
    })
  },
  async updateOldBalance({ db }, body) {
    const id = whole(body.id, 'Entry', 1)
    const amount = whole(body.amount, 'Amount', 1)
    const dueDate = dueOn(body.dueDate)
    return db.tx(async (q) => {
      const sale = await lockSale(q, id)
      if (sale.items.length) fail('This is an order, not a previous balance')
      await q('UPDATE sales SET total = $1, due_date = $2 WHERE id = $3', [amount, dueDate, id])
      return { id }
    })
  },
  async setStatus({ db }, body) {
    if (!STATUSES.includes(body.status)) fail('Unknown status')
    await db.q('UPDATE sales SET status = $1 WHERE id = $2', [body.status, whole(body.id, 'Sale', 1)])
    return {}
  },
  async deleteSale({ db }, body) {
    const id = whole(body.id, 'Sale', 1)
    return db.tx(async (q) => {
      const [sale] = await q('SELECT customer_id FROM sales WHERE id = $1', [id])
      if (!sale) return {}
      await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [sale.customer_id])
      const items = await q('SELECT variant_id, qty FROM sale_items WHERE sale_id = $1 ORDER BY variant_id', [id])
      const gone = await q('DELETE FROM sales WHERE id = $1 RETURNING id', [id])
      if (gone.length) for (const i of items) await q('UPDATE variants SET stock = stock + $1 WHERE id = $2', [i.qty, i.variant_id])
      await keepReturnsCovered(q, sale.customer_id)
      return {}
    })
  },
  async addPayment({ db }, body) {
    const customerId = whole(body.customerId, 'Customer', 1)
    const amount = whole(body.amount, 'Amount', 1)
    const requestId = text(body.requestId, 'Request', 64)
    const method = METHODS.includes(body.method) ? body.method : 'Cash'
    const note = text(body.note, 'Note', 120, false)
    return db.tx(async (q) => {
      if (!(await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId])).length) fail('Customer not found', 404)
      if ((await q('SELECT id FROM payments WHERE request_id = $1', [requestId])).length) return {}
      const [{ due }] = await q(
        `SELECT (SELECT COALESCE(SUM(total),0) FROM sales WHERE customer_id = $1) - (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id = $1) AS due`, [customerId])
      // Extra money stays on the account as advance credit. Only that credit can be handed back.
      if (body.refund && amount > -Number(due)) fail('Only the advance credit can be returned')
      await q('INSERT INTO payments (customer_id, amount, method, note, request_id) VALUES ($1,$2,$3,$4,$5)', [customerId, body.refund ? -amount : amount, method, note, requestId])
      return {}
    })
  },
  // Corrects an entry that was typed wrongly. Money received stays received, money returned stays returned.
  async updatePayment({ db }, body) {
    const id = whole(body.id, 'Payment', 1)
    const amount = whole(body.amount, 'Amount', 1)
    const method = METHODS.includes(body.method) ? body.method : 'Cash'
    const note = text(body.note, 'Note', 120, false)
    const date = text(body.date, 'Date', 10, false)
    if (date && (!/^20\d\d-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || Date.parse(date) > Date.now() + 86400000)) fail('Pick a date that is not in the future')
    return db.tx(async (q) => {
      const [entry] = await q('SELECT customer_id, amount FROM payments WHERE id = $1', [id])
      if (!entry) fail('This entry was deleted', 404)
      await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [entry.customer_id])
      const signed = entry.amount < 0 ? -amount : amount
      await q('UPDATE payments SET amount = $1, method = $2, note = $3 WHERE id = $4', [signed, method, note, id])
      if (date) await q(`UPDATE payments SET created_at = ($1::date + (created_at AT TIME ZONE 'Asia/Karachi')::time) AT TIME ZONE 'Asia/Karachi' WHERE id = $2`, [date, id])
      if (signed < 0) {
        const [{ due }] = await q('SELECT (SELECT COALESCE(SUM(total),0) FROM sales WHERE customer_id = $1) - (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id = $1) AS due', [entry.customer_id])
        if (Number(due) > 0) fail('Only the advance credit can be returned')
      }
      await keepReturnsCovered(q, entry.customer_id)
      return {}
    })
  },
  async deletePayment({ db }, body) {
    const id = whole(body.id, 'Payment', 1)
    return db.tx(async (q) => {
      const [entry] = await q('SELECT customer_id FROM payments WHERE id = $1', [id])
      if (!entry) return {}
      await q('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [entry.customer_id])
      await q('DELETE FROM payments WHERE id = $1', [id])
      await keepReturnsCovered(q, entry.customer_id)
      return {}
    })
  },
  async saveSettings({ db, user, secret }, body) {
    await limit(db, 'settings', 10)
    const shop = text(body.shop, 'Shop name')
    const username = text(body.username, 'Username', 60)
    const password = String(body.password || '')
    const phone = text(body.phone, 'Shop phone', 25, false)
    const address = text(body.address, 'Shop address', 140, false)
    if (!checkPassword(String(body.current || ''), user.pass_hash)) fail('Current password is wrong')
    if (password && password.length < 8) fail('New password needs 8 or more characters')
    if ((await db.q('SELECT 1 FROM customers WHERE lower(username) = lower($1)', [username])).length) fail('A customer already uses this name')
    const [row] = await db.q('UPDATE admin SET shop=$1, username=$2, pass_hash=$3, token_version=token_version+$4, phone=$5, address=$6 WHERE id=1 RETURNING token_version',
      [shop, username, password ? hashPassword(password) : user.pass_hash, password ? 1 : 0, phone, address])
    await db.q("DELETE FROM attempts WHERE key = 'settings'")
    return { token: makeSession({ r: 'a', id: 1, v: row.token_version }, secret) }
  }
}

const READS = new Set(['data', 'me', 'photo'])

export async function handle(context, body) {
  const { db } = context
  const secret = await prepare(db)
  const ctx = { ...context, secret }
  const action = String(body?.action || '')
  const has = (group) => Object.hasOwn(group, action)
  const session = readSession(context.token, secret)
  if (has(open)) return open[action](ctx, body)
  if (!session) fail('Please sign in again', 401)
  const isAdmin = session.r === 'a'
  const [user] = isAdmin ? await db.q('SELECT * FROM admin WHERE id = 1') : await db.q('SELECT * FROM customers WHERE id = $1', [session.id])
  if (!user || user.token_version !== session.v) fail('Please sign in again', 401)
  const actions = isAdmin ? admin : customer
  if (!has(actions)) fail('Not allowed', 403)
  const result = await actions[action]({ ...ctx, user }, body)
  if (!READS.has(action)) await touch(db)
  return result
}
