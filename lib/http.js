import { handle, ApiError } from './api.js'

import { gzipSync } from 'node:zlib'

const parse = (raw) => {
  try { return JSON.parse(raw) } catch { throw new ApiError('The request could not be read') }
}

export async function serve(req, res, db, setupCode) {
  // Sessions travel in the Authorization header, not in cookies, so other sites cannot act for a signed in user.
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  const reply = (status, data) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    const json = JSON.stringify(data)
    // The shop's records grow with every sale. Sent compressed, they stay well under the host's size limit.
    if (json.length > 4096 && String(req.headers['accept-encoding'] || '').includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip')
      return res.end(gzipSync(json))
    }
    res.end(json)
  }
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end() }
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })
  try {
    let body = req.body
    if (body === undefined) {
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 1200000) return reply(413, { error: 'Too large' })
      }
      body = parse(raw || '{}')
    } else if (typeof body === 'string') body = parse(body)
    const token = String(req.headers.authorization || '').replace(/^Bearer /, '')
    const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown')
    reply(200, await handle({ db: db(), token, ip, setupCode }, body))
  } catch (error) {
    if (error instanceof ApiError) return reply(error.status, { error: error.message })
    console.error(error)
    reply(500, { error: 'Server error. Please try again.' })
  }
}
