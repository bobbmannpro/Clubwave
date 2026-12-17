// node:sqlite's DatabaseSync, on top of sql.js (SQLite compiled to WebAssembly), for the in-browser demo.
let SQL = null
export const useSqlJs = (s) => { SQL = s }
const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)
const args = (a) => (a.length === 1 && a[0] && typeof a[0] === 'object' && !Array.isArray(a[0]) && !(a[0] instanceof Uint8Array)
  ? Object.fromEntries(Object.entries(a[0]).map(([k, v]) => [/^[:@$]/.test(k) ? k : ':' + k, clean(v)]))
  : a.map(clean))
export class DatabaseSync {
  constructor(_path, bytes) { this.db = new SQL.Database(bytes || undefined); this.cache = new Map() }
  exec(sql) { this.db.exec(sql.replace(/PRAGMA journal_mode\s*=\s*WAL;?/i, '')) }
  close() { this.cache.forEach((s) => s.free()); this.cache.clear(); this.db.close() }
  export() { return this.db.export() }
  prepare(sql) {
    const db = this.db, cache = this.cache
    const stmt = () => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); cache.set(sql, s) } return s }
    const rows = (a, one) => {
      const s = stmt(); const out = []
      try { s.bind(args(a)); while (s.step()) { out.push(s.getAsObject()); if (one) break } } finally { s.reset() }
      return out
    }
    return {
      all: (...a) => rows(a, false),
      get: (...a) => rows(a, true)[0],
      run: (...a) => {
        const s = stmt()
        try { s.bind(args(a)); s.step() } finally { s.reset() }
        return { changes: db.getRowsModified(), lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0].values[0][0] }
      },
    }
  }
}
