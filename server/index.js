// Clubwave server. Plain Node http + built-in SQLite, no framework. Port 5174 (or $PORT).
//   /api/platform/…        create a business, sign in, server status
//   /api/b/<business>/…    everything for one business (its own database file)
//   /api/b/demo/…          the demo business (made-up data, no sign-in)
import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openRegistry, openBusiness, openDemo, PITCHES, businessExists } from './db.js'
import { makeRoutes } from './routes.js'
import { readSettings, writeSettings, PRESETS, defaults } from './settings.js'
import { setTZ, stamp } from './dates.js'
import { sessionFor, guard, scrubForClient, hashPassword, verifyPassword, passwordProblem, throttle, startSession } from './auth.js'
import { channels } from './notify.js'
import { googleReady, finishAuth, syncAll } from './google.js'

const PORT = Number(process.env.PORT || 5174)
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const registry = openRegistry()
const RESERVED = new Set(['demo', ...Object.keys(PITCHES), 'new', 'api', 'b', 'admin', 'login', 'signin', 'app', 'www', 'assets', 'platform', 'join'])
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ---------- businesses ----------
const tenants = new Map()
function tenant(slug) {
  if (tenants.has(slug)) return tenants.get(slug)
  const demo = slug === 'demo' || !!PITCHES[slug]
  if (!demo && (!registry.prepare('SELECT 1 FROM businesses WHERE slug=?').get(slug) || !businessExists(slug))) return null
  const db = demo ? openDemo(slug) : openBusiness(slug)
  const t = { slug, demo, db, settings: readSettings(db), syncTimer: null }
  t.rename = (name) => registry.prepare('UPDATE businesses SET name=? WHERE slug=?').run(name, slug)
  t.routes = makeRoutes(db, t)
  tenants.set(slug, t)
  return t
}
const err = (code, msg) => { const e = new Error(msg); e.code = code; return e }

function createBusiness(b, ip) {
  if (!throttle(`create|${ip}`)) throw err(429, 'Too many new businesses from here. Try again in a few minutes.')
  const name = String(b.business || '').trim(), owner = String(b.name || '').trim(), email = String(b.email || '').trim()
  if (name.length < 2) throw err(400, 'Enter your business name')
  if (owner.split(/\s+/).length < 2) throw err(400, 'Enter your first and last name')
  if (!EMAIL.test(email)) throw err(400, 'Enter a valid email')
  const prob = passwordProblem(b.password); if (prob) throw err(400, prob)
  const kind = PRESETS[b.kind] ? b.kind : 'other'
  let tz = 'America/Chicago'
  if (b.tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: b.tz }); tz = b.tz } catch {} }
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'business'
  let slug = base, n = 1
  while (RESERVED.has(slug) || registry.prepare('SELECT 1 FROM businesses WHERE slug=?').get(slug) || businessExists(slug)) slug = `${base}-${++n}`
  const db = openBusiness(slug)
  writeSettings(db, { ...defaults(kind), name, kind, tz })
  const settings = readSettings(db)
  db.prepare('INSERT INTO staff (id,name,title,tier,color,is_manager,email,phone,bookable,active,sort) VALUES (?,?,?,?,?,1,?,?,1,1,0)').run('owner', owner, 'Owner', settings.levels[0].id, '#0e9384', email, b.phone || null)
  db.prepare('INSERT INTO gx_instructors (id,name,bio,color) VALUES (?,?,?,?)').run('owner', owner, '', '#0e9384')
  const acc = Number(db.prepare('INSERT INTO accounts (email,pass_hash,role,name,staff_id,created_at) VALUES (?,?,?,?,?,?)').run(email, hashPassword(b.password), 'owner', owner, 'owner', stamp()).lastInsertRowid)
  registry.prepare('INSERT INTO businesses (slug,name,created_at) VALUES (?,?,?)').run(slug, name, new Date().toISOString())
  return { slug, name, token: startSession(db, acc), role: 'owner' }
}
// One sign-in box for everyone: finds every business where this email + password works
function platformLogin(b, ip) {
  const email = String(b.email || '').trim()
  if (!throttle(`plogin|${email.toLowerCase()}|${ip}`)) throw err(429, 'Too many tries. Wait 10 minutes and try again.')
  const out = []
  for (const r of registry.prepare('SELECT slug,name FROM businesses').all()) {
    const t = tenant(r.slug); if (!t) continue
    const acc = t.db.prepare('SELECT * FROM accounts WHERE email=?').get(email)
    if (acc && verifyPassword(b.password, acc.pass_hash)) out.push({ slug: r.slug, name: t.settings.name, role: acc.role, token: startSession(t.db, acc.id) })
  }
  if (!out.length) throw err(401, 'That email and password don\'t match')
  return out
}

