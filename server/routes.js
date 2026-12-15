// Scheduling routes for one business. Handlers get (query, params, body, ctx); ctx says who is asking.
import { today, addDays, dow, fmtTime, nowMin, ageFrom } from './dates.js'
import { slotStatus, openTimes, buildSeries, availWindow, availWindows } from './logic.js'
import { tenantRoutes } from './tenant.js'
import { channels, deliver, lessonNotice } from './notify.js'
import { googleReady } from './google.js'
import { forecastDays } from './weather.js'
import { clubRoutes } from './club.js'

export class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code } }

export function makeRoutes(db, tenant) {
  // ---------- helpers ----------
  const all = (sql, ...a) => db.prepare(sql).all(...a)
  const get = (sql, ...a) => db.prepare(sql).get(...a)
  const run = (sql, ...a) => db.prepare(sql).run(...a)
  const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } }
  const log = (who, what) => run('INSERT INTO activity (who,what) VALUES (?,?)', who || 'system', what)
  const bad = (msg) => { throw new HttpError(400, msg) }
  const ageOf = (s) => ageFrom(s.birthdate, s.birth_year)
  const defPool = () => get('SELECT id FROM pools ORDER BY rowid LIMIT 1')?.id || null
  // ---------- which lane a lesson goes in ----------
  // 1) an empty lane (no lap swimmer, no practice, no lesson); 2) if every lane is full, share a lane with ONE
  // other lesson (two instructors split it); never a lane with a lap swimmer or a team/program practice.
  // Returns { lane, shared } or null when there's truly no room. Pools without lanes skip all this.
  const rangeLanes = (txt) => { const out = new Set(); for (const part of String(txt || '').split(',')) { const [a, z] = part.split('-').map((x) => Number(x.trim())); if (!a) continue; for (let i = a; i <= (z || a); i++) out.add(String(i)) } return out }
  const pickLane = (poolId, date, start, dur, ignore = [], prefer = null) => {
    const P = get('SELECT * FROM pools WHERE id=?', poolId)
    if (!P?.lanes) return { lane: null, shared: false, noLanes: true }
    const lap = new Set(all('SELECT lane FROM lane_bookings WHERE pool_id=? AND date=? AND start_min<? AND start_min+duration>?', poolId, date, start + dur, start).map((r) => String(r.lane)))
    const prac = new Set(all('SELECT lanes FROM sessions WHERE pool_id=? AND date=? AND start_min<? AND start_min+duration>?', poolId, date, start + dur, start).flatMap((r) => [...rangeLanes(r.lanes)]))
    const ign = ignore.length ? ignore : [0]
    const lessons = {}
    for (const r of all(`SELECT lane FROM lessons WHERE pool_id=? AND date=? AND status='booked' AND lane IS NOT NULL AND id NOT IN (${ign.map(() => '?').join(',')}) AND start_min<? AND start_min+duration>?`, poolId, date, ...ign, start + dur, start)) lessons[r.lane] = (lessons[r.lane] || 0) + 1
    const lanes = Array.from({ length: P.lanes }, (_, i) => String(i + 1)).filter((l) => !lap.has(l) && !prac.has(l))
    const order = (list) => (prefer && list.includes(String(prefer)) ? [String(prefer), ...list.filter((l) => l !== String(prefer))] : list)
    const free = order(lanes.filter((l) => !lessons[l]))
    if (free.length) return { lane: free[0], shared: false }
    const share = order(lanes.filter((l) => lessons[l] === 1))
    if (share.length) return { lane: share[0], shared: true }
    return null
  }
  const poolName = (id) => get('SELECT name FROM pools WHERE id=?', id)?.name || 'the pool'
  const noLane = (poolId, date, start) => `Every lane at ${poolName(poolId)} is taken by lap swimmers or practice at ${fmtTime(start)} on ${date}, with no lesson to share a lane with`
  // Lane for a new lesson: staff can name one; otherwise pick. Managers can book with no lane (they sort it out).
  const laneFor = (b, poolId, date, start, dur) => {
    if (b.lane) return String(b.lane)
    const pl = pickLane(poolId, date, start, dur)
    if (pl) return pl.lane
    if (b.override) return null
    bad(noLane(poolId, date, start))
  }
  const isClient = (ctx) => !ctx?.demo && ctx?.role === 'client'
  // "7 – 14" → [7, 14], "18+" → [18, 120]
  const ageRange = (label) => { const m = String(label || '').match(/(\d+)\s*(?:–|-|to)\s*(\d+)/); if (m) return [+m[1], +m[2]]; const p = String(label || '').match(/(\d+)\s*\+/); return p ? [+p[1], 120] : [0, 120] }
  const NEW_MEMBER_DAYS = 90
  const isMemberFam = (familyId) => get('SELECT member_type FROM families WHERE id=?', familyId)?.member_type !== 'nonmember'
  const famOfSwimmer = (sid) => get('SELECT family_id FROM swimmers WHERE id=?', sid)?.family_id
  // The free New Member lesson: one per swimmer, only for families who joined in the last 90 days
  const newMemberOk = (swimmerId) => {
    const f = get('SELECT f.member_since, f.member_type FROM swimmers s JOIN families f ON f.id=s.family_id WHERE s.id=?', swimmerId)
    if (f?.member_type === 'nonmember') return false
    if (!f?.member_since || f.member_since < addDays(today(), -NEW_MEMBER_DAYS)) return false
    return !get("SELECT 1 FROM lessons l JOIN lesson_swimmers ls ON ls.lesson_id=l.id WHERE ls.swimmer_id=? AND l.service_id='new' AND l.status!='cancelled'", swimmerId)
  }
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  const yearOk = (y) => Number.isInteger(+y) && +y >= 1920 && +y <= Number(today().slice(0, 4))
  const priceFor = (svc, n) => { const p = JSON.parse(svc.prices); const keys = Object.keys(p).map(Number); return p[Math.min(n, Math.max(...keys))] ?? p[1] }

  function swimmerRow(id) {
    const s = get('SELECT s.*, f.parent, f.email, f.phone FROM swimmers s JOIN families f ON f.id=s.family_id WHERE s.id=?', id)
    return s && { ...s, age: ageOf(s) }
  }

  function lessonFull(l) {
    const swimmers = all('SELECT ls.attendance, s.id, s.name, s.birth_year, s.birthdate, s.medical, s.family_id, f.parent, f.phone, f.email FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id JOIN families f ON f.id=s.family_id WHERE ls.lesson_id=? ORDER BY s.name', l.id)
      .map((s) => ({ ...s, age: ageOf(s) }))
    return { ...l, swimmers }
  }
  function sessionFull(s) {
    const p = get('SELECT * FROM programs WHERE id=?', s.program_id)
    const roster = all('SELECT r.attendance, r.paid, s.id, s.name, s.birth_year, s.birthdate, s.family_id, f.parent, f.phone, f.email FROM session_roster r JOIN swimmers s ON s.id=r.swimmer_id JOIN families f ON f.id=s.family_id WHERE r.session_id=? ORDER BY s.name', s.id)
      .map((x) => ({ ...x, age: ageOf(x) }))
    return { ...s, program: { ...p, equipment: JSON.parse(p.equipment || '[]') }, roster }
  }

  // ---------- routes ----------
  const routes = []
  const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn })

  route('GET', '/api/bootstrap', (q, p, b, ctx) => ({
    today: today(),
    now: nowMin(),
    business: { slug: tenant.slug, demo: !!tenant.demo, ...tenant.settings },
    me: ctx.account ? { role: ctx.role, name: ctx.account.name, email: ctx.account.email, staffId: ctx.staffId, famIds: ctx.famIds, isManager: ctx.isManager } : null,
    notify: tenant.demo ? { email: false, sms: false } : channels(),
    google: googleReady() && !tenant.demo,
    staff: all('SELECT * FROM staff WHERE active=1 ORDER BY sort, is_manager DESC, name'),
    staffArchive: all('SELECT id,name,color,tier FROM staff WHERE active=0'),
    availability: all('SELECT * FROM availability ORDER BY dow, start_min'),
    services: all('SELECT * FROM services ORDER BY sort, duration').map((s) => ({ ...s, prices: JSON.parse(s.prices || '{"1":0}') })),
    pools: all('SELECT * FROM pools'),
    programs: all('SELECT * FROM programs ORDER BY sort').map((p) => ({ ...p, equipment: JSON.parse(p.equipment || '[]') })),
    memberships: all('SELECT * FROM memberships'),
    tags: all('SELECT t.*, (SELECT count(*) FROM tag_emails e WHERE e.tag_id=t.id) AS count FROM tags t'),
    families: all('SELECT id,parent,member_type FROM families ORDER BY parent'),
    resources: all('SELECT * FROM resources ORDER BY sort'),
    gxInstructors: all('SELECT * FROM gx_instructors'),
  }))

  // Calendar: everything happening on a date (optionally a range of days)
  route('GET', '/api/calendar', (q) => {
    const from = q.date || today(), days = Math.min(Number(q.days || 1), 14), to = addDays(from, days - 1)
    const lessons = all("SELECT * FROM lessons WHERE date BETWEEN ? AND ? ORDER BY date,start_min", from, to).map(lessonFull)
    const sessions = all('SELECT * FROM sessions WHERE date BETWEEN ? AND ? ORDER BY date,start_min', from, to).map(sessionFull)
    const blocks = all('SELECT * FROM blocks WHERE date BETWEEN ? AND ? ORDER BY date,start_min', from, to)
    const busy = all('SELECT * FROM ext_busy WHERE date BETWEEN ? AND ? ORDER BY date,start_min', from, to)
    // Working hours per day per person (weekly hours, or that date's own hours if they were changed)
    const hours = {}, changed = {}
    const staff = all('SELECT id FROM staff WHERE active=1')
    for (let i = 0; i < days; i++) { const d = addDays(from, i); hours[d] = {}; for (const s of staff) hours[d][s.id] = availWindows(db, s.id, d) }
    for (const o of all('SELECT DISTINCT staff_id, date FROM avail_overrides WHERE date BETWEEN ? AND ?', from, to)) (changed[o.date] ||= []).push(o.staff_id)
    return { from, to, lessons, sessions, blocks, busy, hours, changed }
  })

  route('GET', '/api/lessons/:id', (q, p) => { const l = get('SELECT * FROM lessons WHERE id=?', p.id); if (!l) throw new HttpError(404, 'Lesson not found'); return lessonFull(l) })

  // Open times for an instructor on a date
  route('GET', '/api/open-times', (q, p, b, ctx) => {
    const ignore = q.ignore ? [Number(q.ignore)] : []
    let times = openTimes(db, q.staff, q.date, Number(q.duration || 30), ignore)
    // A time only counts as open if the lesson can get a lane (empty, or shared with another lesson)
    const lpool = q.pool || defPool()
    times = times.filter((t) => pickLane(lpool, q.date, t, Number(q.duration || 30), ignore) !== null)
    // Clients can't book inside the minimum notice or past the booking window
    if (isClient(ctx)) { const pol = tenant.settings.policy; times = q.date > addDays(today(), pol.bookAheadDays) ? [] : times.filter((t) => q.date > today() || t >= nowMin() + pol.minNoticeMin) }
    return { window: availWindow(db, q.staff, q.date), windows: availWindows(db, q.staff, q.date), times }
  })
  route('GET', '/api/slot', (q) => ({ status: slotStatus(db, q.staff, q.date, Number(q.start), Number(q.duration), q.ignore ? [Number(q.ignore)] : []) }))

  // Recurring series preview: which weeks work, which conflict, and the closest open times on conflict days
  route('POST', '/api/series/check', (q, p, b) => ({ occurrences: buildSeries(db, { staffId: b.staffId, firstDate: b.date, start: b.start, dur: b.duration, weeks: Math.min(b.weeks || 6, 52) }) }))

  // Book lessons. occurrences: [{date,start}] ; override lets a manager book outside availability
  // Book lessons. occurrences: [{date,start}] ; override lets a manager book outside availability.
  // mode 'together' (default): one shared lesson, price per swimmer drops to the shared rate when 2+.
  // mode 'b2b' (back to back): each swimmer gets their own private lesson, one after another.
  // mode 'split' (same time, own coach): each swimmer gets a private lesson at the SAME start time with a DIFFERENT coach.
  // assignments: [{ swimmerId, staffId, serviceId }]. All lessons in the group share pair_id 'X…'.
  const bookSplit = (b) => {
    const as = b.assignments || []
    if (as.length < 2) bad('Pick a coach for each swimmer')
    if (new Set(as.map((a) => a.staffId)).size !== as.length) bad('Each swimmer needs a different coach at the same time')
    const occ = b.occurrences?.length ? b.occurrences : bad('Pick a date and time')
    const svcs = as.map((a) => get('SELECT * FROM services WHERE id=?', a.serviceId) || bad('Unknown lesson type'))
    for (const o of occ) as.forEach((a, i) => {
      const st = slotStatus(db, a.staffId, o.date, o.start, svcs[i].duration)
      const who = get('SELECT name FROM staff WHERE id=?', a.staffId)?.name
      if (st === 'busy') bad(`${who} is already booked ${o.date} at ${fmtTime(o.start)}`)
      if (st === 'outside' && !b.override) bad(`${fmtTime(o.start)} on ${o.date} is outside ${who}'s availability`)
    })
    const series = occ.length > 1 ? 'S' + Date.now() : null
    const ids = tx(() => occ.flatMap((o, k) => {
      const pair = `X${Date.now()}-${k}`
      return as.map((a, i) => {
        const id = Number(run('INSERT INTO lessons (service_id,staff_id,date,start_min,duration,pool_id,lane,series_id,status,paid,price_each,booked_by,pair_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          svcs[i].id, a.staffId, o.date, o.start, svcs[i].duration, b.poolId || defPool(), laneFor({ ...b, lane: null }, b.poolId || defPool(), o.date, o.start, svcs[i].duration), series, 'booked', 0, priceFor(svcs[i], 1), b.bookedBy || 'member', pair).lastInsertRowid)
        run('INSERT INTO lesson_swimmers (lesson_id,swimmer_id) VALUES (?,?)', id, a.swimmerId)
        return id
      })
    }))
    log(b.bookedBy, `Booked ${as.length} swimmers at the same time with separate coaches${occ.length > 1 ? ` × ${occ.length} weeks` : ''}`)
    const total = svcs.reduce((t, s) => t + priceFor(s, 1), 0) * occ.length
    return { ids, series, total }
  }
  // What clients may book for themselves: not in the past, with enough notice, inside the booking window
  const clientRules = (b, ctx) => {
    if (!isClient(ctx)) return
    const pol = tenant.settings.policy
    for (const o of b.occurrences || []) {
      if (o.date < today() || (o.date === today() && o.start < nowMin() + pol.minNoticeMin)) bad(pol.minNoticeMin ? `Online booking closes ${pol.minNoticeMin >= 120 ? `${Math.round(pol.minNoticeMin / 60)} hours` : `${pol.minNoticeMin} minutes`} before the start time` : 'That time has already passed')
    }
    if (b.occurrences?.[0]?.date > addDays(today(), pol.bookAheadDays)) bad(`You can book up to ${pol.bookAheadDays} days ahead`)
  }
  const booked = (ids, out) => { lessonNotice(tenant, ids, 'booked'); return out }
  route('POST', '/api/lessons', (q, p, b, ctx) => {
    clientRules(b, ctx)
    if (b.mode === 'split') { const r = bookSplit(b); return booked(r.ids, r) }
    const svc = get('SELECT * FROM services WHERE id=?', b.serviceId) || bad('Unknown lesson type')
    if (!b.swimmerIds?.length) bad('Pick at least one swimmer')
    if (svc.id === 'new') for (const sid of b.swimmerIds) if (!newMemberOk(sid)) bad(`${get('SELECT name FROM swimmers WHERE id=?', sid)?.name} has already used the free New Member lesson, or the family joined more than ${NEW_MEMBER_DAYS} days ago`)
    if ((b.occurrences?.length || 0) > 1 && svc.id === 'new') bad('The New Member lesson is a one-time lesson and can\'t repeat weekly')
    const occ = b.occurrences?.length ? b.occurrences : bad('Pick a date and time')
    const dur = svc.duration, n = b.swimmerIds.length
    const b2b = b.mode === 'b2b' && n > 1
    if (!b2b && n > (svc.max_swimmers || 6)) bad(`Up to ${svc.max_swimmers || 6} swimmers can share this lesson`)
    const price = b2b ? priceFor(svc, 1) : priceFor(svc, n)
    const block = b2b ? dur * n : dur
    const series = occ.length > 1 ? 'S' + Date.now() : null
    for (const o of occ) {
      for (let i = 0; i < (b2b ? n : 1); i++) {
        const st = slotStatus(db, b.staffId, o.date, o.start + i * dur, dur)
        if (st === 'busy') bad(`Already booked ${o.date} at ${fmtTime(o.start + i * dur)}`)
        if (st === 'outside' && !b.override) bad(`${fmtTime(o.start)}–${fmtTime(o.start + block)} on ${o.date} is outside this instructor's availability`)
      }
    }
    const ins = (o, start, swimmers, pair) => {
      const id = Number(run('INSERT INTO lessons (service_id,staff_id,date,start_min,duration,pool_id,lane,series_id,status,paid,price_each,booked_by,pair_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        svc.id, b.staffId, o.date, start, dur, b.poolId || defPool(), laneFor(b, b.poolId || defPool(), o.date, start, dur), series, 'booked', 0, price, b.bookedBy || 'member', pair).lastInsertRowid)
      for (const s of swimmers) run('INSERT INTO lesson_swimmers (lesson_id,swimmer_id) VALUES (?,?)', id, s)
      return id
    }
    const ids = tx(() => occ.flatMap((o, k) => {
      if (!b2b) return [ins(o, o.start, b.swimmerIds, null)]
      const pair = `P${Date.now()}-${k}`
      return b.swimmerIds.map((sid, i) => ins(o, o.start + i * dur, [sid], pair))
    }))
    log(b.bookedBy, `Booked ${occ.length} × ${svc.name}${b2b ? ' back to back' : n > 1 ? ' together' : ''}${b.override ? ' (manager override)' : ''}`)
    return booked(ids, { ids, series, priceEach: price, total: price * n * occ.length })
  })

  // Edit / reschedule a lesson. Works even after it's booked and paid. Payment stays attached to the family's card.
  // Move one person's whole day to someone else (a coach is out sick, a shift is covered).
  // preview: true → report what would happen without changing anything. Managers only (see auth.js).
  route('POST', '/api/lessons/reassign', (q, p, b) => {
    const from = get('SELECT * FROM staff WHERE id=?', b.from), to = get('SELECT * FROM staff WHERE id=?', b.to)
    if (!from || !to || from.id === to.id) bad('Pick who is covering')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) bad('Pick a date')
    const lessons = all("SELECT l.*, (SELECT group_concat(s.name, ' & ') FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id WHERE ls.lesson_id=l.id) AS who FROM lessons l WHERE l.staff_id=? AND l.date=? AND l.status='booked' ORDER BY l.start_min", from.id, b.date)
    const sessions = all('SELECT s.*, p.name AS program FROM sessions s JOIN programs p ON p.id=s.program_id WHERE s.coach_id=? AND s.date=? ORDER BY s.start_min', from.id, b.date)
    const out = [], movedIds = []
    const svcFor = (l) => {
      const cur = get('SELECT * FROM services WHERE id=?', l.service_id)
      if (!cur || cur.tier === 'any' || cur.tier === to.tier) return cur?.id
      return get('SELECT id FROM services WHERE tier=? AND duration=? AND coalesce(active,1)=1 ORDER BY max_swimmers DESC LIMIT 1', to.tier, cur.duration)?.id || cur.id
    }
    const work = () => {
      for (const l of lessons) {
        const st = slotStatus(db, to.id, b.date, l.start_min, l.duration, [l.id])
        const ok = st === 'ok' || (st === 'outside' && b.override)
        out.push({ kind: 'lesson', id: l.id, start: l.start_min, duration: l.duration, who: l.who, status: st, moves: ok })
        if (!ok || b.preview) continue
        const svc = svcFor(l)
        run('UPDATE lessons SET staff_id=?, service_id=? WHERE id=?', to.id, svc, l.id)
        if (svc !== l.service_id) reprice(l.id)
        movedIds.push(l.id)
      }
      for (const x of sessions) {
        const st = slotStatus(db, to.id, b.date, x.start_min, x.duration)
        const ok = st === 'ok' || (st === 'outside' && b.override)
        out.push({ kind: 'session', id: x.id, start: x.start_min, duration: x.duration, who: x.program + (x.label ? ` · ${x.label}` : ''), status: st, moves: ok })
        if (ok && !b.preview) run('UPDATE sessions SET coach_id=? WHERE id=?', to.id, x.id)
      }
      if (b.dayOff && !b.preview) { run('DELETE FROM avail_overrides WHERE staff_id=? AND date=?', from.id, b.date); run('INSERT INTO avail_overrides (staff_id,date,closed) VALUES (?,?,1)', from.id, b.date) }
    }
    if (b.preview) work(); else tx(work)
    if (!b.preview) {
      lessonNotice(tenant, movedIds, 'moved')
      log(b.by, `Moved ${out.filter((x) => x.moves).length} of ${out.length} from ${from.name} to ${to.name} on ${b.date}${b.dayOff ? `; ${from.name} marked off` : ''}`)
    }
    return { items: out, moved: out.filter((x) => x.moves).length, total: out.length }
  })
  route('PATCH', '/api/lessons/:id', (q, p, b) => {
    const l = get('SELECT * FROM lessons WHERE id=?', p.id) || bad('Lesson not found')
    const next = { ...l }
    if (b.serviceId) { const s = get('SELECT * FROM services WHERE id=?', b.serviceId); next.service_id = s.id; next.duration = s.duration }
    // Moving to a coach with a different rate (Swim Pro vs Instructor) switches to that coach's lesson of the same length
    if (b.staffId && b.staffId !== l.staff_id && !b.serviceId) {
      const cur = get('SELECT * FROM services WHERE id=?', next.service_id), st = get('SELECT tier FROM staff WHERE id=?', b.staffId)
      if (cur.tier !== 'any' && st && st.tier !== cur.tier) {
        const alt = get('SELECT * FROM services WHERE tier=? AND duration=? ORDER BY max_swimmers DESC LIMIT 1', st.tier, cur.duration)
        if (alt) { next.service_id = alt.id; b.repriced = true }
      }
    }
    for (const [k, c] of [['staffId', 'staff_id'], ['date', 'date'], ['start', 'start_min'], ['poolId', 'pool_id'], ['lane', 'lane']]) if (b[k] != null) next[c] = b[k]
    const moved = next.date !== l.date || next.start_min !== l.start_min || next.staff_id !== l.staff_id || next.duration !== l.duration
    if (moved) {
      const st = slotStatus(db, next.staff_id, next.date, next.start_min, next.duration, [l.id])
      if (st === 'busy') bad('That time is already booked')
      if (st === 'outside' && !b.override) bad('That time is outside the instructor\'s availability')
    }
    const applyTo = b.scope === 'following' && l.series_id ? all('SELECT id,date FROM lessons WHERE series_id=? AND date>=? AND status!=\'cancelled\'', l.series_id, l.date) : [{ id: l.id, date: l.date }]
    const shift = (d) => addDays(next.date, Math.round((new Date(d) - new Date(l.date)) / 864e5))
    // New time, day, length or pool: find the lesson a lane again (keep its lane if still OK), unless staff named one
    const relane = b.lane == null && (next.date !== l.date || next.start_min !== l.start_min || next.duration !== l.duration || next.pool_id !== l.pool_id)
    tx(() => applyTo.forEach((x) => {
      const d = x.id === l.id ? next.date : shift(x.date)
      let lane = next.lane
      if (relane) {
        const pl = pickLane(next.pool_id, d, next.start_min, next.duration, [x.id], l.lane)
        if (pl) lane = pl.lane
        else if (b.override) lane = null
        else bad(noLane(next.pool_id, d, next.start_min))
      }
      run('UPDATE lessons SET service_id=?,staff_id=?,date=?,start_min=?,duration=?,pool_id=?,lane=? WHERE id=?',
        next.service_id, next.staff_id, d, next.start_min, next.duration, next.pool_id, lane, x.id)
    }))
    if (b.serviceId || b.repriced) applyTo.forEach((x) => reprice(x.id))
    if (b.notes !== undefined) run('UPDATE lessons SET notes=? WHERE id=?', String(b.notes).trim() || null, l.id)
    if (moved) lessonNotice(tenant, applyTo.map((x) => x.id), 'moved')
    log(b.by, `Updated lesson ${l.id}${applyTo.length > 1 ? ` and ${applyTo.length - 1} following` : ''}`)
    return lessonFull(get('SELECT * FROM lessons WHERE id=?', l.id))
  })
  // Price follows the headcount automatically: 1 swimmer = private rate, 2+ = shared rate per swimmer
  const reprice = (id) => {
    const l = get('SELECT * FROM lessons WHERE id=?', id), svc = get('SELECT * FROM services WHERE id=?', l.service_id)
    const n = get('SELECT count(*) c FROM lesson_swimmers WHERE lesson_id=?', id).c
    run('UPDATE lessons SET price_each=? WHERE id=?', priceFor(svc, n), id)
    return lessonFull(get('SELECT * FROM lessons WHERE id=?', id))
  }
  route('POST', '/api/lessons/:id/cancel', (q, p, b, ctx) => {
    const l = get('SELECT * FROM lessons WHERE id=?', p.id) || bad('Lesson not found')
    if (isClient(ctx)) {
      const h = tenant.settings.policy.cancelHours, mins = Math.round((new Date(l.date) - new Date(today())) / 6e4) + l.start_min - nowMin()
      if (mins < h * 60) bad(mins < 0 ? 'This one has already happened' : `Online changes close ${h} hours before the start time. Please call or text us.`)
    }
    const ids = b.scope === 'following' && l.series_id ? all("SELECT id FROM lessons WHERE series_id=? AND date>=? AND status!='cancelled'", l.series_id, l.date).map((x) => x.id) : [l.id]
    for (const id of ids) run("UPDATE lessons SET status='cancelled' WHERE id=?", id)
    log(b.by, `Cancelled lesson ${p.id}${ids.length > 1 ? ` and ${ids.length - 1} following` : ''}`)
    lessonNotice(tenant, ids, 'cancelled')
    return { ok: true, count: ids.length }
  })
  route('POST', '/api/lessons/:id/swimmers', (q, p, b) => { 
    const l = get('SELECT * FROM lessons WHERE id=?', p.id), svc = get('SELECT * FROM services WHERE id=?', l.service_id)
    const n = get('SELECT count(*) c FROM lesson_swimmers WHERE lesson_id=?', p.id).c
    if (n >= (svc.max_swimmers || 6)) bad(`This lesson is full (max ${svc.max_swimmers || 6})`)
    run('INSERT OR IGNORE INTO lesson_swimmers (lesson_id,swimmer_id) VALUES (?,?)', p.id, b.swimmerId); return reprice(p.id)
  })
  // Remove ANY swimmer from a shared lesson (not just the last one)
  route('DELETE', '/api/lessons/:id/swimmers/:sid', (q, p) => {
    const n = get('SELECT count(*) c FROM lesson_swimmers WHERE lesson_id=?', p.id).c
    if (n <= 1) bad('A lesson needs at least one swimmer. Cancel the lesson instead.')
    run('DELETE FROM lesson_swimmers WHERE lesson_id=? AND swimmer_id=?', p.id, p.sid)
    return reprice(p.id)
  })

  // Bulk attendance: items [{kind:'lesson'|'session', id, swimmerId, value:'here'|'noshow'|null}]
  route('POST', '/api/attendance', (q, p, b) => {
    tx(() => (b.items || []).forEach((i) => {
      if (i.kind === 'lesson') run('UPDATE lesson_swimmers SET attendance=? WHERE lesson_id=? AND swimmer_id=?', i.value, i.id, i.swimmerId)
      else run('UPDATE session_roster SET attendance=? WHERE session_id=? AND swimmer_id=?', i.value, i.id, i.swimmerId)
    }))
    const here = (b.items || []).filter((i) => i.value === 'here').length, ns = (b.items || []).filter((i) => i.value === 'noshow').length
    log(b.by, `Attendance saved: ${here} here, ${ns} no-show`)
    return { saved: (b.items || []).length, here, noshow: ns }
  })

  // Search by swimmer name, parent name, email or phone
  route('GET', '/api/search', (q) => {
    const s = (q.q || '').trim().toLowerCase(); if (s.length < 2) return []
    const digits = s.replace(/\D/g, '')
    return all(`SELECT s.id, s.name, s.birth_year, s.birthdate, s.family_id, f.parent, f.email, f.phone FROM swimmers s JOIN families f ON f.id=s.family_id
      WHERE lower(s.name) LIKE ? OR lower(f.parent) LIKE ? OR lower(f.email) LIKE ? ${digits.length >= 3 ? "OR replace(replace(replace(replace(f.phone,'(',''),')',''),'-',''),' ','') LIKE ?" : ''}
      ORDER BY s.name LIMIT 12`, ...[`%${s}%`, `%${s}%`, `%${s}%`].concat(digits.length >= 3 ? [`%${digits}%`] : []))
      .map((x) => ({ ...x, age: ageOf(x) }))
  })

  route('GET', '/api/families', () => all(`SELECT f.*, (SELECT group_concat(name, ', ') FROM swimmers WHERE family_id=f.id) AS swimmers FROM families f ORDER BY parent`))
  route('GET', '/api/families/:id', (q, p) => {
    const f = get('SELECT * FROM families WHERE id=?', p.id) || bad('Family not found')
    const swimmers = all('SELECT * FROM swimmers WHERE family_id=? ORDER BY coalesce(birthdate, birth_year)', p.id).map((s) => ({ ...s, age: ageOf(s) }))
    const ids = swimmers.map((s) => s.id), ph = ids.map(() => '?').join(',') || 'NULL'
    const lessons = all(`SELECT DISTINCT l.* FROM lessons l JOIN lesson_swimmers ls ON ls.lesson_id=l.id WHERE ls.swimmer_id IN (${ph}) ORDER BY l.date, l.start_min`, ...ids).map(lessonFull)
    const sessions = all(`SELECT DISTINCT s.* FROM sessions s JOIN session_roster r ON r.session_id=s.id WHERE r.swimmer_id IN (${ph}) AND s.date>=? ORDER BY s.date LIMIT 20`, ...ids, today()).map(sessionFull)
    const lanes = all(`SELECT lb.*, s.name AS swimmer FROM lane_bookings lb JOIN swimmers s ON s.id=lb.swimmer_id WHERE lb.swimmer_id IN (${ph}) AND lb.date>=? ORDER BY lb.date, lb.start_min`, ...ids, today())
    const isNew = !!f.member_since && f.member_since >= addDays(today(), -NEW_MEMBER_DAYS)
    const classes = all(`SELECT b.*, c.name, c.start_min, c.duration, c.instructor_id, c.resource_id, (SELECT reason FROM gx_cancellations x WHERE x.class_id=b.class_id AND x.date=b.date) AS cancelled
      FROM gx_bookings b JOIN gx_classes c ON c.id=b.class_id WHERE b.family_id=? AND b.date>=? ORDER BY b.date, c.start_min`, p.id, today())
    const guardians = all('SELECT * FROM guardians WHERE family_id=? ORDER BY id', p.id)
    const login = get('SELECT a.email FROM accounts a JOIN account_families af ON af.account_id=a.id WHERE af.family_id=?', p.id)
    return { ...f, isNew, classes, guardians, login: login?.email || null, swimmers: swimmers.map((s) => ({ ...s, newMemberOk: newMemberOk(s.id) })), lessons, sessions, lanes }
  })
  route('POST', '/api/families/:id/swimmers', (q, p, b) => {
    if (!String(b.name || '').trim()) bad('Name required')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.birthdate || '') || b.birthdate > today() || b.birthdate < '1900-01-01') bad('Enter a birthday (needed for age-based options)')
    const id = Number(run('INSERT INTO swimmers (family_id,name,birthdate,birth_year,level,medical) VALUES (?,?,?,?,?,?)', p.id, b.name.trim(), b.birthdate, Number(b.birthdate.slice(0, 4)), b.level || null, b.medical || null).lastInsertRowid)
    return swimmerRow(id)
  })

  // Programs (classes + programs are one type)
  route('GET', '/api/programs/:id', (q, p) => {
    const pr = get('SELECT * FROM programs WHERE id=?', p.id) || bad('Program not found')
    const sessions = all('SELECT * FROM sessions WHERE program_id=? AND date>=? ORDER BY date,start_min LIMIT 30', p.id, addDays(today(), -1)).map(sessionFull)
    return { ...pr, equipment: JSON.parse(pr.equipment || '[]'), sessions }
  })
  route('PATCH', '/api/programs/:id', (q, p, b) => {
    for (const k of ['name', 'category', 'ages_label', 'level', 'price', 'description']) if (b[k] != null) run(`UPDATE programs SET ${k}=? WHERE id=?`, b[k], p.id)
    return get('SELECT * FROM programs WHERE id=?', p.id)
  })
  route('GET', '/api/sessions/:id', (q, p) => sessionFull(get('SELECT * FROM sessions WHERE id=?', p.id) || bad('Session not found')))
  route('PATCH', '/api/sessions/:id', (q, p, b) => {
    for (const [k, c] of [['label', 'label'], ['date', 'date'], ['start', 'start_min'], ['duration', 'duration'], ['poolId', 'pool_id'], ['coachId', 'coach_id'], ['capacity', 'capacity']]) if (b[k] != null) run(`UPDATE sessions SET ${c}=? WHERE id=?`, b[k], p.id)
    log(b.by, `Edited session ${p.id}`)
    return sessionFull(get('SELECT * FROM sessions WHERE id=?', p.id))
  })
  route('POST', '/api/sessions/:id/roster', (q, p, b) => {
    const s = get('SELECT * FROM sessions WHERE id=?', p.id)
    const n = get('SELECT count(*) c FROM session_roster WHERE session_id=?', p.id).c
    const ids = [].concat(b.swimmerIds || b.swimmerId).filter(Boolean)
    if (n + ids.length > s.capacity) bad(s.capacity - n > 0 ? `Only ${s.capacity - n} spot${s.capacity - n > 1 ? 's' : ''} left` : 'This session is full')
    const pr = get('SELECT * FROM programs WHERE id=?', s.program_id), [lo, hi] = ageRange(pr.ages_label)
    for (const sid of ids) if (!b.override && !isMemberFam(famOfSwimmer(sid))) bad(`${get('SELECT name FROM swimmers WHERE id=?', sid)?.name}'s family isn't a club member. Programs are members only.`)
    for (const sid of ids) {
      const sw = get('SELECT * FROM swimmers WHERE id=?', sid), age = ageOf(sw)
      if (!b.override && (age == null || age < lo || age > hi)) bad(`${sw.name} is ${age == null ? 'missing a birth year' : `${age}`}. ${pr.name} is for ages ${pr.ages_label}.`)
    }
    for (const sid of ids) run('INSERT OR IGNORE INTO session_roster (session_id,swimmer_id,paid) VALUES (?,?,1)', p.id, sid)
    return sessionFull(s)
  })
  route('DELETE', '/api/sessions/:id/roster/:sid', (q, p) => { run('DELETE FROM session_roster WHERE session_id=? AND swimmer_id=?', p.id, p.sid); return sessionFull(get('SELECT * FROM sessions WHERE id=?', p.id)) })

  // Lanes (each lane splits into A / B so two swimmers can share)
  // Lanes already in use by lessons and team/program practices that day (whole lane, both halves)
  const laneRange = (txt) => { const out = []; for (const part of String(txt || '').split(',')) { const [a, b] = part.split('-').map((x) => Number(x.trim())); if (!a) continue; for (let i = a; i <= (b || a); i++) out.push(String(i)) } return out }
  const laneBlocks = (pool, date) => [
    ...all("SELECT l.id, l.lane, l.start_min, l.duration, st.name AS coach FROM lessons l LEFT JOIN staff st ON st.id=l.staff_id WHERE l.pool_id=? AND l.date=? AND l.status='booked' AND l.lane IS NOT NULL", pool, date).map((x, _, arr) => ({ lane: String(x.lane), start_min: x.start_min, duration: x.duration, label: 'Lesson', coach: x.coach,
      shared: arr.some((y) => y.id !== x.id && String(y.lane) === String(x.lane) && y.start_min < x.start_min + x.duration && x.start_min < y.start_min + y.duration) })),
    ...all('SELECT s.lanes, s.start_min, s.duration, p.name FROM sessions s JOIN programs p ON p.id=s.program_id WHERE s.pool_id=? AND s.date=?', pool, date).flatMap((x) => laneRange(x.lanes).map((lane) => ({ lane, start_min: x.start_min, duration: x.duration, label: x.name }))),
  ]
  // One swimmer per lane. Staff see every name; clients see only their own (see scrubForClient in auth.js).
  const laneRows = (pool, date) => all("SELECT lb.*, s.name AS swimmer, s.family_id, f.parent, f.phone, f.email FROM lane_bookings lb JOIN swimmers s ON s.id=lb.swimmer_id JOIN families f ON f.id=s.family_id WHERE lb.pool_id=? AND lb.date=? ORDER BY lb.start_min, CAST(lb.lane AS INTEGER)", pool, date)
  route('GET', '/api/lanes', (q) => { const pool = q.pool || defPool(), date = q.date || today(); return { bookings: laneRows(pool, date), blocked: laneBlocks(pool, date) } })
  // Checks a reservation (new or moved) and returns the reason it can't happen, or null
  const laneProblem = ({ poolId, date, start, duration, lane, swimmerId }, ignoreId = 0) => {
    const pool = get('SELECT * FROM pools WHERE id=?', poolId)
    if (!pool || !pool.lanes) return 'Pick a pool with lap lanes'
    if (!(Number(lane) >= 1 && Number(lane) <= pool.lanes)) return `Pick a lane from 1 to ${pool.lanes}`
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !(duration > 0) || start == null) return 'Pick a day, time and length'
    if (get('SELECT 1 FROM lane_bookings WHERE swimmer_id=? AND date=? AND id!=? AND start_min<? AND start_min+duration>?', swimmerId, date, ignoreId, start + duration, start)) return 'Already has a lane reserved at that time'
    if (get('SELECT 1 FROM lane_bookings WHERE pool_id=? AND date=? AND lane=? AND id!=? AND start_min<? AND start_min+duration>?', poolId, date, String(lane), ignoreId, start + duration, start)) return `Lane ${lane} is already reserved then`
    const used = laneBlocks(poolId, date).find((x) => x.lane === String(lane) && x.start_min < start + duration && x.start_min + x.duration > start)
    if (used) return `Lane ${lane} is being used for ${used.label === 'Lesson' ? 'a lesson' : used.label} then`
    return null
  }
  route('POST', '/api/lanes', (q, p, b, ctx) => {
    if (!b.swimmerId) bad('Pick who is swimming')
    if (!isMemberFam(famOfSwimmer(b.swimmerId))) bad('Lap lanes are for club members. Schedule a tour to learn about membership.')
    if (isClient(ctx) && (b.date < today() || (b.date === today() && b.start < nowMin()))) bad('That time has already passed')
    const prob = laneProblem({ ...b, lane: String(b.lane) }); if (prob) bad(prob)
    const id = Number(run('INSERT INTO lane_bookings (pool_id,date,start_min,duration,lane,half,swimmer_id) VALUES (?,?,?,?,?,?,?)', b.poolId, b.date, b.start, b.duration, String(b.lane), 'A', b.swimmerId).lastInsertRowid)
    log(b.by, `Lane ${b.lane} reserved ${b.date} ${fmtTime(b.start)}`)
    return { id }
  })
  // Staff: move a reservation to another lane, time, day or pool in one save
  route('PATCH', '/api/lanes/:id', (q, p, b) => {
    const r = get('SELECT * FROM lane_bookings WHERE id=?', p.id) || bad('Reservation not found')
    const n = { poolId: b.poolId ?? r.pool_id, date: b.date ?? r.date, start: b.start ?? r.start_min, duration: b.duration ?? r.duration, lane: String(b.lane ?? r.lane), swimmerId: r.swimmer_id }
    const prob = laneProblem(n, r.id); if (prob) bad(prob)
    run('UPDATE lane_bookings SET pool_id=?, date=?, start_min=?, duration=?, lane=? WHERE id=?', n.poolId, n.date, n.start, n.duration, n.lane, r.id)
    log(b.by, `Moved lane reservation ${r.id} to ${n.poolId} lane ${n.lane}, ${n.date} ${fmtTime(n.start)}`)
    return get('SELECT * FROM lane_bookings WHERE id=?', r.id)
  })
  route('DELETE', '/api/lanes/:id', (q, p) => { run('DELETE FROM lane_bookings WHERE id=?', p.id); return { ok: true } })

  // Message (and optionally cancel) everyone booked in a time window
  route('POST', '/api/window', (q, p, b) => {
    const staffIds = b.staffIds?.length ? b.staffIds : all('SELECT id FROM staff').map((s) => s.id)
    const lessons = all(`SELECT * FROM lessons WHERE date=? AND status!='cancelled' AND start_min<? AND start_min+duration>? AND staff_id IN (${staffIds.map(() => '?').join(',')}) ORDER BY start_min`, b.date, b.to, b.from, ...staffIds).map(lessonFull)
    const sessions = b.includePrograms ? all('SELECT * FROM sessions WHERE date=? AND start_min<? AND start_min+duration>?', b.date, b.to, b.from).map(sessionFull) : []
    const fams = new Map()
    lessons.forEach((l) => l.swimmers.forEach((s) => fams.set(s.family_id, { id: s.family_id, parent: s.parent, phone: s.phone, email: s.email })))
    sessions.forEach((s) => s.roster.forEach((r) => fams.set(r.parent, { parent: r.parent, phone: r.phone, email: r.email })))
    if (!b.send) return { lessons, sessions, families: [...fams.values()] }
    tx(() => {
      if (b.cancel) lessons.forEach((l) => run("UPDATE lessons SET status='cancelled' WHERE id=?", l.id))
      run('INSERT INTO messages (kind,subject,body,channels,recipients,recipient_count,sent_by) VALUES (?,?,?,?,?,?,?)', 'window',
        `${b.cancel ? 'Cancelled' : 'Notice'}: ${b.date} ${fmtTime(b.from)}–${fmtTime(b.to)}`, b.message, (b.channels || []).join('+'), JSON.stringify([...fams.values()].map((f) => f.email)), fams.size, b.by)
    })
    if (!tenant.demo) for (const f of fams.values()) {
      if ((b.channels || []).includes('email') && f.email) deliver(db, { channel: 'email', to: f.email, subject: `${tenant.settings.name}: ${b.date} ${fmtTime(b.from)}–${fmtTime(b.to)}`, body: b.message, familyId: f.id })
      if ((b.channels || []).includes('text') && f.phone) deliver(db, { channel: 'sms', to: f.phone, body: b.message, familyId: f.id })
    }
    log(b.by, `Time-window message to ${fams.size} families${b.cancel ? `, cancelled ${lessons.length} lessons` : ''}`)
    return { sent: fams.size, cancelled: b.cancel ? lessons.length : 0, phones: [...fams.values()].map((f) => f.phone).filter(Boolean), delivered: tenant.demo ? { email: false, sms: false } : channels() }
  })

  // Campaigns + tags
  route('GET', '/api/messages', () => all('SELECT * FROM messages ORDER BY created_at DESC LIMIT 50'))
  route('POST', '/api/messages', (q, p, b) => {
    const to = [...new Set((b.to || []).map((e) => String(e).trim().toLowerCase()).filter((e) => /\S+@\S+\.\S+/.test(e)))]
    if (!to.length) bad('Add at least one email')
    run('INSERT INTO messages (kind,subject,body,channels,recipients,recipient_count,sent_by) VALUES (?,?,?,?,?,?,?)', 'campaign', b.subject || '(no subject)', b.body || '', 'email', JSON.stringify(to), to.length, b.by)
    if (!tenant.demo) for (const e of to) deliver(db, { channel: 'email', to: e, subject: b.subject || '(no subject)', body: b.body || '' })
    if (b.saveAsTag) { const id = Number(run('INSERT OR IGNORE INTO tags (name) VALUES (?)', b.saveAsTag).lastInsertRowid) || get('SELECT id FROM tags WHERE name=?', b.saveAsTag).id; to.forEach((e) => run('INSERT OR IGNORE INTO tag_emails VALUES (?,?)', id, e)) }
    return { sent: to.length, delivered: !tenant.demo && channels().email }
  })
  route('GET', '/api/tags/:id', (q, p) => ({ ...get('SELECT * FROM tags WHERE id=?', p.id), emails: all('SELECT email FROM tag_emails WHERE tag_id=?', p.id).map((r) => r.email) }))
  route('POST', '/api/tags/:id/emails', (q, p, b) => { (b.emails || []).forEach((e) => run('INSERT OR IGNORE INTO tag_emails VALUES (?,?)', p.id, e.toLowerCase())); return { ok: true } })
  route('GET', '/api/rosters', () => {
    const out = []
    for (const pr of all('SELECT * FROM programs ORDER BY sort')) {
      const emails = all('SELECT DISTINCT f.email FROM session_roster r JOIN sessions s ON s.id=r.session_id JOIN swimmers w ON w.id=r.swimmer_id JOIN families f ON f.id=w.family_id WHERE s.program_id=? AND f.email IS NOT NULL', pr.id).map((r) => r.email)
      if (emails.length) out.push({ id: pr.id, name: pr.name, emails })
    }
    out.push({ id: 'today', name: "Today's families", emails: all("SELECT DISTINCT f.email FROM lessons l JOIN lesson_swimmers ls ON ls.lesson_id=l.id JOIN swimmers w ON w.id=ls.swimmer_id JOIN families f ON f.id=w.family_id WHERE l.date=? AND l.status!='cancelled' AND f.email IS NOT NULL", today()).map((r) => r.email) })
    out.push({ id: 'everyone', name: 'Everyone', emails: all('SELECT DISTINCT email FROM families WHERE email IS NOT NULL').map((r) => r.email) })
    return out
  })

  route('GET', '/api/weather', async () => { const s = tenant.settings; return s.weather?.show === false && !tenant.demo ? { source: null, hours: {}, off: true } : forecastDays({ lat: s.lat, lon: s.lon, tz: s.tz, demo: tenant.demo }) })
  // ---------- Group X (group exercise classes) ----------
  const GX_BOOK_AHEAD = tenant.settings.policy?.classBookAheadDays || 7 // how far ahead clients can book a class
  const gxCount = (cid, date, st) => get('SELECT count(*) c FROM gx_bookings WHERE class_id=? AND date=? AND status=?', cid, date, st).c
  const gxOcc = (c, date, familyId) => {
    const cx = get('SELECT reason FROM gx_cancellations WHERE class_id=? AND date=?', c.id, date)
    const mine = familyId ? get('SELECT id,status FROM gx_bookings WHERE class_id=? AND date=? AND family_id=?', c.id, date, familyId) : null
    const pos = mine?.status === 'waitlist' ? get("SELECT count(*) c FROM gx_bookings WHERE class_id=? AND date=? AND status='waitlist' AND id<=?", c.id, date, mine.id).c : null
    return { ...c, date, booked: gxCount(c.id, date, 'booked'), waitlist: gxCount(c.id, date, 'waitlist'), cancelled: cx?.reason ?? null, mine: mine && { ...mine, position: pos },
      past: date < today() || (date === today() && c.start_min + c.duration <= nowMin()) }
  }
  route('GET', '/api/gx', (q) => {
    const from = q.from || today(), days = Math.min(+q.days || 7, 31), out = []
    const cls = all('SELECT * FROM gx_classes WHERE active=1 ORDER BY start_min')
    for (let i = 0; i < days; i++) { const d = addDays(from, i); for (const c of cls.filter((x) => x.dow === dow(d))) out.push(gxOcc(c, d, q.familyId ? +q.familyId : null)) }
    return out
  })
  route('GET', '/api/gx/:cid/:date', (q, p) => {
    const c = get('SELECT * FROM gx_classes WHERE id=?', p.cid) || bad('Class not found')
    const roster = all(`SELECT b.*, f.phone, f.email, f.member_type FROM gx_bookings b JOIN families f ON f.id=b.family_id WHERE b.class_id=? AND b.date=? ORDER BY CASE b.status WHEN 'booked' THEN 0 ELSE 1 END, b.id`, p.cid, p.date)
    return { ...gxOcc(c, p.date), roster }
  })
  route('POST', '/api/gx/book', (q, p, b) => {
    const c = get('SELECT * FROM gx_classes WHERE id=?', b.classId) || bad('Class not found')
    const f = get('SELECT * FROM families WHERE id=?', b.familyId) || bad('Account not found')
    if (f.member_type === 'nonmember') bad('Group X classes are for club members. Schedule a tour to learn about membership.')
    if (dow(b.date) !== c.dow) bad('That class doesn\'t run on that day')
    if (get('SELECT 1 FROM gx_cancellations WHERE class_id=? AND date=?', c.id, b.date)) bad('This class is cancelled')
    if (b.date < today() || (b.date === today() && c.start_min <= nowMin())) bad('This class has already started')
    if (!b.staff && b.date > addDays(today(), GX_BOOK_AHEAD)) bad(`Classes open for booking ${GX_BOOK_AHEAD} days ahead`)
    const person = b.person || f.parent
    if (get('SELECT 1 FROM gx_bookings WHERE class_id=? AND date=? AND family_id=? AND person=?', c.id, b.date, f.id, person)) bad(`${person.split(' ')[0]} is already signed up`)
    const status = gxCount(c.id, b.date, 'booked') < c.capacity ? 'booked' : 'waitlist'
    run('INSERT INTO gx_bookings (class_id,date,family_id,person,status,created_at) VALUES (?,?,?,?,?,?)', c.id, b.date, f.id, person, status, new Date().toISOString().slice(0, 16))
    log(b.by || person, `${status === 'booked' ? 'Booked' : 'Waitlisted'} ${c.name} ${b.date} ${fmtTime(c.start_min)}`)
    return gxOcc(c, b.date, f.id)
  })
  // Cancel a booking; the first person on the waitlist moves up automatically
  route('POST', '/api/gx/unbook', (q, p, b) => {
    const bk = get('SELECT * FROM gx_bookings WHERE id=?', b.bookingId) || bad('Booking not found')
    run('DELETE FROM gx_bookings WHERE id=?', bk.id)
    let promoted = null
    if (bk.status === 'booked') {
      const next = get("SELECT * FROM gx_bookings WHERE class_id=? AND date=? AND status='waitlist' ORDER BY id LIMIT 1", bk.class_id, bk.date)
      if (next) { run("UPDATE gx_bookings SET status='booked' WHERE id=?", next.id); promoted = next.person }
    }
    log(b.by, `Cancelled class booking for ${bk.person}${promoted ? ` · ${promoted} moved off the waitlist` : ''}`)
    return { ok: true, promoted }
  })
  route('POST', '/api/gx/attendance', (q, p, b) => { run('UPDATE gx_bookings SET attended=? WHERE id=?', b.attended == null ? null : b.attended ? 1 : 0, b.bookingId); return { ok: true } })
  route('POST', '/api/gx/cancel-class', (q, p, b) => {
    run('INSERT OR REPLACE INTO gx_cancellations (class_id,date,reason,by) VALUES (?,?,?,?)', b.classId, b.date, b.reason || 'Cancelled', b.by || 'Staff')
    const n = gxCount(b.classId, b.date, 'booked') + gxCount(b.classId, b.date, 'waitlist')
    log(b.by, `Cancelled class ${b.classId} on ${b.date}: ${b.reason || ''} · ${n} notified`)
    return { notified: n }
  })
  route('POST', '/api/gx/restore-class', (q, p, b) => { run('DELETE FROM gx_cancellations WHERE class_id=? AND date=?', b.classId, b.date); return { ok: true } })

  // ---------- Tour requests (non-members → membership office) ----------
  route('GET', '/api/tours', () => all("SELECT * FROM tour_requests ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, id DESC"))
  route('POST', '/api/tours', (q, p, b) => {
    if (!String(b.name || '').trim()) bad('Name required')
    if (String(b.phone || '').replace(/\D/g, '').length < 10 && !EMAIL.test(b.email || '')) bad('Add a phone number or email so we can reach you')
    const id = Number(run('INSERT INTO tour_requests (family_id,name,phone,email,preferred,interests,notes,created_at) VALUES (?,?,?,?,?,?,?,?)',
      b.familyId || null, b.name.trim(), b.phone || '', b.email || '', b.preferred || '', (b.interests || []).join(', '), b.notes || '', new Date().toISOString().slice(0, 16)).lastInsertRowid)
    log(b.name, 'Requested a membership tour')
    return { id }
  })
  route('PATCH', '/api/tours/:id', (q, p, b) => { run('UPDATE tour_requests SET status=? WHERE id=?', b.status || 'contacted', p.id); return { ok: true } })

  // ---------- Maintenance requests ----------
  const PRIORITIES = ['low', 'medium', 'high', 'immediate']
  const MAINT_STATUS = { open: 'Open', in_progress: 'In progress', done: 'Done' }
  const stamp = () => new Date().toISOString().slice(0, 16)
  const maintRow = (m) => m && { ...m, history: JSON.parse(m.history || '[]') }
  route('GET', '/api/maintenance', (q) => {
    const where = q.status && q.status !== 'all' ? 'WHERE status=?' : ''
    const rows = all(`SELECT id,title,details,department,location,spot,category,priority,status,assigned_to,reported_by,reporter_kind,created_at,updated_at,resolved_at,needed_by, photo IS NOT NULL AS has_photo FROM maintenance ${where}
      ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END, CASE priority WHEN 'immediate' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, needed_by IS NULL, needed_by, created_at DESC`, ...(where ? [q.status] : []))
    const counts = Object.fromEntries(all('SELECT status, count(*) c FROM maintenance GROUP BY status').map((r) => [r.status, r.c]))
    counts.immediate = get("SELECT count(*) c FROM maintenance WHERE priority='immediate' AND status!='done'").c
    return { rows, counts }
  })
  route('GET', '/api/maintenance/:id', (q, p) => maintRow(get('SELECT * FROM maintenance WHERE id=?', p.id)) || bad('Request not found'))
  route('POST', '/api/maintenance', (q, p, b) => {
    const title = String(b.title || '').trim()
    if (title.length < 4) bad("Say what's wrong in a few words")
    if (b.photo && (!String(b.photo).startsWith('data:image/') || b.photo.length > 2_500_000)) bad('Photo must be an image under about 2 MB')
    const pr = PRIORITIES.includes(b.priority) ? b.priority : 'medium'
    if (b.neededBy && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(b.neededBy)) bad('Needed-by date looks wrong')
    const t = stamp()
    const id = Number(run('INSERT INTO maintenance (title,details,department,location,spot,category,priority,status,photo,reported_by,reporter_kind,created_at,updated_at,history,needed_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      title, b.details || '', b.department || null, b.location || 'Other', b.spot || '', b.category || 'Other', pr, 'open', b.photo || null, b.by || 'Staff', 'staff', t, t,
      JSON.stringify([{ at: t, by: b.by || 'Staff', text: 'Requested' }]), b.neededBy || null).lastInsertRowid)
    log(b.by, `Maintenance request: ${title} (${pr})`)
    return maintRow(get('SELECT * FROM maintenance WHERE id=?', id))
  })
  route('PATCH', '/api/maintenance/:id', (q, p, b) => {
    const m = get('SELECT * FROM maintenance WHERE id=?', p.id) || bad('Request not found')
    const hist = JSON.parse(m.history || '[]'), t = stamp(), by = b.by || 'Staff'
    const next = { status: m.status, priority: m.priority, assigned_to: m.assigned_to, resolved_at: m.resolved_at, needed_by: m.needed_by }
    if (b.status && b.status !== m.status) {
      if (!MAINT_STATUS[b.status]) bad('Unknown status')
      next.status = b.status; next.resolved_at = b.status === 'done' ? t : null
      hist.push({ at: t, by, text: `Marked ${MAINT_STATUS[b.status].toLowerCase()}${b.note ? `: ${b.note}` : ''}` })
    } else if (b.note) hist.push({ at: t, by, text: b.note })
    if (b.priority && b.priority !== m.priority) { if (!PRIORITIES.includes(b.priority)) bad('Unknown importance'); next.priority = b.priority; hist.push({ at: t, by, text: `Importance set to ${b.priority}` }) }
    if (b.neededBy !== undefined && b.neededBy !== m.needed_by) { next.needed_by = b.neededBy || null; hist.push({ at: t, by, text: b.neededBy ? `Needed by changed to ${b.neededBy.replace('T', ' ')}` : 'Needed-by time removed' }) }
    if (b.assignedTo !== undefined && b.assignedTo !== m.assigned_to) { next.assigned_to = b.assignedTo || null; hist.push({ at: t, by, text: b.assignedTo ? `Assigned to ${b.assignedTo}` : 'Unassigned' }) }
    run('UPDATE maintenance SET status=?,priority=?,assigned_to=?,resolved_at=?,needed_by=?,updated_at=?,history=? WHERE id=?', next.status, next.priority, next.assigned_to, next.resolved_at, next.needed_by, t, JSON.stringify(hist), p.id)
    return maintRow(get('SELECT * FROM maintenance WHERE id=?', p.id))
  })

  // ---------- Landscaping schedule (out-of-the-ordinary work on the property) ----------
  route('GET', '/api/landscaping', (q) => all('SELECT * FROM landscaping WHERE coalesce(end_date,date)>=? ORDER BY date, start_min', q.from || addDays(today(), -1)))
  route('POST', '/api/landscaping', (q, p, b) => {
    const title = String(b.title || '').trim()
    if (title.length < 4) bad('Describe the work in a few words')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) bad('Pick a date')
    const end = b.endDate && b.endDate >= b.date ? b.endDate : b.date
    if (b.startMin != null && b.endMin != null && +b.endMin <= +b.startMin) bad('End time must be after the start time')
    const id = Number(run('INSERT INTO landscaping (title,details,location,date,end_date,start_min,end_min,impact,posted_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      title, b.details || '', b.location || 'Other', b.date, end, b.startMin ?? null, b.endMin ?? null, (b.impact || []).join(' · '), b.by || 'Staff', stamp()).lastInsertRowid)
    log(b.by, `Landscaping posted: ${title} on ${b.date}`)
    return get('SELECT * FROM landscaping WHERE id=?', id)
  })
  route('DELETE', '/api/landscaping/:id', (q, p) => { run('DELETE FROM landscaping WHERE id=?', p.id); return { ok: true } })

  route('GET', '/api/activity', () => all('SELECT * FROM activity ORDER BY id DESC LIMIT 30'))


  clubRoutes({ route, all, get, run, tx, bad, log, today, addDays, nowMin, fmtTime, dow })
  tenantRoutes({ route, all, get, run, tx, bad, log, db, tenant })
  return routes
}
