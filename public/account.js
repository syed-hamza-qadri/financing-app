// What a customer sees, after signing in or through the private link.
import { h, money, day, sum, statement, paidByOrder, orderName, balanceLabel, stat, call, signIn, signOut, toast, top, card, field, input, total, empty, button, form, picture } from './core.js'
import { saleReceipt, paymentReceipt, statementPaper, openPaper, whatsapp } from './receipts.js'

export function account(data, orderId, { base, load, link }) {
  const bill = sum(data.sales, (s) => s.total)
  const paid = sum(data.payments, (p) => p.amount)
  const balance = bill - paid
  const orders = paidByOrder(data.sales, data.payments)
  const sale = data.sales.find((s) => s.id === Number(orderId))
  if (sale) return [top(orderName(sale), day(sale.created_at), base), saleCard(sale, load, orders.get(sale.id)), button('Receipt: download or share', () => openPaper(saleReceipt(data, sale)))]

  return [
    top(`Hello, ${data.name}`, `Your account at ${data.shop}`),
    h('div', { class: 'hero' }, h('span', {}, balanceLabel(balance)), h('b', {}, money(Math.abs(balance))), h('span', {}, balance < 0 ? 'The shop is holding this money for your next order' : 'Your account balance')),
    h('div', { class: 'stats two-up' }, stat('Total billed', money(bill), 'lav'), stat('Total you paid', money(paid), 'mint')),
    !link && data.defaultPassword && h('div', { class: 'card cream' }, h('strong', {}, 'Make your account safer'), h('p', { class: 'muted' }, 'Your password is still your phone number.'), h('a', { class: 'btn small', href: '#/password' }, 'Change password')),
    h('h2', {}, 'Your orders'),
    data.sales.length ? h('div', { class: 'grid' }, data.sales.map((s) => h('a', { class: 'card', href: `${base}/${s.id}` },
      h('div', { class: 'row' }, s.items.length > 0 && picture(s.items[0].product_id, s.items[0].name, s.items[0].photo_version, load),
        h('div', { class: 'grow' }, h('strong', {}, s.items.map((i) => i.name).join(', ') || 'Previous balance'), h('span', { class: 'muted' }, day(s.created_at)), ' ', s.items.length > 0 && h('span', { class: `pill ${s.status === 'Delivered' ? '' : 'warn'}` }, s.status)),
        h('div', { class: 'end' }, money(s.total), h('small', {}, orders.get(s.id).left ? `${money(orders.get(s.id).left)} left` : 'Paid'))))))
      : empty('No orders yet.'),
    h('h2', {}, 'Account statement'),
    (data.sales.length || data.payments.length) && h('div', { class: 'wrap' }, button('Download statement', () => openPaper(statementPaper(data)), 'ghost small'),
      data.shopPhone && button('WhatsApp the shop', () => whatsapp(data.shopPhone, `Assalam o Alaikum, this is ${data.name}.`), 'ghost small')),
    data.sales.length || data.payments.length ? card(statement(data.sales, data.payments).map((e) => h('div', { class: 'row line' },
      h('div', { class: 'grow' }, h('strong', {}, e.title), h('span', { class: 'muted' }, [day(e.at), e.payment?.method, e.payment?.note].filter(Boolean).join(' · ')),
        e.payment && h('div', {}, button('Receipt', () => openPaper(paymentReceipt(data, e.payment)), 'ghost small'))),
      h('div', { class: `end ${e.change < 0 ? 'good' : ''}` }, `${e.change < 0 ? '−' : '+'} ${money(Math.abs(e.change))}`,
        h('small', {}, e.balance < 0 ? `Credit ${money(-e.balance)}` : `Remaining ${money(e.balance)}`))))) : empty('Nothing on your account yet.'),
    !link && h('div', { class: 'wrap' }, h('a', { class: 'btn ghost', href: '#/password' }, 'Change password'), button('Sign out', signOut, 'ghost'))
  ]
}

function saleCard(sale, load, state) {
  return card(
    h('div', { class: 'row' }, sale.items.length > 0 && h('span', { class: `pill ${sale.status === 'Delivered' ? '' : 'warn'}` }, sale.status), sale.due_date && h('span', { class: 'muted' }, `Due ${day(sale.due_date)}`)),
    sale.items.map((i) => h('div', { class: 'row' }, picture(i.product_id, i.name, i.photo_version, load),
      h('div', { class: 'grow' }, h('strong', {}, i.name), h('span', { class: 'muted' }, `${i.label} × ${i.qty} · ${i.stitched ? 'Stitched' : 'Unstitched'}`),
        i.discount > 0 && h('div', { class: 'muted' }, `Discount ${i.discount_pct}% (− ${money(i.discount)})`)),
      h('div', { class: 'end' }, money(i.total)))),
    total('Total', money(sale.total), true), total('Paid', money(state.paid)), total(sale.items.length ? 'Left on this order' : 'Left to pay', money(state.left)))
}

export function passwordScreen(data) {
  const current = input({ type: 'password', required: true, autocomplete: 'current-password' })
  const next = input({ type: 'password', required: true, minlength: 6, autocomplete: 'new-password' })
  const again = input({ type: 'password', required: true, minlength: 6, autocomplete: 'new-password' })
  return [top('Change password', `You sign in with the name "${data.username}"`, '#/'), form(async () => {
    if (next.value !== again.value) throw new Error('The two new passwords are not the same')
    const result = await call('changePassword', { current: current.value, password: next.value })
    signIn(result.token, 'c')
    data.defaultPassword = false
    toast('Password changed')
    location.hash = '#/'
  }, field('Current password', current), field('New password (6 or more characters)', next), field('New password again', again), button('Save password', null, '', 'submit'))]
}
