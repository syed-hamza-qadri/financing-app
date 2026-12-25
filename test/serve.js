import { start } from '../local.js'
import { serve } from '../lib/http.js'
import { memoryDb } from './pglite.js'
const db = await memoryDb()
start((req, res) => serve(req, res, () => db, 'code-123'), 3111)
