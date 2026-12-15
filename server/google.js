// Google Calendar: (1) a private calendar feed any calendar app can subscribe to, and
// (2) two-way sync once a Google sign-in is set up with GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.
//   Clubwave → Google: lessons, blocked time, program sessions and classes appear on the coach's Google Calendar.
//   Google → Clubwave: events on the Google Calendar show up as busy time, so nobody can book over them.
import { createHash } from 'node:crypto'
import { today, addDays, dow, stamp } from './dates.js'
import { newToken } from './auth.js'

const API = process.env.GOOGLE_API_BASE || 'https://www.googleapis.com'
const OAUTH = process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com'
const AUTH_PAGE = process.env.GOOGLE_AUTH_PAGE || 'https://accounts.google.com/o/oauth2/v2/auth'
export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

// ---------- everything on one staff member's schedule, as calendar events ----------
export function eventsFor(db, staffId, { from = addDays(today(), -1), days = 90 } = {}) {
  const to = addDays(from, days), out = []
  const ev = (key, date, start, dur, summary, description = '', location = '') => out.push({ key, date, start, end: start + dur, summary, description, location })
  const place = (id) => (id ? db.prepare('SELECT name FROM pools WHERE id=?').get(id)?.name || '' : '')
  for (const l of db.prepare("SELECT l.*, s.name AS service FROM lessons l LEFT JOIN services s ON s.id=l.service_id WHERE l.staff_id=? AND l.status='booked' AND l.date BETWEEN ? AND ?").all(staffId, from, to)) {
    const who = db.prepare('SELECT s.name, f.parent, f.phone FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id JOIN families f ON f.id=s.family_id WHERE ls.lesson_id=?').all(l.id)
    const contacts = [...new Set(who.map((w) => `${w.parent} ${w.phone || ''}`.trim()))].join('\n')
    ev(`L${l.id}`, l.date, l.start_min, l.duration, `${who.map((w) => w.name).join(' + ') || 'Appointment'} · ${l.service || ''}`.replace(/ · $/, ''), [contacts, l.notes].filter(Boolean).join('\n\n'), place(l.pool_id))
  }
  for (const b of db.prepare('SELECT * FROM blocks WHERE staff_id=? AND date BETWEEN ? AND ?').all(staffId, from, to)) ev(`B${b.id}`, b.date, b.start_min, b.end_min - b.start_min, b.title || 'Blocked', b.notes || '')
  for (const s of db.prepare('SELECT s.*, p.name AS program FROM sessions s JOIN programs p ON p.id=s.program_id WHERE s.coach_id=? AND s.date BETWEEN ? AND ?').all(staffId, from, to)) ev(`S${s.id}`, s.date, s.start_min, s.duration, `${s.program}${s.label ? ` · ${s.label}` : ''}`, '', place(s.pool_id))
  const classes = db.prepare('SELECT * FROM gx_classes WHERE instructor_id=? AND active=1').all(staffId)
  if (classes.length) for (let i = 0; i <= 28; i++) {
    const d = addDays(today(), i)
    for (const c of classes.filter((x) => x.dow === dow(d))) if (!db.prepare('SELECT 1 FROM gx_cancellations WHERE class_id=? AND date=?').get(c.id, d)) ev(`C${c.id}-${d}`, d, c.start_min, c.duration, c.name, c.description || '')
  }
  return out
}

