import { PGlite } from '@electric-sql/pglite'

export async function memoryDb() {
  const lite = new PGlite()
  const rows = (r) => r.rows.map((row) => ({ ...row }))
  return {
    q: async (t, p = []) => rows(await lite.query(t, p)),
    exec: async (sql) => { await lite.exec(sql) },
    tx: (work) => lite.transaction((trx) => work(async (t, p = []) => rows(await trx.query(t, p))))
  }
}
