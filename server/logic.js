// Scheduling rules: working hours, date-specific hours, blocked time, conflicts, open times and recurring series.
import { addDays, dow } from './dates.js'

const overlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1

// Everything that makes a staff member unavailable on a date: appointments, program sessions,
// classes they teach, personal/blocked time, and busy time imported from their Google Calendar.
export function busyBlocks(db, staffId, date, ignoreLessonIds = [], ignoreBlockId = null) {
  const out = []
  for (const l of db.prepare("SELECT id,start_min,duration FROM lessons WHERE staff_id=? AND date=? AND status!='cancelled'").all(staffId, date)) {
    if (!ignoreLessonIds.includes(l.id)) out.push({ start: l.start_min, end: l.start_min + l.duration, kind: 'lesson' })
  }
  for (const s of db.prepare('SELECT start_min,duration FROM sessions WHERE coach_id=? AND date=?').all(staffId, date)) {
    out.push({ start: s.start_min, end: s.start_min + s.duration, kind: 'program' })
  }
  for (const c of db.prepare('SELECT id,start_min,duration FROM gx_classes WHERE instructor_id=? AND dow=? AND active=1').all(staffId, dow(date))) {
    if (!db.prepare('SELECT 1 FROM gx_cancellations WHERE class_id=? AND date=?').get(c.id, date)) out.push({ start: c.start_min, end: c.start_min + c.duration, kind: 'class' })
  }
  for (const b of db.prepare('SELECT id,start_min,end_min FROM blocks WHERE staff_id=? AND date=?').all(staffId, date)) {
    if (b.id !== ignoreBlockId) out.push({ start: b.start_min, end: b.end_min, kind: 'block' })
  }
  for (const b of db.prepare('SELECT start_min,end_min FROM ext_busy WHERE staff_id=? AND date=?').all(staffId, date)) out.push({ start: b.start_min, end: b.end_min, kind: 'external' })
  return out
}

// Working hours for a date as [[start,end], ...]. A date-specific entry replaces the weekly hours for that day.
export function availWindows(db, staffId, date) {
  const ov = db.prepare('SELECT start_min,end_min,closed FROM avail_overrides WHERE staff_id=? AND date=? ORDER BY start_min').all(staffId, date)
  if (ov.length) return ov.some((o) => o.closed) ? [] : ov.map((o) => [o.start_min, o.end_min])
  return db.prepare('SELECT start_min,end_min FROM availability WHERE staff_id=? AND dow=? ORDER BY start_min').all(staffId, dow(date)).map((r) => [r.start_min, r.end_min])
}
// Kept for older callers: the overall span of the day's hours
export function availWindow(db, staffId, date) {
  const w = availWindows(db, staffId, date)
  return w.length ? [Math.min(...w.map((x) => x[0])), Math.max(...w.map((x) => x[1]))] : null
}

// 'ok' | 'busy' | 'outside'
export function slotStatus(db, staffId, date, start, dur, ignore = [], ignoreBlockId = null) {
  if (busyBlocks(db, staffId, date, ignore, ignoreBlockId).some((b) => overlap(start, start + dur, b.start, b.end))) return 'busy'
  if (!availWindows(db, staffId, date).some((w) => start >= w[0] && start + dur <= w[1])) return 'outside'
  return 'ok'
}

export function openTimes(db, staffId, date, dur, ignore = [], step = 15) {
  const busy = busyBlocks(db, staffId, date, ignore)
  const out = []
  for (const w of availWindows(db, staffId, date)) {
    for (let m = w[0]; m + dur <= w[1]; m += step) if (!busy.some((b) => overlap(m, m + dur, b.start, b.end))) out.push(m)
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

export function nearestOpen(db, staffId, date, want, dur, n = 3) {
  return openTimes(db, staffId, date, dur)
    .sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b).slice(0, n).sort((a, b) => a - b)
}

export function buildSeries(db, { staffId, firstDate, start, dur, weeks }) {
  return Array.from({ length: weeks }, (_, i) => {
    const date = addDays(firstDate, i * 7)
    const status = slotStatus(db, staffId, date, start, dur)
    const alts = status === 'ok' ? [] : nearestOpen(db, staffId, date, start, dur)
    return { date, status, alts }
  })
}
