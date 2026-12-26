// What a customer sees, after signing in or through the private link.
import { h, money, day, sum, statement, paidByOrder, orderName, balanceLabel, stat, hero, panel, pill, link as linkTo, call, signIn, signOut, toast, top, card, field, input, total, empty, button, form, picture } from './core.js'
import { saleReceipt, paymentReceipt, statementPaper, openPaper, whatsapp } from './receipts.js'

export function account(data, orderId, { base, load, link }) {
  const bill = sum(data.sales, (s) => s.total)
  const paid = sum(data.payments, (p) => p.amount)
  const balance = bill - paid
  const orders = paidByOrder(data.sales, data.payments)
  const sale = data.sales.find((s) => s.id === Number(orderId))
  if (sale) return [top(orderName(sale), day(sale.created_at), base), saleCard(sale, load, orders.get(sale.id)), button('Receipt: download or share', () => openPaper(saleReceipt(data, sale)))]

  const nextDue = data.sales.filter((s) => s.due_date && orders.get(s.id).left > 0).map((s) => s.due_date).sort()[0]
  return [
    top(`Hello, ${data.name}`, `Your account at ${data.shop}`, null, [data.shopPhone && button('WhatsApp the shop', () => whatsapp(data.shopPhone, `Assalam o Alaikum, this is ${data.name}.`), 'small'),
      !link && linkTo('Change password', '#/password', 'plain small'), !link && button('Sign out', signOut, 'plain small')]),
    hero(balanceLabel(balance), money(Math.abs(balance)), balance < 0 ? 'The shop is holding this money for your next order' : balance > 0 && nextDue ? `Due ${day(nextDue)}` : 'Your account balance'),
    h('div', { class: 'stats two-up' }, stat('Total billed', money(bill)), stat('Total you paid', money(paid))),
    !link && data.defaultPassword && card(h('strong', {}, 'Make your account safer'), h('p', { class: 'muted' }, 'Your password is still your phone number.'), linkTo('Change password', '#/password', 'ghost small')),
    h('div', { class: 'columns even' },
      panel('Your orders', data.sales.length ? h('div', { class: 'list' }, data.sales.map((s) => h('a', { class: 'item', href: `${base}/${s.id}` },
        s.items.length > 0 && picture(s.items[0].product_id, s.items[0].name, s.items[0].photo_version, load),
        h('span', { class: 'grow' }, h('strong', {}, s.items.map((i) => i.name).join(', ') || 'Previous balance'), h('small', {}, day(s.created_at)), s.items.length > 0 && pill(s.status, s.status === 'Delivered' ? 'grey' : '')),
        h('span', { class: 'end' }, h('span', { class: 'amount' }, money(s.total)), h('small', {}, orders.get(s.id).left ? `${money(orders.get(s.id).left)} left` : 'Paid')))))
        : h('p', { class: 'muted' }, 'No orders yet.')),
      panel('Account statement', data.sales.length || data.payments.length ? [h('div', { class: 'list' }, statement(data.sales, data.payments).map((e) => h('div', { class: 'item' },
        h('span', { class: 'grow' }, h('strong', {}, e.title), h('small', {}, [day(e.at), e.payment?.method, e.payment?.note].filter(Boolean).join(' · ')),
          e.payment && button('Receipt', () => openPaper(paymentReceipt(data, e.payment)), 'ghost small')),
        h('span', { class: 'end' }, h('span', { class: `amount ${e.change < 0 ? 'good' : ''}` }, `${e.change < 0 ? '−' : '+'} ${money(Math.abs(e.change))}`),
          h('small', {}, e.balance < 0 ? `Credit ${money(-e.balance)}` : `Remaining ${money(e.balance)}`))))),
        button('Download statement', () => openPaper(statementPaper(data)), 'ghost wide')] : h('p', { class: 'muted' }, 'Nothing on your account yet.')))
  ]
}

function saleCard(sale, load, state) {
  return card(
    h('div', { class: 'spread' }, sale.items.length > 0 && pill(sale.status, sale.status === 'Delivered' ? 'grey' : ''), sale.due_date && h('span', { class: 'muted' }, `Due ${day(sale.due_date)}`)),
    sale.items.length > 0 && h('div', { class: 'list' }, sale.items.map((i) => h('div', { class: 'item' }, picture(i.product_id, i.name, i.photo_version, load),
      h('span', { class: 'grow' }, h('strong', {}, i.name), h('small', {}, `${i.label} × ${i.qty} · ${i.stitched ? 'Stitched' : 'Unstitched'}`),
        i.discount > 0 && h('small', {}, `Discount ${i.discount_pct}% (− ${money(i.discount)})`)),
      h('span', { class: 'amount' }, money(i.total))))),
    total('Total', money(sale.total), true), total('Paid', money(state.paid)), total(sale.items.length ? 'Left on this order' : 'Left to pay', money(state.left), true))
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
