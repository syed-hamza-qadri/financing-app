import { h, call, session, signIn, server, keep, native, toast, top, card, field, input, button, form } from './core.js'
import { account, passwordScreen } from './account.js'
import { screens, narrow, live, useData } from './admin.js'

const root = document.getElementById('app')
const main = h('main', { class: 'page' })
let bar = null
let data = null
let stamp = ''
let loadedAt = 0
let latest = 0
let turn = 0
let drawn = null
const trail = []
let shared = { link: '', data: null }

const parts = () => location.hash.replace(/^#\/?/, '').split('/')

/** Puts a screen up. It animates only when the address changed, so fresh data never makes the page jump. */
function show(content, { nav = null, slim = false } = {}) {
  const route = location.hash || '#/'
  const moved = route !== drawn
  let motion = ''
  if (moved) {
    if (trail.at(-2) === route) { trail.pop(); motion = 'back-in' }
    else { motion = drawn === null || nav && route.split('/').length <= 2 ? 'rise' : 'forward'; trail.push(route) }
    if (trail.length > 30) trail.shift()
    document.querySelectorAll('.overlay').forEach((el) => el.remove())
  }
  const y = window.scrollY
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
  if (moved) {
    void main.offsetWidth
    main.classList.add(motion)
  }
  window.scrollTo(0, moved ? 0 : y)
}

const skeleton = () => [h('div', { class: 'skeleton tall' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })]

const LINKS = [['', '⌂', 'Home'], ['catalog', '▦', 'Catalog'], ['new', '+', 'New sale', 'add'], ['customers', '☺', 'Customers'], ['sales', '≡', 'Sales', 'extra'],
  ['reports', '▤', 'Reports', 'extra'], ['calc', '∑', 'Calculator', 'extra'], ['settings', '⚙', 'Settings', 'extra'], ['more', '⋯', 'More', 'more']]
function navBar(route) {
  const nav = bar || h('nav', { class: 'nav' }, h('span', { class: 'brand' }),
    LINKS.map(([to, icon, label, extra]) => h('a', { href: `#/${to}`, 'data-to': to, 'data-extra': extra || '' }, h('i', { 'aria-hidden': 'true' }, icon), label)))
  nav.querySelector('.brand').textContent = data.shop
  for (const a of nav.querySelectorAll('a')) a.className = `${a.dataset.extra} ${a.dataset.to === route ? 'on' : ''}`
  return nav
}

/** Asks the server for fresh data. Returns true if something changed. */
async function load() {
  const request = ++latest
  const token = session.token
  const next = await call(session.role === 'a' ? 'data' : 'me')
  if (request !== latest || token !== session.token) return false
  loadedAt = Date.now()
  const text = JSON.stringify(next)
  if (text === stamp) return false
  data = next
  stamp = text
  if (data.shop) document.title = data.shop
  keep('cache', text)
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
  show(screen(second, third), { nav: navBar(first), slim: narrow.has(first) })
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
      try { stamp = localStorage.getItem('cache') || ''; data = stamp ? JSON.parse(stamp) : null } catch { data = null }
    }
    // Show what we already have at once, then quietly check for anything newer.
    if (data) { draw(); if (Date.now() - loadedAt > 10000) await refresh(); return }
    show(skeleton())
    await load()
    if (mine !== turn || !data) return
    drawn = null
    draw()
  } catch (error) {
    if (mine !== turn || (!session.token && first !== 'c')) return
    failed(error)
  }
}

/** Screens where nothing is being typed can be redrawn when the other device changed something. */
function quiet() {
  const [first = '', second] = parts()
  if (document.querySelector('.overlay')) return false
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
      const next = await call('link', { link: second })
      if (parts()[1] !== second || JSON.stringify(next) === JSON.stringify(shared.data)) return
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
  const hero = h('div', { class: 'hero' }, h('b', {}, status.shop || 'Cloth Financing'), h('span', {}, status.needsSetup ? 'Set up your shop, only once' : 'Sign in to see your account'))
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
  root.replaceChildren(h('main', { class: 'login' }, hero, status.needsSetup
    ? form(submit, field('Shop name', shop), field('Setup code (from your server settings)', code), field('Choose your login name', username), field('Choose a password (8 or more characters)', password), button('Create my shop', null, '', 'submit'))
    : form(submit, field('Name', username), field('Password', password), button('Sign in', null, '', 'submit'), h('p', { class: 'muted' }, 'Customers: use the name and password the shop gave you.'))))
}

const forget = () => { data = null; stamp = ''; loadedAt = 0; latest++ }
window.addEventListener('hashchange', () => render())
window.addEventListener('signedout', () => { forget(); keep('cache', ''); history.replaceState(null, '', '#/'); render() })
document.addEventListener('visibilitychange', () => refresh())
setInterval(refresh, 30000)

window.Capacitor?.Plugins?.App?.addListener('backButton', () => {
  const overlay = document.querySelector('.overlay')
  const back = document.querySelector('.back')
  if (overlay) overlay.remove()
  else if (back) back.click()
  else if (parts()[0]) location.hash = '#/'
  else window.Capacitor.Plugins.App.exitApp()
})

render()