// After any change, push to connected Google Calendars a few seconds later; also refresh busy time every 10 minutes
const queueSync = (t) => { if (!googleReady() || t.demo) return; clearTimeout(t.syncTimer); t.syncTimer = setTimeout(() => syncAll(t).catch(() => {}), 4000) }
setInterval(() => { if (googleReady()) for (const t of tenants.values()) syncAll(t).catch(() => {}) }, 10 * 60 * 1000).unref()

// ---------- server ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' }
async function readBody(req) {
  let raw = '', size = 0
  for await (const c of req) { size += c.length; if (size > 4_000_000) throw err(413, 'That upload is too large'); raw += c }
  if (!raw) return {}
  try { const j = JSON.parse(raw); return j && typeof j === 'object' && !Array.isArray(j) ? j : {} } catch { throw err(400, 'Bad request') }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const path = url.pathname
  // Each business gets its own "Add to Home Screen" name and start page (its app name, e.g. "Cooper Connect")
  const mf = path.match(/^\/b\/([a-z0-9-]+)\/manifest\.webmanifest$/)
  if (mf) {
    const t = tenant(mf[1]); if (!t) { res.writeHead(404); return res.end() }
    const n = t.settings.brand?.appName || t.settings.name
    res.writeHead(200, { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache' })
    return res.end(JSON.stringify({ name: n, short_name: n.length > 12 ? n.split(' ')[0] : n, start_url: `/b/${mf[1]}`, scope: `/b/${mf[1]}`, display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }] }))
  }
  if (!path.startsWith('/api/')) {
    let f = join(DIST, path === '/' ? 'index.html' : path)
    const asset = existsSync(f) && f.startsWith(DIST) && extname(f)
    if (!asset) f = join(DIST, 'index.html')
    if (!existsSync(f)) { res.writeHead(404); return res.end('Run "npm run dev" for development, or "npm start" to build and serve.') }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': asset && path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    return res.end(readFileSync(f))
  }
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body ?? null)) }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
  const base = process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`
  try {
    const q = Object.fromEntries(url.searchParams)
    // ----- platform -----
    if (path === '/api/platform/status') return send(200, { ok: true, google: googleReady(), ...channels(), kinds: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.label])) })
    if (path === '/api/platform/businesses' && req.method === 'POST') return send(200, createBusiness(await readBody(req), ip))
    if (path === '/api/platform/login' && req.method === 'POST') return send(200, platformLogin(await readBody(req), ip))
    if (path === '/api/google/callback') {
      const slug = String(q.state || '').split('.')[0], t = tenant(slug)
      if (!t) throw err(400, 'Unknown business')
      let note = 'connected'
      try { if (q.error) throw new Error(q.error); await finishAuth(t, q.state, q.code, base) } catch (e) { note = 'error:' + encodeURIComponent(e.message) }
      res.writeHead(302, { location: `/b/${slug}?gcal=${note}` }); return res.end()
    }
    // ----- one business -----
    const m = path.match(/^\/api\/b\/([a-z0-9-]+)(\/.*)$/)
    const t = m && tenant(m[1])
    if (!t) return send(404, { error: 'We couldn\'t find that business' })
    const p2 = '/api' + m[2]
    const r = t.routes.find((x) => x.method === req.method && x.re.test(p2))
    if (!r) return send(404, { error: 'Not found' })
    const body = req.method === 'GET' ? {} : await readBody(req)
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null
    setTZ(t.settings.tz)
    const s = t.demo ? null : sessionFor(t.db, token)
    const ctx = { demo: t.demo, token, ip, base, account: s?.account || null, role: s?.role || null, staffId: s?.staffId || null, famIds: s?.famIds || [] }
    ctx.isManager = ctx.role === 'owner' || (ctx.role === 'staff' && !!t.db.prepare('SELECT 1 FROM staff WHERE id=? AND is_manager=1 AND active=1').get(ctx.staffId))
    if (ctx.role === 'staff' && !t.db.prepare('SELECT 1 FROM staff WHERE id=? AND active=1').get(ctx.staffId)) throw err(401, 'This sign-in is no longer active')
    // Only a manager or the owner can book outside someone's set hours. Everyone else books what's open.
    if (!t.demo && ctx.role === 'staff' && !ctx.isManager && body && typeof body === 'object') { if (body.override) body.override = false; if (body.force && /^\/api\/(lessons|sessions)/.test(p2)) body.force = false }
    const params = p2.match(r.re).groups || {}
    guard(ctx, req.method, p2, { q, p: params, b: body, db: t.db })
    let out = await r.fn(q, params, body, ctx)
    if (out?.__raw) { res.writeHead(200, { 'content-type': out.__raw.type, 'cache-control': 'no-store' }); return res.end(out.__raw.body) }
    out = scrubForClient(ctx, p2, out)
    if (req.method !== 'GET') queueSync(t)
    send(200, out)
  } catch (e) { send(e.code || 500, { error: e.code ? e.message : 'Something went wrong on our side. Try again.' }); if (!e.code) console.error(e) }
}).listen(PORT, () => console.log(`Clubwave on http://localhost:${PORT}  (demo at /demo)`))
