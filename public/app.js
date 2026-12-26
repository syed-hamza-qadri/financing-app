import { h, call, session, signIn, signOut, server, keep, native, toast, top, card, field, input, button, form, icon, dismiss } from './core.js'
import { account, passwordScreen } from './account.js'
import { screens, narrow, live, behind, useData } from './admin.js'

const root = document.getElementById('app')
const main = h('main', { class: 'page' })
let bar = null
let data = null
let loadedAt = 0
let latest = 0
let turn = 0
let drawn = null
const trail = []
const wide = window.matchMedia('(min-width: 900px)')
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
let shows = 0
let shared = { link: '', data: null }

const parts = () => location.hash.replace(/^#\/?/, '').split('/')

/** Puts a screen up. It animates only when the address changed, so fresh data never makes the page jump. */
function show(content, options = {}) {
  const seq = ++shows
  const route = location.hash || '#/'
  // The same screen with new data fades from old to new, so a row that was added or removed never jumps.
  if (route === drawn && main.children.length && document.startViewTransition && !calm.matches && !document.hidden) {
    const fade = document.startViewTransition(() => { if (seq === shows) paint(content, options) })
    // A newer change cuts a running fade short. That is normal, not an error.
    for (const step of [fade.ready, fade.finished, fade.updateCallbackDone]) step?.catch(() => {})
  } else paint(content, options)
}

function paint(content, { nav = null, slim = false, still = false } = {}) {
  const route = location.hash || '#/'
  const moved = route !== drawn
  let motion = ''
  if (moved) {
    if (trail.at(-2) === route) { trail.pop(); motion = 'back-in' }
    else { motion = drawn === null || nav && route.split('/').length <= 2 ? 'rise' : 'forward'; trail.push(route) }
    // A window opening over the screen moves by itself; the screen behind stays put.
    if (still) motion = ''
    if (trail.length > 30) trail.shift()
    document.querySelectorAll('.overlay').forEach((el) => (el.cancel ? el.cancel() : dismiss(el)))
  }
  const y = window.scrollY
  // A window over the screen fades away when it is closed, and the screen under it does not move.
  const open_ = main.querySelector(':scope > .modal-back')
  if (open_ && !still) {
    motion = ''
    document.body.append(open_)
    dismiss(open_)
  }
  drawn = route
  if (main.parentNode !== root) root.replaceChildren(main)
  if (bar !== nav) {
    bar?.remove()
    bar = nav
    if (nav) root.append(nav)
  }
  root.className = nav ? 'has-nav' : ''
  main.className = `page ${slim ? 'narrow' : ''}`
  main.replaceChildren(...[content].flat(Infinity).filter(Boolean))
  if (motion) {
    void main.offsetWidth
    main.classList.add(motion)
  }
  window.scrollTo(0, moved && !still ? 0 : y)
}

const skeleton = () => [h('div', { class: 'skeleton tall' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })]

// [address, icon, name, where it shows: both, only the computer's side bar, or only the phone's bottom bar]
const LINKS = [['', 'home', 'Home'], ['new', 'plus', 'New sale', 'extra'], ['customers', 'people', 'Customers'], ['sales', 'orders', 'Orders', 'extra'], ['catalog', 'cloth', 'Cloth'],
  ['categories', 'groups', 'Categories', 'extra'], ['reports', 'chart', 'Reports', 'extra'], ['calc', 'calc', 'Calculator', 'extra'], ['settings', 'gear', 'Settings', 'extra'], ['more', 'more', 'More', 'more']]
/** Which bottom bar item stays lit while on a screen reached from it. */
const HOME_OF = { customer: 'customers', options: 'customers', pay: 'customers', old: 'customers', entry: 'customers', edit: 'customers', item: 'catalog', sale: 'sales', editsale: 'sales' }
const UNDER_MORE = new Set(['sales', 'categories', 'reports', 'calc', 'settings', 'new', 'more'])
function navBar(route) {
  const nav = bar || h('nav', { class: 'nav' }, h('span', { class: 'brand' }),
    LINKS.map(([to, name, label, extra]) => h('a', { href: `#/${to}`, 'data-to': to, 'data-extra': extra || '' }, icon(name), label)),
    h('button', { type: 'button', class: 'extra out', onclick: signOut }, 'Sign out'))
  nav.querySelector('.brand').textContent = data.shop
  const at = HOME_OF[route] || route
  for (const a of nav.querySelectorAll('a')) a.className = `${a.dataset.extra} ${a.dataset.to === at || (a.dataset.to === 'more' && UNDER_MORE.has(at)) ? 'on' : ''}`
  return nav
}

/** Asks the server for fresh data. Returns true if something changed. */
async function load() {
  const request = ++latest
  const token = session.token
  const next = await call(session.role === 'a' ? 'data' : 'me', { rev: data?.rev })
  if (request !== latest || token !== session.token) return false
  loadedAt = Date.now()
  if (next.same) return false
  data = next
  if (data.shop) document.title = data.shop
  keep('cache', JSON.stringify(next))
  return true
}

function draw() {
  const [first = '', second, third] = parts()
  if (session.role !== 'a') {
    if (first === 'password') return show(passwordScreen(data), { slim: true })
    return show(account(data, first === 'order' ? second : null, { base: '#/order', load: (productId) => call('photo', { productId }) }), { slim: true })
  }
  useData(data, async () => { await load(); draw() })
  const screen = Object.hasOwn(screens, first) ? screens[first] : screens['']
  const window_ = wide.matches && behind(first, second)
  if (!window_) return show(screen(second, third), { nav: navBar(first), slim: narrow.has(first) })
  const close = () => { location.hash = window_.close }
  const box = h('div', { class: `modal-back ${window_.side ? 'side' : ''} ${(location.hash || '#/') === drawn ? 'open' : ''}`, onclick: (e) => { if (e.target === box) close() } },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, screen(second, third)))
  show([screens[window_.screen](window_.id), box], { nav: navBar(window_.screen === 'customer' ? 'customers' : window_.screen), slim: false, still: true })
}

