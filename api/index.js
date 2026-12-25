import { connect } from '../lib/db.js'
import { serve } from '../lib/http.js'

let db
const database = () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  return (db ||= connect(process.env.DATABASE_URL))
}

export default (req, res) => serve(req, res, database, process.env.SETUP_CODE)