// ---------- calendar feed (.ics) ----------
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
export function icsFeed(db, staffId, settings) {
  const tz = settings.tz, st = db.prepare('SELECT name FROM staff WHERE id=?').get(staffId)
  const dt = (date, min) => `${date.replace(/-/g, '')}T${hhmm(min).replace(':', '')}00`
  const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Clubwave//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(`${settings.name} · ${st?.name || ''}`)}`, `X-WR-TIMEZONE:${tz}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M']
  for (const e of eventsFor(db, staffId, { from: addDays(today(), -30), days: 210 })) {
    lines.push('BEGIN:VEVENT', `UID:${e.key}-${staffId}@clubwave`, `DTSTAMP:${now}`, `DTSTART;TZID=${tz}:${dt(e.date, e.start)}`, `DTEND;TZID=${tz}:${dt(e.date, Math.min(e.end, 1439))}`, `SUMMARY:${esc(e.summary)}`)
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`)
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}
export function calToken(db, staffId, fresh = false) {
  const row = db.prepare('SELECT cal_token FROM staff_private WHERE staff_id=?').get(staffId)
  if (row?.cal_token && !fresh) return row.cal_token
  const tok = newToken(20)
  db.prepare('INSERT INTO staff_private (staff_id,cal_token) VALUES (?,?) ON CONFLICT(staff_id) DO UPDATE SET cal_token=excluded.cal_token').run(staffId, tok)
  return tok
}

// ---------- Google sign-in ----------
export function authUrl(db, slug, staffId, base) {
  const state = `${slug}.${newToken(12)}`
  db.prepare('DELETE FROM oauth_states WHERE created_at<?').run(new Date(Date.now() - 36e5).toISOString())
  db.prepare('INSERT INTO oauth_states (state,staff_id,created_at) VALUES (?,?,?)').run(state, staffId, new Date().toISOString())
  return `${AUTH_PAGE}?` + new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${base}/api/google/callback`, response_type: 'code', access_type: 'offline', prompt: 'consent',
    scope: 'openid email https://www.googleapis.com/auth/calendar.events', state })
}
const tokenCall = async (params) => {
  const r = await fetch(`${OAUTH}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error_description || j.error || `Google said ${r.status}`)
  return j
}
export async function finishAuth(tenant, state, code, base) {
  const db = tenant.db, row = db.prepare('SELECT * FROM oauth_states WHERE state=?').get(state)
  if (!row) throw new Error('That Google sign-in link expired. Try connecting again.')
  db.prepare('DELETE FROM oauth_states WHERE state=?').run(state)
  const j = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: `${base}/api/google/callback` })
  if (!j.refresh_token) throw new Error('Google did not grant ongoing access. Remove Clubwave under your Google account\'s third-party access, then connect again.')
  let email = ''
  try { email = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString()).email || '' } catch {}
  db.prepare(`INSERT INTO staff_private (staff_id,g_refresh,g_email,g_connected_at,g_error) VALUES (?,?,?,?,NULL)
    ON CONFLICT(staff_id) DO UPDATE SET g_refresh=excluded.g_refresh, g_email=excluded.g_email, g_connected_at=excluded.g_connected_at, g_error=NULL`).run(row.staff_id, j.refresh_token, email, stamp())
  syncStaff(tenant, row.staff_id).catch(() => {})
  return row.staff_id
}
export function disconnect(db, staffId) {
  db.prepare('UPDATE staff_private SET g_refresh=NULL, g_email=NULL, g_error=NULL WHERE staff_id=?').run(staffId)
  db.prepare('DELETE FROM gcal_events WHERE staff_id=?').run(staffId)
  db.prepare("DELETE FROM ext_busy WHERE staff_id=? AND source='google'").run(staffId)
}

// ---------- sync ----------
const access = new Map() // refresh token → { token, until }
async function accessToken(refresh) {
  const hit = access.get(refresh)
  if (hit && hit.until > Date.now() + 60000) return hit.token
  const j = await tokenCall({ grant_type: 'refresh_token', refresh_token: refresh })
  access.set(refresh, { token: j.access_token, until: Date.now() + (j.expires_in || 3000) * 1000 })
  return j.access_token
}
const localParts = (isoStr, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(isoStr)).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) }
}
export async function syncStaff(tenant, staffId) {
  const db = tenant.db, tz = tenant.settings.tz
  const priv = db.prepare('SELECT * FROM staff_private WHERE staff_id=?').get(staffId)
  if (!googleReady() || !priv?.g_refresh) return { skipped: true }
  try {
    const tok = await accessToken(priv.g_refresh)
    const g = async (method, path, body) => {
      const r = await fetch(`${API}/calendar/v3/calendars/primary${path}`, { method, signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      if (r.status === 404 || r.status === 410) return null
      if (!r.ok) throw new Error(`Google Calendar said ${r.status}`)
      return r.status === 204 ? {} : r.json()
    }
    // Clubwave → Google
    const want = eventsFor(db, staffId), have = new Map(db.prepare('SELECT * FROM gcal_events WHERE staff_id=?').all(staffId).map((r) => [r.key, r]))
    let pushed = 0
    for (const e of want) {
      const body = { summary: e.summary, description: e.description, location: e.location, start: { dateTime: `${e.date}T${hhmm(e.start)}:00`, timeZone: tz }, end: { dateTime: `${e.date}T${hhmm(Math.min(e.end, 1439))}:00`, timeZone: tz },
        extendedProperties: { private: { clubwave: e.key } } }
      const hash = createHash('sha1').update(JSON.stringify(body)).digest('hex'), old = have.get(e.key)
      have.delete(e.key)
      if (old?.hash === hash) continue
      let res = old ? await g('PATCH', `/events/${old.event_id}`, body) : null
      if (!res) res = await g('POST', '/events', body)
      if (res?.id) { db.prepare('INSERT OR REPLACE INTO gcal_events (staff_id,key,event_id,hash) VALUES (?,?,?,?)').run(staffId, e.key, res.id, hash); pushed++ }
    }
    for (const old of have.values()) { await g('DELETE', `/events/${old.event_id}`); db.prepare('DELETE FROM gcal_events WHERE staff_id=? AND key=?').run(staffId, old.key) }
    // Google → Clubwave (busy time)
    const from = today(), q = new URLSearchParams({ timeMin: new Date(Date.now() - 864e5).toISOString(), timeMax: new Date(Date.now() + 60 * 864e5).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '500' })
    const list = await g('GET', `/events?${q}`)
    const busy = []
    for (const it of list?.items || []) {
      if (it.status === 'cancelled' || it.transparency === 'transparent' || it.extendedProperties?.private?.clubwave || !it.start?.dateTime || !it.end?.dateTime) continue
      const a = localParts(it.start.dateTime, tz), b = localParts(it.end.dateTime, tz)
      if (a.date < addDays(from, -1)) continue
      busy.push([a.date, a.min, b.date === a.date ? b.min : 1440, it.summary || 'Busy'])
    }
    db.exec('BEGIN')
    try {
      db.prepare("DELETE FROM ext_busy WHERE staff_id=? AND source='google'").run(staffId)
      const ins = db.prepare("INSERT INTO ext_busy (staff_id,date,start_min,end_min,title,source) VALUES (?,?,?,?,?,'google')")
      for (const [d, s, e, t] of busy) if (e > s) ins.run(staffId, d, s, e, String(t).slice(0, 80))
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
    db.prepare('UPDATE staff_private SET g_error=NULL, g_synced_at=? WHERE staff_id=?').run(stamp(), staffId)
    return { pushed, busy: busy.length }
  } catch (e) {
    db.prepare('UPDATE staff_private SET g_error=? WHERE staff_id=?').run(String(e.message).slice(0, 200), staffId)
    return { error: e.message }
  }
}
export async function syncAll(tenant) {
  if (!googleReady() || tenant.demo) return
  for (const r of tenant.db.prepare('SELECT staff_id FROM staff_private WHERE g_refresh IS NOT NULL').all()) await syncStaff(tenant, r.staff_id)
}
