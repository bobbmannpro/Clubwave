// Date helpers. Dates are 'YYYY-MM-DD' strings, times are minutes after midnight.
// "Today" and "now" follow the business's time zone (set per request with setTZ), not the server's.
const pad = (n) => String(n).padStart(2, '0')
let TZ = null
export const setTZ = (tz) => { TZ = tz || null }
export const getTZ = () => TZ || Intl.DateTimeFormat().resolvedOptions().timeZone
const parts = () => {
  const d = new Date()
  if (!TZ) return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() }
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
    const g = (t) => Number(f.find((x) => x.type === t).value)
    return { y: g('year'), m: g('month'), d: g('day'), h: g('hour'), mi: g('minute') }
  } catch { return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() } }
}
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => { const p = parts(); return `${p.y}-${pad(p.m)}-${pad(p.d)}` }
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d) }
export const dow = (s) => toDate(s).getDay()
export const t = (h, m = 0) => h * 60 + m
export const nowMin = () => { const p = parts(); return p.h * 60 + p.mi }
export const stamp = () => new Date().toISOString().slice(0, 16)
export const fmtTime = (mins) => {
  const h = Math.floor(mins / 60), m = mins % 60
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`
}
// Exact age from a 'YYYY-MM-DD' birthdate (falls back to birth year)
export const ageFrom = (birthdate, birthYear) => {
  const T = today()
  if (birthdate && /^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return Number(T.slice(0, 4)) - Number(birthdate.slice(0, 4)) - (T.slice(5) < birthdate.slice(5) ? 1 : 0)
  return birthYear ? Number(T.slice(0, 4)) - birthYear : null
}
