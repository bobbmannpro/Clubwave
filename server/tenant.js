// Routes every real business needs on top of scheduling: settings, sign-in, families & guardians,
// availability (weekly hours + one-off days), blocked time, the Settings editors, and calendar sync.
import { hashPassword, verifyPassword, passwordProblem, throttle, startSession, newToken } from './auth.js'
import { writeSettings, PRESETS, FEATURES } from './settings.js'
import { today, addDays, dow, fmtTime, stamp } from './dates.js'
import { availWindows } from './logic.js'
import { geocode } from './weather.js'
import { channels, deliver } from './notify.js'
import { googleReady, icsFeed, calToken, authUrl, disconnect, syncStaff } from './google.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const digits = (s) => String(s || '').replace(/\D/g, '')
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)

export function tenantRoutes({ route, all, get, run, tx, bad, log, db, tenant }) {
  const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e }
  const S = () => tenant.settings
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= '1900-01-01' && d <= today() && !Number.isNaN(Date.parse(d))
  const canManage = (ctx) => ctx.demo || ctx.isManager
  const ownStaff = (ctx, staffId) => { if (!ctx.demo && !ctx.isManager && ctx.staffId !== staffId) fail(403, 'You can only change your own schedule') }
  const newId = (table, name) => { const base = slugify(name) || 'item'; let id = base, n = 1; while (get(`SELECT 1 FROM ${table} WHERE id=?`, id)) id = `${base}-${++n}`; return id }

  // ---------- business settings ----------
  route('GET', '/api/public', () => { const s = S(); return { name: s.name, kind: s.kind, terms: s.terms, demo: !!tenant.demo, slug: tenant.slug, features: s.features, brand: s.brand } })
  route('GET', '/api/settings', () => ({ settings: S(), presets: PRESETS, featureList: FEATURES, channels: channels(), google: googleReady() }))
  route('PATCH', '/api/settings', (q, p, b) => {
    if (b.name !== undefined && String(b.name).trim().length < 2) bad('Enter your business name')
    if (b.tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: b.tz }) } catch { bad('Unknown time zone') } }
    if (b.brand) {
      const c = b.brand.color, l = b.brand.logo
      if (c !== undefined && !/^#[0-9a-f]{6}$/i.test(c)) bad('Pick a color')
      if (b.brand.tint != null && b.brand.tint !== '' && !/^#[0-9a-f]{6}$/i.test(b.brand.tint)) bad('Pick a second color')
      if (b.brand.tint === '') b.brand.tint = null
      const tl = b.brand.teamLogo
      if (tl != null && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(tl) || tl.length > 500000)) bad('Use a PNG or JPG team logo under about 350 KB')
      if (b.brand.appName != null) { b.brand.appName = String(b.brand.appName).trim().slice(0, 30) || null }
      if (l != null && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l) || l.length > 500000)) bad('Use a PNG or JPG logo under about 350 KB')
    }
    if (b.levels) { if (!Array.isArray(b.levels) || !b.levels.length) bad('Keep at least one price level'); b.levels = b.levels.map((l) => ({ id: l.id || slugify(l.name) || newToken(3), name: String(l.name || '').trim() || 'Level' })) }
    tenant.settings = writeSettings(db, b)
    if (b.name) tenant.rename?.(tenant.settings.name)
    return tenant.settings
  })
  route('POST', '/api/geocode', async (q, p, b) => { if (String(b.q || '').trim().length < 2) bad('Type a city or ZIP code'); try { return await geocode(b.q.trim()) } catch { bad('Couldn\'t look that up right now. Try again in a minute.') } })

  // ---------- sign-in ----------
  const sessionOut = (acc) => ({ token: startSession(db, acc.id), role: acc.role, name: acc.name })
  route('POST', '/api/auth/login', (q, p, b, ctx) => {
    const email = String(b.email || '').trim()
    if (!throttle(`${tenant.slug}|${email.toLowerCase()}|${ctx.ip}`)) fail(429, 'Too many tries. Wait 10 minutes and try again.')
    const acc = get('SELECT * FROM accounts WHERE email=?', email)
    if (!acc || !verifyPassword(b.password, acc.pass_hash)) fail(401, 'That email and password don\'t match')
    return sessionOut(acc)
  })
  route('GET', '/api/auth/me', (q, p, b, ctx) => (ctx.account ? { ...ctx.account, famIds: ctx.famIds, isManager: ctx.isManager } : null))
  route('POST', '/api/auth/logout', (q, p, b, ctx) => { if (ctx.token) run('DELETE FROM sessions_auth WHERE token=?', ctx.token); return { ok: true } })
  route('POST', '/api/auth/password', (q, p, b, ctx) => {
    if (!ctx.account) fail(401, 'Please sign in')
    const acc = get('SELECT * FROM accounts WHERE id=?', ctx.account.id)
    if (!verifyPassword(b.current, acc.pass_hash)) bad('Your current password isn\'t right')
    const prob = passwordProblem(b.next); if (prob) bad(prob)
    run('UPDATE accounts SET pass_hash=? WHERE id=?', hashPassword(b.next), acc.id)
    run('DELETE FROM sessions_auth WHERE account_id=? AND token!=?', acc.id, ctx.token || '')
    return { ok: true }
  })

  // ---------- families, people and guardians ----------
  const fullName = (name, parent) => (name.trim().includes(' ') ? name.trim() : `${name.trim()} ${parent.split(/\s+/).slice(-1)[0]}`)
  function createFamily(b, { needEmail, who }) {
    const parent = String(b.parent || '').trim(), phone = String(b.phone || '').trim(), email = String(b.email || '').trim()
    if (parent.split(/\s+/).length < 2) bad(`Enter ${who} first and last name`)
    if (digits(phone).length < 10) bad('Enter a 10-digit mobile number')
    if ((needEmail || email) && !EMAIL.test(email)) bad('Enter a valid email')
    if (email && get('SELECT 1 FROM families WHERE lower(email)=lower(?)', email)) bad('That email is already on file here')
    const kids = (b.swimmers || []).filter((k) => String(k.name || '').trim())
    for (const k of kids) if (!dateOk(k.birthdate)) bad(`Enter a birthday for ${k.name.trim().split(' ')[0]}`)
    if (b.self && !dateOk(b.birthdate)) bad(`Enter ${who} birthday`)
    if (!kids.length && !b.self) bad(`Add at least one ${S().terms.client}`)
    const g2 = String(b.guardian2?.name || '').trim() ? b.guardian2 : null
    if (g2 && digits(g2.phone).length < 10 && !EMAIL.test(g2.email || '')) bad('Add a phone number or email for the second parent / guardian')
    return tx(() => {
      const fid = Number(run('INSERT INTO families (parent,email,phone,member_since,member_type,address,emergency_name,emergency_phone,notes) VALUES (?,?,?,?,?,?,?,?,?)', parent, email || null, phone, today(),
        b.memberType === 'nonmember' ? 'nonmember' : 'member', b.address || null, b.emergency_name || null, b.emergency_phone || null, b.notes || null).lastInsertRowid)
      if (b.self) run('INSERT INTO swimmers (family_id,name,birthdate,birth_year,level) VALUES (?,?,?,?,?)', fid, parent, b.birthdate, Number(b.birthdate.slice(0, 4)), 'Adult')
      for (const k of kids) run('INSERT INTO swimmers (family_id,name,birthdate,birth_year,medical) VALUES (?,?,?,?,?)', fid, fullName(k.name, parent), k.birthdate, Number(k.birthdate.slice(0, 4)), k.medical || null)
      if (g2) run('INSERT INTO guardians (family_id,name,relation,phone,email) VALUES (?,?,?,?,?)', fid, g2.name.trim(), g2.relation || null, g2.phone || null, g2.email || null)
      return fid
    })
  }
  // Staff adds a family
  route('POST', '/api/families', (q, p, b) => { const id = createFamily(b, { needEmail: false, who: 'the parent or guardian\'s' }); log(b.by, `Added ${b.parent}`); return { id } })
  // A new client signs themselves up
  route('POST', '/api/auth/signup', (q, p, b, ctx) => {
    if (!throttle(`signup|${tenant.slug}|${ctx.ip}`)) fail(429, 'Too many sign-ups from here. Try again in a few minutes.')
    const prob = passwordProblem(b.password); if (prob) bad(prob)
    const email = String(b.email || '').trim()
    if (get('SELECT 1 FROM accounts WHERE email=?', email)) bad('There\'s already an account with that email. Sign in instead.')
    if (get('SELECT 1 FROM families WHERE lower(email)=lower(?)', email)) bad(`${S().name} already has that email on file. Ask them for your invite link to finish setting up your account.`)
    const fid = createFamily(b, { needEmail: true, who: 'your' })
    const acc = Number(run('INSERT INTO accounts (email,pass_hash,role,name,created_at) VALUES (?,?,?,?,?)', email, hashPassword(b.password), 'client', b.parent.trim(), stamp()).lastInsertRowid)
    run('INSERT INTO account_families VALUES (?,?)', acc, fid)
    log(b.parent, 'Signed up')
    return { ...sessionOut({ id: acc, role: 'client', name: b.parent.trim() }), familyId: fid }
  })
  route('PATCH', '/api/families/:id', (q, p, b) => {
    const f = get('SELECT * FROM families WHERE id=?', p.id) || fail(404, 'Family not found')
    if (b.parent !== undefined && String(b.parent).trim().split(/\s+/).length < 2) bad('Enter a first and last name')
    if (b.phone !== undefined && digits(b.phone).length < 10) bad('Enter a 10-digit mobile number')
    if (b.email && !EMAIL.test(b.email)) bad('Enter a valid email')
    if (b.email && get('SELECT 1 FROM families WHERE lower(email)=lower(?) AND id!=?', b.email, f.id)) bad('That email is already on file here')
    for (const k of ['parent', 'email', 'phone', 'address', 'emergency_name', 'emergency_phone', 'notes', 'member_type']) if (b[k] !== undefined) run(`UPDATE families SET ${k}=? WHERE id=?`, typeof b[k] === 'string' ? b[k].trim() || null : b[k], f.id)
    return get('SELECT * FROM families WHERE id=?', f.id)
  })
  route('POST', '/api/families/:id/guardians', (q, p, b) => {
    if (String(b.name || '').trim().split(/\s+/).length < 2) bad('Enter a first and last name')
    if (digits(b.phone).length < 10 && !EMAIL.test(b.email || '')) bad('Add a phone number or email')
    return { id: Number(run('INSERT INTO guardians (family_id,name,relation,phone,email) VALUES (?,?,?,?,?)', p.id, b.name.trim(), b.relation || null, b.phone || null, b.email || null).lastInsertRowid) }
  })
  route('PATCH', '/api/guardians/:id', (q, p, b) => { for (const k of ['name', 'relation', 'phone', 'email']) if (b[k] !== undefined) run(`UPDATE guardians SET ${k}=? WHERE id=?`, b[k] || null, p.id); return { ok: true } })
  route('DELETE', '/api/guardians/:id', (q, p) => { run('DELETE FROM guardians WHERE id=?', p.id); return { ok: true } })
  route('PATCH', '/api/swimmers/:id', (q, p, b) => {
    const s = get('SELECT * FROM swimmers WHERE id=?', p.id) || fail(404, 'Not found')
    if (b.name !== undefined && !String(b.name).trim()) bad('Name required')
    if (b.birthdate !== undefined) { if (!dateOk(b.birthdate)) bad('Enter a valid birthday'); run('UPDATE swimmers SET birthdate=?, birth_year=? WHERE id=?', b.birthdate, Number(b.birthdate.slice(0, 4)), s.id) }
    for (const k of ['name', 'level', 'notes', 'medical']) if (b[k] !== undefined) run(`UPDATE swimmers SET ${k}=? WHERE id=?`, String(b[k]).trim() || null, s.id)
    return get('SELECT * FROM swimmers WHERE id=?', s.id)
  })
  route('DELETE', '/api/swimmers/:id', (q, p) => {
    if (get('SELECT 1 FROM lesson_swimmers WHERE swimmer_id=?', p.id) || get('SELECT 1 FROM session_roster WHERE swimmer_id=?', p.id)) bad('This person has bookings on record, so they can\'t be removed.')
    run('DELETE FROM lane_bookings WHERE swimmer_id=?', p.id); run('DELETE FROM swimmers WHERE id=?', p.id); return { ok: true }
  })

  // ---------- invites: a one-time link the business sends so a parent (or staff member) can set a password ----------
  const invite = (kind, o) => { const token = newToken(18); run('INSERT INTO invites (token,kind,family_id,staff_id,account_id,email,expires_at) VALUES (?,?,?,?,?,?,?)', token, kind, o.family_id || null, o.staff_id || null, o.account_id || null, o.email || null, new Date(Date.now() + 14 * 864e5).toISOString()); return token }
  const liveInvite = (token) => { const i = get('SELECT * FROM invites WHERE token=?', token); if (!i || i.used_at || i.expires_at < new Date().toISOString()) fail(404, 'This link has expired or was already used. Ask for a new one.'); return i }
  route('POST', '/api/families/:id/invite', async (q, p, b) => {
    const f = get('SELECT * FROM families WHERE id=?', p.id) || fail(404, 'Family not found')
    const acc = get('SELECT a.* FROM accounts a JOIN account_families af ON af.account_id=a.id WHERE af.family_id=?', f.id)
    const token = acc ? invite('reset', { account_id: acc.id, email: acc.email }) : invite('family', { family_id: f.id, email: f.email })
    const path = `/b/${tenant.slug}/join/${token}`, first = f.parent.split(' ')[0]
    const text = acc ? `Hi ${first}, here's a link to reset your ${S().name} password: ` : `Hi ${first}, here's your link to set up your ${S().name} account so you can book and manage ${S().terms.lessons} online: `
    let emailed = false
    if (b.email && f.email && channels().email) emailed = (await deliver(db, { channel: 'email', to: f.email, subject: `Your ${S().name} account`, body: text + (b.origin || '') + path, familyId: f.id })) === 'sent'
    return { path, text, kind: acc ? 'reset' : 'family', phone: f.phone, email: f.email, emailed }
  })
  route('POST', '/api/admin/staff/:id/invite', (q, p) => {
    const st = get('SELECT * FROM staff WHERE id=?', p.id) || fail(404, 'Not found')
    const acc = get('SELECT * FROM accounts WHERE staff_id=?', st.id)
    const token = acc ? invite('reset', { account_id: acc.id, email: acc.email }) : invite('staff', { staff_id: st.id, email: st.email })
    return { path: `/b/${tenant.slug}/join/${token}`, kind: acc ? 'reset' : 'staff', phone: st.phone, email: st.email, text: acc ? `Here's a link to reset your ${S().name} password: ` : `Hi ${st.name.split(' ')[0]}, set up your ${S().name} staff sign-in here: ` }
  })
  route('GET', '/api/invite/:token', (q, p) => {
    const i = liveInvite(p.token)
    const name = i.kind === 'family' ? get('SELECT parent FROM families WHERE id=?', i.family_id)?.parent : i.kind === 'staff' ? get('SELECT name FROM staff WHERE id=?', i.staff_id)?.name : get('SELECT name FROM accounts WHERE id=?', i.account_id)?.name
    return { kind: i.kind, name, email: i.email || '', business: S().name, hasAccount: i.kind === 'family' && !!i.email && !!get('SELECT 1 FROM accounts WHERE email=?', i.email) }
  })
  route('POST', '/api/auth/claim', (q, p, b, ctx) => {
    if (!throttle(`claim|${tenant.slug}|${ctx.ip}`)) fail(429, 'Too many tries. Wait a few minutes.')
    const i = liveInvite(b.token), done = () => run('UPDATE invites SET used_at=? WHERE token=?', stamp(), i.token)
    if (i.kind === 'reset') {
      const prob = passwordProblem(b.password); if (prob) bad(prob)
      run('UPDATE accounts SET pass_hash=? WHERE id=?', hashPassword(b.password), i.account_id); run('DELETE FROM sessions_auth WHERE account_id=?', i.account_id); done()
      return sessionOut(get('SELECT * FROM accounts WHERE id=?', i.account_id))
    }
    const email = String(b.email || i.email || '').trim()
    if (!EMAIL.test(email)) bad('Enter your email')
    const existing = get('SELECT * FROM accounts WHERE email=?', email)
    if (i.kind === 'family') {
      // An existing client account can take on another family (two households, a grandparent, a nanny…)
      if (existing) {
        if (existing.role !== 'client' || !verifyPassword(b.password, existing.pass_hash)) bad('That email already has an account here. Enter its password to add this family to it.')
        run('INSERT OR IGNORE INTO account_families VALUES (?,?)', existing.id, i.family_id); done(); return sessionOut(existing)
      }
      const prob = passwordProblem(b.password); if (prob) bad(prob)
      const f = get('SELECT * FROM families WHERE id=?', i.family_id)
      const id = Number(run('INSERT INTO accounts (email,pass_hash,role,name,created_at) VALUES (?,?,?,?,?)', email, hashPassword(b.password), 'client', f.parent, stamp()).lastInsertRowid)
      run('INSERT INTO account_families VALUES (?,?)', id, f.id)
      if (!f.email) run('UPDATE families SET email=? WHERE id=?', email, f.id)
      done(); return sessionOut({ id, role: 'client', name: f.parent })
    }
    if (existing) bad('That email already has a sign-in here. Use a different email.')
    const prob = passwordProblem(b.password); if (prob) bad(prob)
    const st = get('SELECT * FROM staff WHERE id=?', i.staff_id)
    const id = Number(run('INSERT INTO accounts (email,pass_hash,role,name,staff_id,created_at) VALUES (?,?,?,?,?,?)', email, hashPassword(b.password), 'staff', st.name, st.id, stamp()).lastInsertRowid)
    if (!st.email) run('UPDATE staff SET email=? WHERE id=?', email, st.id)
    done(); return sessionOut({ id, role: 'staff', name: st.name })
  })

  // ---------- availability: weekly hours + hours for one specific date ----------
  const windowsOk = (w) => Array.isArray(w) && w.every(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b <= 1440 && b > a)
  const outside = (staffId, date) => {
    const wins = availWindows(db, staffId, date)
    return all("SELECT l.id, l.start_min, l.duration, (SELECT group_concat(s.name, ', ') FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id WHERE ls.lesson_id=l.id) AS who FROM lessons l WHERE l.staff_id=? AND l.date=? AND l.status='booked'", staffId, date)
      .filter((l) => !wins.some(([a, b]) => l.start_min >= a && l.start_min + l.duration <= b))
  }
  route('GET', '/api/availability/:staffId', (q, p) => ({
    weekly: all('SELECT dow,start_min,end_min FROM availability WHERE staff_id=? ORDER BY dow,start_min', p.staffId),
    overrides: all('SELECT * FROM avail_overrides WHERE staff_id=? AND date>=? ORDER BY date,start_min', p.staffId, addDays(today(), -1)),
  }))
  // days: { "1": [[540, 720], [840, 1080]], "2": [] … }  — replaces the whole week
  route('PUT', '/api/availability/:staffId/weekly', (q, p, b, ctx) => {
    ownStaff(ctx, p.staffId)
    const days = b.days || {}
    for (const d of Object.keys(days)) if (!windowsOk(days[d])) bad('Each set of hours needs an end time after its start time')
    tx(() => { run('DELETE FROM availability WHERE staff_id=?', p.staffId); for (const d of Object.keys(days)) for (const [a, e] of days[d]) run('INSERT INTO availability VALUES (?,?,?,?)', p.staffId, Number(d), a, e) })
    log(b.by, 'Updated weekly hours')
    return { ok: true }
  })
  // One date: { date, windows: [[a,b]…] } sets that day's hours, { closed: true } takes the day off, { reset: true } goes back to the weekly hours
  route('PUT', '/api/availability/:staffId/date', (q, p, b, ctx) => {
    ownStaff(ctx, p.staffId)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) bad('Pick a date')
    const wins = b.closed || b.reset ? [] : b.windows
    if (!windowsOk(wins)) bad('Each set of hours needs an end time after its start time')
    if (!b.closed && !b.reset && !wins.length) bad('Add hours, or mark the day off')
    tx(() => {
      run('DELETE FROM avail_overrides WHERE staff_id=? AND date=?', p.staffId, b.date)
      if (b.closed) run('INSERT INTO avail_overrides (staff_id,date,closed) VALUES (?,?,1)', p.staffId, b.date)
      for (const [a, e] of wins) run('INSERT INTO avail_overrides (staff_id,date,start_min,end_min,closed) VALUES (?,?,?,?,0)', p.staffId, b.date, a, e)
    })
    log(b.by, `${b.reset ? 'Reset' : 'Changed'} hours for ${b.date}`)
    return { ok: true, windows: availWindows(db, p.staffId, b.date), outside: outside(p.staffId, b.date) }
  })

  // ---------- blocked time (personal events) ----------
  const overlapping = (staffId, date, a, e) => all("SELECT l.id, l.start_min, l.duration, (SELECT group_concat(s.name, ', ') FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id WHERE ls.lesson_id=l.id) AS who FROM lessons l WHERE l.staff_id=? AND l.date=? AND l.status='booked' AND l.start_min<? AND l.start_min+l.duration>?", staffId, date, e, a)
  route('GET', '/api/blocks', (q) => all(`SELECT * FROM blocks WHERE date BETWEEN ? AND ? ${q.staff ? 'AND staff_id=?' : ''} ORDER BY date,start_min`, ...[q.from || today(), q.to || addDays(q.from || today(), 30)].concat(q.staff ? [q.staff] : [])))
  route('POST', '/api/blocks', (q, p, b, ctx) => {
    ownStaff(ctx, b.staffId)
    if (!get('SELECT 1 FROM staff WHERE id=?', b.staffId)) bad('Pick whose calendar this is for')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) bad('Pick a date')
    const a = Number(b.start), e = Number(b.end)
    if (!(e > a) || a < 0 || e > 1440) bad('End time must be after the start time')
    const dates = [b.date]
    if (b.repeat === 'weekly') { const until = b.until && b.until > b.date ? b.until : addDays(b.date, 7 * 12); for (let d = addDays(b.date, 7); d <= until && dates.length < 104; d = addDays(d, 7)) dates.push(d) }
    if (b.repeat === 'daily') { const until = b.until && b.until > b.date ? b.until : b.date; for (let d = addDays(b.date, 1); d <= until && dates.length < 60; d = addDays(d, 1)) dates.push(d) }
    const hits = dates.flatMap((d) => overlapping(b.staffId, d, a, e).map((l) => ({ ...l, date: d })))
    if (hits.length && !b.force) return { conflict: hits }
    const series = dates.length > 1 ? 'B' + Date.now() : null
    const ids = tx(() => dates.map((d) => Number(run('INSERT INTO blocks (staff_id,date,start_min,end_min,title,notes,series_id,created_at) VALUES (?,?,?,?,?,?,?,?)', b.staffId, d, a, e, String(b.title || '').trim() || 'Blocked', b.notes || null, series, stamp()).lastInsertRowid)))
    log(b.by, `Blocked ${b.date} ${fmtTime(a)}–${fmtTime(e)}${dates.length > 1 ? ` (${dates.length} days)` : ''}`)
    return { ids, series }
  })
  route('PATCH', '/api/blocks/:id', (q, p, b, ctx) => {
    const k = get('SELECT * FROM blocks WHERE id=?', p.id) || fail(404, 'Not found')
    ownStaff(ctx, k.staff_id); if (b.staffId) ownStaff(ctx, b.staffId)
    const n = { staff_id: b.staffId || k.staff_id, date: b.date || k.date, start_min: b.start ?? k.start_min, end_min: b.end ?? k.end_min, title: b.title !== undefined ? String(b.title).trim() || 'Blocked' : k.title, notes: b.notes !== undefined ? b.notes : k.notes }
    if (!(n.end_min > n.start_min) || n.start_min < 0 || n.end_min > 1440) bad('End time must be after the start time')
    const hits = overlapping(n.staff_id, n.date, n.start_min, n.end_min)
    if (hits.length && !b.force) return { conflict: hits.map((l) => ({ ...l, date: n.date })) }
    if (b.scope === 'following' && k.series_id) run('UPDATE blocks SET start_min=?,end_min=?,title=?,notes=? WHERE series_id=? AND date>=? AND id!=?', n.start_min, n.end_min, n.title, n.notes, k.series_id, k.date, k.id)
    run('UPDATE blocks SET staff_id=?,date=?,start_min=?,end_min=?,title=?,notes=? WHERE id=?', n.staff_id, n.date, n.start_min, n.end_min, n.title, n.notes, k.id)
    return get('SELECT * FROM blocks WHERE id=?', k.id)
  })
  route('DELETE', '/api/blocks/:id', (q, p, b, ctx) => {
    const k = get('SELECT * FROM blocks WHERE id=?', p.id) || fail(404, 'Not found')
    ownStaff(ctx, k.staff_id)
    if (q.scope === 'following' && k.series_id) run('DELETE FROM blocks WHERE series_id=? AND date>=?', k.series_id, k.date); else run('DELETE FROM blocks WHERE id=?', k.id)
    return { ok: true }
  })

  // ---------- payments tracking (no card processing: just who has paid and how) ----------
  route('POST', '/api/lessons/:id/pay', (q, p, b) => {
    const l = get('SELECT * FROM lessons WHERE id=?', p.id) || fail(404, 'Not found')
    const ids = b.scope === 'series' && l.series_id ? all('SELECT id FROM lessons WHERE series_id=? AND status!=\'cancelled\'', l.series_id).map((x) => x.id) : [l.id]
    for (const id of ids) run('UPDATE lessons SET paid=?, pay_method=? WHERE id=?', b.paid ? 1 : 0, b.paid ? b.method || 'other' : null, id)
    log(b.by, `Marked ${ids.length > 1 ? `${ids.length} lessons` : `lesson ${l.id}`} ${b.paid ? `paid (${b.method || 'other'})` : 'unpaid'}`)
    return { ok: true, count: ids.length }
  })
  route('GET', '/api/outbox', () => all('SELECT * FROM outbox ORDER BY id DESC LIMIT 60'))

  // ---------- Settings editors (owner / manager) ----------
  const ENT = {
    services: { table: 'services', text: true, cols: ['name', 'group_name', 'tier', 'duration', 'min_age', 'max_age', 'ages_label', 'prices', 'description', 'sort', 'max_swimmers', 'active'], json: ['prices'], order: 'sort, name', defaults: { tier: 'any', duration: 30, min_age: 0, max_age: 99, prices: { 1: 0 }, max_swimmers: 1, active: 1, sort: 50 } },
    staff: { table: 'staff', text: true, cols: ['name', 'title', 'tier', 'color', 'bio', 'is_manager', 'email', 'phone', 'bookable', 'active', 'sort'], order: 'sort, name', defaults: { color: '#0e9384', bookable: 1, active: 1, is_manager: 0 } },
    locations: { table: 'pools', text: true, cols: ['name', 'lanes', 'spot_label'], order: 'name', defaults: { lanes: 0, spot_label: 'Lane' } },
    classes: { table: 'gx_classes', cols: ['name', 'kind', 'dow', 'start_min', 'duration', 'instructor_id', 'resource_id', 'capacity', 'description', 'bring', 'active'], order: 'dow, start_min', defaults: { duration: 45, capacity: 12, active: 1 } },
    programs: { table: 'programs', text: true, cols: ['name', 'category', 'ages_label', 'level', 'price', 'price_note', 'description', 'equipment', 'sort'], json: ['equipment'], order: 'sort, name', defaults: { price: 0, equipment: [], sort: 50, category: 'Programs', ages_label: 'All ages' } },
    sessions: { table: 'sessions', cols: ['program_id', 'label', 'date', 'start_min', 'duration', 'pool_id', 'lanes', 'coach_id', 'capacity'], order: 'date, start_min', defaults: { duration: 60, capacity: 12 } },
    plans: { table: 'plans', text: true, cols: ['name', 'monthly', 'includes', 'member', 'sort'], order: 'sort, name', defaults: { member: 1, monthly: 0, sort: 50 } },
    products: { table: 'products', text: true, cols: ['name', 'category', 'price', 'sort'], order: 'sort, name', defaults: { price: 0, sort: 50 } },
    'spa-services': { table: 'spa_services', text: true, cols: ['name', 'category', 'duration', 'price', 'description', 'sort'], order: 'sort, name', defaults: { duration: 60, price: 0, sort: 50 } },
    'spa-staff': { table: 'spa_staff', text: true, cols: ['name', 'title', 'color', 'skills'], order: 'name', defaults: { color: '#7a5af8' } },
    'spa-rooms': { table: 'spa_rooms', text: true, cols: ['name', 'kind'], order: 'name', defaults: {} },
  }
  const ent = (name) => ENT[name] || fail(404, 'Unknown list')
  const outRow = (E, r) => { if (!r) return r; const o = { ...r }; for (const k of E.json || []) { try { o[k] = JSON.parse(o[k] || 'null') } catch { o[k] = null } } return o }
  const inVal = (E, k, v) => ((E.json || []).includes(k) ? JSON.stringify(v ?? null) : typeof v === 'boolean' ? (v ? 1 : 0) : v === '' ? null : v)
  // Classes and people-pickers point at these mirror tables, so keep them in step
  const mirror = (name, id) => {
    if (name === 'staff') { const s = get('SELECT * FROM staff WHERE id=?', id); run('INSERT INTO gx_instructors (id,name,bio,color) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, bio=excluded.bio, color=excluded.color', s.id, s.name, s.bio, s.color) }
    if (name === 'locations') { const l = get('SELECT * FROM pools WHERE id=?', id); run("INSERT INTO resources (id,name,kind,outdoor,notes,sort) VALUES (?,?,'location',0,'',50) ON CONFLICT(id) DO UPDATE SET name=excluded.name", l.id, l.name) }
  }
  const check = (name, b, isNew) => {
    if ((isNew || b.name !== undefined) && name !== 'sessions' && String(b.name || '').trim().length < 2) bad('Give it a name')
    if (name === 'services') {
      if (b.duration !== undefined && !(Number(b.duration) >= 5 && Number(b.duration) <= 600)) bad('Length must be between 5 minutes and 10 hours')
      if (b.prices !== undefined) { const p1 = Number(b.prices?.[1]); if (!(p1 >= 0)) bad('Enter a price (0 for free)'); for (const k of Object.keys(b.prices)) { if (b.prices[k] === '' || b.prices[k] == null) delete b.prices[k]; else b.prices[k] = Number(b.prices[k]) } }
    }
    if (name === 'staff' && b.email && !EMAIL.test(b.email)) bad('Enter a valid email')
    if (name === 'sessions' && isNew && (!b.program_id || !/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || b.start_min == null)) bad('Pick a program, date and start time')
    if (name === 'classes' && isNew && (b.dow == null || b.start_min == null)) bad('Pick a day and start time')
  }
  route('GET', '/api/admin/:entity', (q, p) => { const E = ent(p.entity); return all(`SELECT * FROM ${E.table} ORDER BY ${E.order}`).map((r) => outRow(E, r)) })
  route('POST', '/api/admin/:entity', (q, p, b) => {
    const E = ent(p.entity); check(p.entity, b, true)
    const row = { ...E.defaults, ...Object.fromEntries(E.cols.filter((c) => b[c] !== undefined).map((c) => [c, b[c]])) }
    if (p.entity === 'staff' && !row.tier) row.tier = S().levels[0].id
    const cols = Object.keys(row), vals = cols.map((c) => inVal(E, c, row[c]))
    let id
    if (E.text) { id = newId(E.table, row.name); run(`INSERT INTO ${E.table} (id,${cols.join(',')}) VALUES (?,${cols.map(() => '?').join(',')})`, id, ...vals) }
    else id = Number(run(`INSERT INTO ${E.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...vals).lastInsertRowid)
    mirror(p.entity, id)
    return outRow(E, get(`SELECT * FROM ${E.table} WHERE id=?`, id))
  })
  route('PATCH', '/api/admin/:entity/:id', (q, p, b) => {
    const E = ent(p.entity); check(p.entity, b, false)
    if (!get(`SELECT 1 FROM ${E.table} WHERE id=?`, p.id)) fail(404, 'Not found')
    if (p.entity === 'staff' && (b.active === 0 || b.active === false || b.is_manager === 0 || b.is_manager === false)) {
      const owner = get("SELECT 1 FROM accounts WHERE staff_id=? AND role='owner'", p.id)
      if (owner && (b.active === 0 || b.active === false)) bad('The owner can\'t be removed from the team')
    }
    for (const c of E.cols) if (b[c] !== undefined) run(`UPDATE ${E.table} SET ${c}=? WHERE id=?`, inVal(E, c, b[c]), p.id)
    mirror(p.entity, p.id)
    return outRow(E, get(`SELECT * FROM ${E.table} WHERE id=?`, p.id))
  })
  route('DELETE', '/api/admin/:entity/:id', (q, p) => {
    const E = ent(p.entity)
    if (p.entity === 'staff' && get("SELECT 1 FROM accounts WHERE staff_id=? AND role='owner'", p.id)) bad('The owner can\'t be removed from the team')
    const used = { services: 'SELECT 1 FROM lessons WHERE service_id=?', staff: 'SELECT 1 FROM lessons WHERE staff_id=?', locations: 'SELECT 1 FROM lessons WHERE pool_id=?', classes: 'SELECT 1 FROM gx_bookings WHERE class_id=?', programs: 'SELECT 1 FROM sessions WHERE program_id=?', sessions: 'SELECT 1 FROM session_roster WHERE session_id=?', plans: 'SELECT 1 FROM families WHERE plan_id=?' }[p.entity]
    const inUse = used && get(used, p.id)
    if (inUse && E.cols.includes('active')) { run(`UPDATE ${E.table} SET active=0 WHERE id=?`, p.id); if (p.entity === 'staff') run('DELETE FROM sessions_auth WHERE account_id IN (SELECT id FROM accounts WHERE staff_id=?)', p.id); return { ok: true, archived: true } }
    if (inUse) bad('This is in use, so it can\'t be deleted.')
    if (p.entity === 'staff') { run('DELETE FROM availability WHERE staff_id=?', p.id); run('DELETE FROM avail_overrides WHERE staff_id=?', p.id); run('DELETE FROM blocks WHERE staff_id=?', p.id); run('DELETE FROM accounts WHERE staff_id=?', p.id); run('DELETE FROM gx_instructors WHERE id=?', p.id) }
    if (p.entity === 'locations') run('DELETE FROM resources WHERE id=?', p.id)
    run(`DELETE FROM ${E.table} WHERE id=?`, p.id)
    return { ok: true }
  })
  route('GET', '/api/admin/logins/list', () => all('SELECT staff_id, email, role FROM accounts WHERE staff_id IS NOT NULL'))

  // ---------- calendar sync ----------
  const myStaff = (ctx, q) => { const id = ctx.demo ? q.staff : ctx.isManager && q.staff ? q.staff : ctx.staffId; if (!id) bad('Your sign-in isn\'t linked to a team member'); return id }
  route('GET', '/api/calendar-sync', (q, p, b, ctx) => {
    const id = myStaff(ctx, q), pr = get('SELECT * FROM staff_private WHERE staff_id=?', id)
    return { feedPath: `/api/b/${tenant.slug}/cal/${calToken(db, id)}.ics`, googleAvailable: googleReady() && !tenant.demo, connected: !!pr?.g_refresh, email: pr?.g_email || null, error: pr?.g_error || null, syncedAt: pr?.g_synced_at || null }
  })
  route('POST', '/api/calendar-sync/new-link', (q, p, b, ctx) => ({ feedPath: `/api/b/${tenant.slug}/cal/${calToken(db, myStaff(ctx, b), true)}.ics` }))
  route('POST', '/api/calendar-sync/google/start', (q, p, b, ctx) => { if (!googleReady() || tenant.demo) bad('Google sign-in isn\'t set up on this server yet'); return { url: authUrl(db, tenant.slug, myStaff(ctx, b), ctx.base) } })
  route('POST', '/api/calendar-sync/google/disconnect', (q, p, b, ctx) => { disconnect(db, myStaff(ctx, b)); return { ok: true } })
  route('POST', '/api/calendar-sync/google/now', async (q, p, b, ctx) => syncStaff(tenant, myStaff(ctx, b)))
  route('GET', '/api/cal/:file', (q, p) => {
    const row = get('SELECT staff_id FROM staff_private WHERE cal_token=?', String(p.file).replace(/\.ics$/, ''))
    if (!row) fail(404, 'Calendar link not found')
    return { __raw: { type: 'text/calendar; charset=utf-8', body: icsFeed(db, row.staff_id, S()) } }
  })
}
