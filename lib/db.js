import pg from 'pg'
pg.types.setTypeParser(20, Number)
pg.types.setTypeParser(1700, Number)

export function fromPool(pool) {
  return {
    q: async (text, params = []) => (await pool.query(text, params)).rows,
    exec: async (sql) => { await pool.query(sql) },
    tx: async (work) => {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await work(async (text, params = []) => (await client.query(text, params)).rows)
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {})
        throw error
      } finally {
        client.release()
      }
    }
  }
}

export function connect(url) {
  const pool = new pg.Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 15000, idleTimeoutMillis: 10000 })
  // The database closes idle connections when it sleeps. Without this, that would crash the server.
  pool.on('error', (error) => console.error('database connection closed:', error.message))
  return fromPool(pool)
}
