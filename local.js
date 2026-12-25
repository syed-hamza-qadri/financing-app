// Runs the whole app on your own computer: node --env-file=.env local.js
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import api from './api/index.js'

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png' }

export function start(handler, port) {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    if (path === '/api') return handler(req, res)
    const file = join(root, normalize(path === '/' ? '/index.html' : path))
    try {
      const data = await readFile(file)
      res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
      res.end(data)
    } catch {
      res.statusCode = 404
      res.end('Not found')
    }
  }).listen(port)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start(api, 3000)
  console.log('Open http://localhost:3000')
}
