// The whole Clubwave server, running inside the browser for the static demo (Netlify / GitHub Pages).
// Same route code as server/; data lives in an in-browser SQLite (sql.js) and is saved on this device only.
// Only the made-up demo businesses exist here: /demo (Lakeside) and /cooper (Cooper Connect pitch copy).
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { useSqlJs, DatabaseSync } from './sqlite.js'
import cooperLogo from '../../server/pitch/cooper-logo.png'
import cooperTeamLogo from '../../server/pitch/cooper-team-logo.png'

useSqlJs(await initSqlJs({ locateFile: () => wasmUrl }))
const { openDemo, PITCHES, SCHEMA } = await import('../../server/db.js')
const { makeRoutes } = await import('../../server/routes.js')
const { readSettings, writeSettings, PRESETS } = await import('../../server/settings.js')
const { setTZ, today, addDays } = await import('../../server/dates.js')
const { guard, scrubForClient } = await import('../../server/auth.js')

const LOGOS = { cooper: { logo: cooperLogo, teamLogo: cooperTeamLogo } }
const KEY = (slug) => `clubwave-demo-db:${slug}`
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s) }
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

const tenants = new Map()
function tenant(slug) {
  if (tenants.has(slug)) return tenants.get(slug)
  if (slug !== 'demo' && !PITCHES[slug]) return null
  let db = null
  try { // pick up where this device left off, unless the saved copy is more than 5 days old
    const saved = localStorage.getItem(KEY(slug))
    if (saved) {
      db = new DatabaseSync(':memory:', unb64(saved)); db.exec(SCHEMA)
      const on = db.prepare("SELECT value FROM settings WHERE key='seeded_on'").get()?.value
      if (!on || on < addDays(today(), -5)) { db.close(); db = null }
    }
  } catch { db = null }
  if (!db) {
    db = openDemo(slug)
    if (LOGOS[slug]) writeSettings(db, { brand: { ...readSettings(db).brand, ...LOGOS[slug] } })
  }
  const t = { slug, demo: true, db, settings: readSettings(db), rename: () => {} }
  t.routes = makeRoutes(db, t)
  tenants.set(slug, t)
  return t
}
let saveTimer = null
const save = (t) => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY(t.slug), b64(t.db.export())) } catch { /* full or private mode: keep going in memory */ } }, 400) }
export const resetDemo = (slug) => { try { localStorage.removeItem(KEY(slug)) } catch {} }

const json = (code, body) => new Response(JSON.stringify(body ?? null), { status: code, headers: { 'content-type': 'application/json' } })
async function handle(method, url, bodyText) {
  const path = url.pathname, q = Object.fromEntries(url.searchParams)
  if (path === '/api/platform/status') return json(200, { ok: true, google: false, email: false, sms: false, kinds: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.label])) })
  if (path.startsWith('/api/platform/')) return json(400, { error: 'This is the demo. Sign-ups and sign-ins work in the full version.' })
  const m = path.match(/^\/api\/b\/([a-z0-9-]+)(\/.*)$/)
  const t = m && tenant(m[1])
  if (!t) return json(404, { error: 'We couldn\'t find that business' })
  const p2 = '/api' + m[2]
  const r = t.routes.find((x) => x.method === method && x.re.test(p2))
  if (!r) return json(404, { error: 'Not found' })
  let body = {}
  if (method !== 'GET' && bodyText) { try { body = JSON.parse(bodyText) || {} } catch { return json(400, { error: 'Bad request' }) } }
  setTZ(t.settings.tz)
  const ctx = { demo: true, token: null, ip: 'local', base: location.origin, account: null, role: null, staffId: null, famIds: [], isManager: false }
  try {
    const params = p2.match(r.re).groups || {}
    guard(ctx, method, p2, { q, p: params, b: body, db: t.db })
    let out = await r.fn(q, params, body, ctx)
    if (out?.__raw) return new Response(out.__raw.body, { status: 200, headers: { 'content-type': out.__raw.type } })
    out = scrubForClient(ctx, p2, out)
    if (method !== 'GET') { t.settings = readSettings(t.db); save(t) }
    return json(200, out)
  } catch (e) { if (!e.code) console.error(e); return json(e.code || 500, { error: e.code ? e.message : 'Something went wrong. Try again.' }) }
}

// Every /api/… call the app makes is answered right here instead of going over the network.
const realFetch = window.fetch.bind(window)
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
  return handle((init.method || 'GET').toUpperCase(), url, typeof init.body === 'string' ? init.body : null)
}
