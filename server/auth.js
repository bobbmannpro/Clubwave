// Passwords, sign-in sessions, and who is allowed to call what.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export const newToken = (n = 32) => randomBytes(n).toString('hex')
export function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(String(pw), salt, 64).toString('hex')}`
}
export function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  const a = Buffer.from(hash, 'hex'), b = scryptSync(String(pw), salt, 64)
  return a.length === b.length && timingSafeEqual(a, b)
}
export const passwordProblem = (pw) => (String(pw || '').length < 8 ? 'Use a password with at least 8 characters' : null)

// Sign-in attempts: 8 tries per 10 minutes per email+address
const tries = new Map()
export function throttle(key) {
  const now = Date.now(), t = (tries.get(key) || []).filter((x) => now - x < 10 * 60 * 1000)
  if (t.length >= 8) return false
  t.push(now); tries.set(key, t); return true
}

export function sessionFor(db, token) {
  if (!token) return null
  const s = db.prepare('SELECT * FROM sessions_auth WHERE token=?').get(token)
  if (!s || s.expires_at < new Date().toISOString()) return null
  const a = db.prepare('SELECT id,email,role,name,staff_id FROM accounts WHERE id=?').get(s.account_id)
  if (!a) return null
  const famIds = db.prepare('SELECT family_id FROM account_families WHERE account_id=?').all(a.id).map((r) => r.family_id)
  return { account: a, role: a.role, staffId: a.staff_id, famIds }
}
export function startSession(db, accountId) {
  const token = newToken()
  db.prepare('INSERT INTO sessions_auth (token,account_id,created_at,expires_at) VALUES (?,?,?,?)').run(token, accountId, new Date().toISOString(), new Date(Date.now() + 60 * 864e5).toISOString())
  return token
}

// ---------- access rules ----------
// Anyone (no sign-in needed)
const PUBLIC = [
  ['GET', /^\/api\/public$/], ['POST', /^\/api\/auth\/(login|signup|claim)$/], ['GET', /^\/api\/invite\/[^/]+$/],
  ['GET', /^\/api\/cal\/[^/]+\.ics$/], ['GET', /^\/api\/weather$/],
]
// Owner / manager only
const ADMIN = [[/.*/, /^\/api\/admin\//], ['PATCH', /^\/api\/settings$/], ['POST', /^\/api\/geocode$/], ['POST', /^\/api\/lessons\/reassign$/]]

const forbid = (msg = 'Not allowed') => { const e = new Error(msg); e.code = 403; throw e }

// Clients may only touch their own family. Each rule: [method, path regex, check(ctx, {q, p, b, db}) → true/false]
const own = (ctx, id) => ctx.famIds.includes(Number(id))
const famOf = (db, swimmerId) => db.prepare('SELECT family_id FROM swimmers WHERE id=?').get(swimmerId)?.family_id
const ownSwimmers = (ctx, db, ids) => ids.length > 0 && ids.every((id) => own(ctx, famOf(db, id)))
const ownLesson = (ctx, db, id) => db.prepare('SELECT s.family_id FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id WHERE ls.lesson_id=?').all(id).some((r) => own(ctx, r.family_id))
const CLIENT = [
  ['GET', /^\/api\/(bootstrap|auth\/me|plans|spa|open-times|slot|programs\/[^/]+|sessions\/\d+|lanes|spa\/open)$/, () => true],
  ['POST', /^\/api\/auth\/(logout|password)$/, () => true],
  ['POST', /^\/api\/series\/check$/, () => true],
  ['GET', /^\/api\/families\/(?<id>\d+)(\/billing|\/spa)?$/, (c, x) => own(c, x.p.id)],
  ['PATCH', /^\/api\/families\/(?<id>\d+)$/, (c, x) => { delete x.b.member_type; delete x.b.notes; delete x.b.status; delete x.b.plan_id; return own(c, x.p.id) }],
  ['POST', /^\/api\/families\/(?<id>\d+)\/(swimmers|guardians)$/, (c, x) => own(c, x.p.id)],
  ['PATCH', /^\/api\/swimmers\/(?<id>\d+)$/, (c, x) => { delete x.b.level; delete x.b.notes; return own(c, famOf(x.db, x.p.id)) }],
  [/PATCH|DELETE/, /^\/api\/guardians\/(?<id>\d+)$/, (c, x) => own(c, x.db.prepare('SELECT family_id FROM guardians WHERE id=?').get(x.p.id)?.family_id)],
  ['POST', /^\/api\/lessons$/, (c, x) => { x.b.override = false; x.b.bookedBy = c.account.name; return ownSwimmers(c, x.db, x.b.mode === 'split' ? (x.b.assignments || []).map((a) => a.swimmerId) : x.b.swimmerIds || []) }],
  ['POST', /^\/api\/lessons\/(?<id>\d+)\/cancel$/, (c, x) => ownLesson(c, x.db, x.p.id)],
  ['POST', /^\/api\/sessions\/\d+\/roster$/, (c, x) => { x.b.override = false; return ownSwimmers(c, x.db, [].concat(x.b.swimmerIds || x.b.swimmerId || [])) }],
  ['POST', /^\/api\/lanes$/, (c, x) => ownSwimmers(c, x.db, [x.b.swimmerId])],
  ['DELETE', /^\/api\/lanes\/(?<id>\d+)$/, (c, x) => own(c, famOf(x.db, x.db.prepare('SELECT swimmer_id FROM lane_bookings WHERE id=?').get(x.p.id)?.swimmer_id))],
  ['GET', /^\/api\/gx$/, (c, x) => !x.q.familyId || own(c, x.q.familyId)],
  ['POST', /^\/api\/gx\/book$/, (c, x) => { x.b.staff = false; return own(c, x.b.familyId) }],
  ['POST', /^\/api\/gx\/unbook$/, (c, x) => own(c, x.db.prepare('SELECT family_id FROM gx_bookings WHERE id=?').get(x.b.bookingId)?.family_id)],
  ['POST', /^\/api\/spa\/book$/, (c, x) => own(c, x.b.familyId)],
  ['POST', /^\/api\/spa\/(?<id>\d+)\/cancel$/, (c, x) => own(c, x.db.prepare('SELECT family_id FROM spa_bookings WHERE id=?').get(x.p.id)?.family_id)],
  ['POST', /^\/api\/tours$/, (c, x) => !x.b.familyId || own(c, x.b.familyId)],
]
const hit = (m, re, method, path) => (m instanceof RegExp ? m.test(method) : m === method) && re.test(path)

// Throws 401/403 unless this request is allowed. Demo businesses skip sign-in entirely.
export function guard(ctx, method, path, x) {
  if (ctx.demo) return
  if (PUBLIC.some(([m, re]) => hit(m, re, method, path))) return
  if (!ctx.account) { const e = new Error('Please sign in'); e.code = 401; throw e }
  if (ctx.role === 'client') {
    const rule = CLIENT.find(([m, re]) => hit(m, re, method, path))
    if (!rule) forbid()
    const p = { ...x.p, ...(path.match(rule[1]).groups || {}) }
    if (!rule[2](ctx, { ...x, p })) forbid()
    return
  }
  if (ADMIN.some(([m, re]) => hit(m, re, method, path)) && !ctx.isManager) forbid('Only the owner or a manager can change that')
}

// What a client is allowed to see in shared responses
export function scrubForClient(ctx, path, out) {
  if (ctx.demo || ctx.role !== 'client' || !out) return out
  if (path === '/api/bootstrap') {
    out.families = out.families.filter((f) => ctx.famIds.includes(f.id)); out.tags = []
    out.staff = out.staff.map(({ email, phone, ...s }) => s)
  }
  const mine = (roster) => roster.filter((r) => ctx.famIds.includes(r.family_id))
  // Lap lanes: clients see that a lane is taken, but only their own family's names
  if (path === '/api/lanes' && out.bookings) out.bookings = out.bookings.map((b) => (ctx.famIds.includes(b.family_id) ? b : { id: b.id, pool_id: b.pool_id, date: b.date, start_min: b.start_min, duration: b.duration, lane: b.lane, mine: false }))
  if (/^\/api\/sessions\/\d+/.test(path) && out.roster) { out.booked = out.roster.length; out.roster = mine(out.roster) }
  if (/^\/api\/programs\//.test(path) && out.sessions) out.sessions = out.sessions.map((s) => ({ ...s, booked: s.roster.length, roster: mine(s.roster) }))
  return out
}
