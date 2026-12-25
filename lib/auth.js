import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto'

export const randomToken = () => randomBytes(32).toString('base64url')

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`
}

export function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(password, salt, 32), Buffer.from(hash, 'hex'))
}

const sign = (body, secret) => createHmac('sha256', secret).update(body).digest('base64url')

export function makeSession(data, secret) {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + 30 * 86400000 })).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

export function readSession(token, secret) {
  const [body, mac] = String(token || '').split('.')
  if (!body || !mac) return null
  const expected = Buffer.from(sign(body, secret))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  const data = JSON.parse(Buffer.from(body, 'base64url').toString())
  return data.exp > Date.now() ? data : null
}
