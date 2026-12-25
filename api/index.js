import { connect } from '../lib/db.js'
import { serve } from '../lib/http.js'
import { ApiError } from '../lib/api.js'

let db
const database = () => {
  if (!process.env.DATABASE_URL) throw new ApiError(500, 'DATABASE_URL is not set on the server')
  return (db ||= connect(process.env.DATABASE_URL))
}

export default (req, res) => serve(req, res, database, process.env.SETUP_CODE)