function drawShared(link, order) {
  show(account(shared.data, order, { base: `#/c/${link}`, link: true, load: (productId) => call('linkPhoto', { link, productId }) }), { slim: true })
}

const failed = (error) => show([top('Cloth Financing'), card(h('p', {}, error.message), button('Try again', () => render()),
  native() && !window.API_BASE && button('Change server address', () => { keep('server', ''); return render() }, 'ghost'))], { slim: true })

async function render() {
  const mine = ++turn
  const [first = '', second, third] = parts()
  try {
    if (first === 'c' && second) {
      if (shared.link === second) { drawShared(second, third); return refresh() }
      show(skeleton(), { slim: true })
      const next = await call('link', { link: second })
      if (mine !== turn) return
      shared = { link: second, data: next }
      drawn = null
      return drawShared(second, third)
    }
    if (native() && !server()) return show(serverScreen(), { slim: true })
    if (!session.token) return await signInScreen(mine)
    if (!data) {
      try { data = JSON.parse(localStorage.getItem('cache')) } catch { data = null }
    }
    // Show what we already have at once, then quietly check for anything newer.
    if (data) { draw(); if (Date.now() - loadedAt > 10000) await refresh(); return }
    show(skeleton())
    await load()
    if (mine !== turn || !data) return
    drawn = null
    draw()
  } catch (error) {
    if (mine !== turn) return
    failed(error)
  }
}

/** Screens where nothing is being typed can be redrawn when the other device changed something. */
function quiet() {
  const [first = '', second] = parts()
  if (document.querySelector('.overlay, .modal-back')) return false
  if (['INPUT', 'SELECT'].includes(document.activeElement?.tagName)) return false
  if (first === 'c') return true
  if (session.role !== 'a') return first !== 'password'
  return second !== 'new' && (live.has(first) || first === 'customers' || first === 'catalog')
}

// Keeps the phone and the laptop showing the same data.
async function refresh() {
  const [first = '', second, third] = parts()
  if (document.hidden) return
  try {
    if (first === 'c' && second) {
      const next = await call('link', { link: second, rev: shared.link === second ? shared.data.rev : undefined })
      if (parts()[1] !== second || next.same) return
      shared = { link: second, data: next }
      return drawShared(second, third)
    }
    if (session.token && data && await load() && quiet()) draw()
  } catch (error) {
    if (first === 'c') { shared = { link: '', data: null }; failed(error) }
    else if (session.token) toast(error.message)
  }
}

function serverScreen() {
  const address = input({ type: 'url', required: true, placeholder: 'https://your-shop.vercel.app' })
  return [top('Cloth Financing', 'One time setup'), form(async () => {
    const value = address.value.trim().replace(/\/+$/, '')
    if (!value.startsWith('https://')) throw new Error('The address must start with https://')
    keep('server', value)
    await render()
  }, field('Website address of your shop', address), button('Continue', null, '', 'submit'))]
}

async function signInScreen(mine) {
  const status = await call('status')
  if (mine !== turn) return
  if (status.shop) document.title = status.shop
  const brand = h('div', { class: 'welcome' }, h('h1', {}, status.shop || 'Cloth Financing'), h('p', {}, status.needsSetup ? 'Set up your shop, only once' : 'Cloth sales, instalments and receipts in one place.'))
  const username = input({ required: true, autocomplete: 'username', autocapitalize: 'none' })
  const password = input({ type: 'password', required: true, autocomplete: status.needsSetup ? 'new-password' : 'current-password' })
  const shop = input({ required: true, maxlength: 80 })
  const code = input({ type: 'password', required: true, autocomplete: 'off' })
  const submit = async () => {
    const result = status.needsSetup
      ? await call('setup', { code: code.value, shop: shop.value, username: username.value, password: password.value })
      : await call('login', { username: username.value, password: password.value })
    signIn(result.token, result.role === 'admin' ? 'a' : 'c')
    forget()
    history.replaceState(null, '', '#/')
    await render()
  }
  root.className = ''
  bar = null
  drawn = null
  root.replaceChildren(h('main', { class: 'login' }, brand, status.needsSetup
    ? form(submit, field('Shop name', shop), field('Setup code (from your server settings)', code), field('Choose your login name', username), field('Choose a password (8 or more characters)', password), button('Create my shop', null, '', 'submit'))
    : form(submit, field('Name', username), field('Password', password), button('Sign in', null, '', 'submit'), h('p', { class: 'muted' }, 'Customers: use the name and password the shop gave you.'))))
}

const forget = () => { data = null; loadedAt = 0; latest++ }
window.addEventListener('hashchange', () => render())
wide.addEventListener('change', () => { if (data && quiet()) draw() })
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelector('.modal .back')?.click() })
window.addEventListener('signedout', () => { forget(); keep('cache', ''); history.replaceState(null, '', '#/'); render() })
document.addEventListener('visibilitychange', () => refresh())
setInterval(refresh, 30000)

window.Capacitor?.Plugins?.App?.addListener('backButton', () => {
  const overlay = document.querySelector('.overlay:not(.leaving)')
  const back = document.querySelector('.modal .back') || document.querySelector('.back:not(.remove)')
  if (overlay) (overlay.cancel ? overlay.cancel() : dismiss(overlay))
  else if (back) back.click()
  else if (parts()[0]) location.hash = '#/'
  else window.Capacitor.Plugins.App.exitApp()
})

render()
