import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'

// ---------- brand colors ----------
// Each business picks a brand color. We keep it readable on white (sunlight!) by darkening it if needed,
// and derive a light tint and a deep shade from it.
export const BRAND_PRESETS = [['Wave', '#0A7A8A'], ['Ocean', '#1F5FD6'], ['Court', '#15803D'], ['Ember', '#C2410C'], ['Berry', '#B4236B'], ['Violet', '#6D3FD1'], ['Graphite', '#334155']]
export const DEFAULT_BRAND = '#0A7A8A'
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255] }
const rgbHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
export const contrastOnWhite = (hex) => { const c = hexRgb(hex); return c ? 1.05 / (lum(c) + 0.05) : 1 }
const mix = (c, to, t) => c.map((v, i) => v + (to[i] - v) * t)
export function brandColors(hex) {
  let c = hexRgb(hex) || hexRgb(DEFAULT_BRAND), n = 0
  while (1.05 / (lum(c) + 0.05) < 4.6 && n++ < 40) c = mix(c, [0, 0, 0], 0.06) // darken until text on it (and it on white) is readable
  return { accent: rgbHex(c), soft: rgbHex(mix(c, [255, 255, 255], 0.9)), deep: rgbHex(mix(c, [0, 0, 0], 0.28)), adjusted: n > 0 }
}
// Two-tone look: a business can add a second, lighter brand color ("tint"). Then the whole app goes to its
// colors: text and lines take a shade of the main color instead of gray, the home tiles and banners use the
// two colors, and white stays the background. Without a tint, the standard gray/ink base is used.
const TWO_TONE_VARS = ['--ink', '--ink-2', '--ink-3', '--line', '--line-2', '--bg-2', '--bg-3', '--brand-dark', '--brand-light']
export function applyTheme(hex, tint) {
  const b = brandColors(hex), r = document.documentElement.style
  r.setProperty('--accent', b.accent); r.setProperty('--accent-soft', b.soft); r.setProperty('--accent-deep', b.deep)
  const t = hexRgb(tint), a = hexRgb(b.accent)
  document.documentElement.classList.toggle('two-tone', !!t)
  if (!t) TWO_TONE_VARS.forEach((k) => r.removeProperty(k))
  else {
    const W = [255, 255, 255], K = [0, 0, 0]
    r.setProperty('--ink', rgbHex(mix(a, K, 0.55))); r.setProperty('--ink-2', rgbHex(mix(a, K, 0.25))); r.setProperty('--ink-3', rgbHex(mix(a, W, 0.12)))
    r.setProperty('--line', rgbHex(mix(t, W, 0.84))); r.setProperty('--line-2', rgbHex(mix(t, W, 0.7)))
    r.setProperty('--bg-2', rgbHex(mix(t, W, 0.94))); r.setProperty('--bg-3', rgbHex(mix(t, W, 0.86)))
    r.setProperty('--brand-dark', b.accent); r.setProperty('--brand-light', tint)
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff')
  return b
}
// The business's logo, or its first letter in a brand-colored square
export function BizMark({ biz, size = 32 }) {
  if (biz?.brand?.logo) return <img className="biz-logo" style={{ height: size }} src={biz.brand.logo} alt={biz.name} />
  return <span className="biz-mark" style={{ width: size, height: size, fontSize: size * 0.46 }} aria-hidden="true">{(biz?.name || '?').trim().charAt(0).toUpperCase()}</span>
}

// ---------- api ----------
// Every call goes to one business: /api/b/<business>/…  The sign-in token (if any) rides along.
let SLUG = 'demo', TOKEN = null
export const setApi = (slug, token) => { SLUG = slug; TOKEN = token || null }
export const apiSlug = () => SLUG
const call = async (url, opts, auth) => {
  const r = await fetch(url, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(auth && TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  const j = await r.json().catch(() => ({}))
  if (r.status === 401 && auth && TOKEN) window.dispatchEvent(new Event('clubwave-signed-out'))
  if (!r.ok) throw new Error(j.error || 'Something went wrong')
  return j
}
export const api = (path, opts = {}) => call(`/api/b/${SLUG}${path}`, opts, true)
export const platform = (path, body) => call(`/api/platform${path}`, body ? { body } : {}, false)
// Phone helpers: a Text button opens the phone's own messaging app with the message already typed
export const tel = (p) => String(p || '').replace(/[^\d+]/g, '')
export const smsHref = (phone, body) => `sms:${tel(phone)}${body ? `?&body=${encodeURIComponent(body)}` : ''}`
export const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1)
export const ageOn = (birthdate) => { if (!birthdate) return null; const t = new Date(), [y, m, d] = birthdate.split('-').map(Number); return t.getFullYear() - y - (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d) ? 1 : 0) }
export const fmtBirthday = (b) => { if (!b) return ''; const [y, m, d] = b.split('-').map(Number); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}, ${y}` }
export const copyText = async (text) => { try { await navigator.clipboard.writeText(text); return true } catch { return false } }
export function useApi(path, deps = []) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const load = useCallback(() => { if (!path) return; api(path).then(setData).catch((e) => setErr(e.message)) }, [path]) // eslint-disable-line
  useEffect(() => { load() }, [load, ...deps]) // eslint-disable-line
  return [data, load, err, setData]
}

// ---------- time & money ----------
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d) }
export const dow = (s) => toDate(s).getDay()
const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], DL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayShort = (s) => D[dow(s)]
export const dayLong = (s) => DL[dow(s)]
export const fmtDay = (s) => { const d = toDate(s); return `${D[d.getDay()]}, ${M[d.getMonth()]} ${d.getDate()}` }
export const fmtDayLong = (s) => { const d = toDate(s); return `${DL[d.getDay()]}, ${M[d.getMonth()]} ${d.getDate()}` }
export const fmtTime = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}` }
export const fmtTimeShort = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}${mm ? ':' + String(mm).padStart(2, '0') : ''}${h >= 12 ? 'p' : 'a'}` }
export const fmtRange = (s, d) => `${fmtTime(s)} – ${fmtTime(s + d)}`
export const money = (n) => (n === 0 ? 'Free' : `$${Number(n).toFixed(2).replace(/\.00$/, '')}`)
export const first = (name) => name.split(' ')[0]
// Weekly repeat runs until a chosen date (inclusive). Returns how many weekly lessons that is.
export const weeksUntil = (from, until) => (until ? Math.max(1, Math.floor((toDate(until) - toDate(from)) / (7 * 864e5)) + 1) : 1)
export function UntilPicker({ from, value, onChange }) {
  const n = weeksUntil(from, value)
  const last = addDays(from, (n - 1) * 7)
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row between wrap">
        <label className="sm muted" htmlFor="until">Repeat until</label>
        <input id="until" type="date" className="input" style={{ width: 'auto' }} min={addDays(from, 7)} value={value || ''} onChange={(e) => e.target.value && onChange(e.target.value)} />
      </div>
      <div className="xs muted">{n} lesson{n > 1 ? 's' : ''} · every {dayLong(from)} · {fmtDay(from)} to {fmtDay(last)}</div>
    </div>
  )
}
export const lessonKind = (l) => (l.swimmers?.length > 1 ? 'together' : l.pair_id?.startsWith('X') ? 'same time' : l.pair_id ? 'back-to-back' : 'private')

// ---------- app context ----------
export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

// ---------- icons (stroke) ----------
const P = {
  back: 'M15 18l-6-6 6-6', chev: 'M9 6l6 6-6 6', left: 'M15 18l-6-6 6-6', right: 'M9 6l6 6-6 6', down: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5L20 7', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  cal: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4', users: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  user: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6', msg: 'M4 5h16v11H8l-4 4z', phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
  lane: 'M4 3v18M20 3v18M12 3v3M12 9v3M12 15v3', home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  swim: 'M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M7 14l4-4-2-3 5-2 3 5M17 6a2 2 0 1 0 0-.1',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', pin: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  card: 'M3 6h18v12H3zM3 10h18', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  storm: 'M7 16a5 5 0 1 1 1-9.9A6 6 0 0 1 19 8a4 4 0 0 1 0 8M13 12l-3 5h4l-3 5', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  attend: 'M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', paste: 'M9 3h6v3H9zM7 5H5v16h14V5h-2', tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
  ticket: 'M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z', sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  wind: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8',
  tool: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  gx: 'M14 4a2 2 0 1 0 0-.1M6 21l3-5 3 2v3M5 12l3-3 4 1 2 3 4-1M12 10l-1 5',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', block: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', cake: 'M4 21h16M5 21v-8h14v8M5 16c2 2 3-1 5 0s3 2 4 0 3-2 5 0M12 13V9M12 6a1 1 0 1 0 0-.1', lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3', alert: 'M12 3l10 18H2zM12 10v4M12 17h.01',
}
export function Icon({ n, size = 20, stroke = 2 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
}

const initials = (n) => n.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
const hue = (n) => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
export function Avatar({ name, color, size = '' }) {
  return <span className={`av ${size}${color ? ' av-set' : ''}`} style={{ background: color || `hsl(${hue(name)} 30% 45%)` }}>{initials(name)}</span>
}
export const Switch = ({ on, onChange, label }) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />

export function Drawer({ title, onClose, children, footer, right }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="drawer-h"><h2 className="ellip">{title}</h2>{right}<button className="iconbtn" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>
        <div className="drawer-b">{children}</div>
        {footer && <div className="drawer-f">{footer}</div>}
      </div>
    </div>
  )
}
export function Modal({ children, onClose }) {
  return <div className="modal-wrap" onClick={onClose}><div className="modal" role="dialog" onClick={(e) => e.stopPropagation()}>{children}</div></div>
}

export function DateStrip({ value, onChange, from, days = 21, showWeather }) {
  const { weather } = useApp()
  const list = Array.from({ length: days }, (_, i) => addDays(from, i))
  return (
    <div className="dates">
      {list.map((d) => {
        const w = showWeather && weather?.hours?.[d]?.[16]
        return (
          <button key={d} className={`date ${d === value ? 'on' : ''}`} onClick={() => onChange(d)}>
            <div className="d1">{dayShort(d)}</div><div className="d2">{toDate(d).getDate()}</div>
            {w ? <div className="d3">{w.temp}°</div> : <div className="d3">{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][toDate(d).getMonth()]}</div>}
          </button>
        )
      })}
    </div>
  )
}

// Weather for a date+time. Guideline: swimmers 6 and under need 70°F+ and wind ≤10 mph.
export function wxAt(weather, date, mins) { return weather?.hours?.[date]?.[Math.floor(mins / 60)] || null }
// Weather across a lesson's exact time frame: every forecast hour the lesson touches.
export function wxRange(weather, date, start, dur = 30) {
  const hrs = []
  for (let h = Math.floor(start / 60); h <= Math.floor((start + Math.max(dur, 1) - 1) / 60); h++) { const w = weather?.hours?.[date]?.[h]; if (w) hrs.push(w) }
  if (!hrs.length) return null
  const t = hrs.map((w) => w.temp)
  return { lo: Math.min(...t), hi: Math.max(...t), temp: Math.min(...t), wind: Math.max(...hrs.map((w) => w.wind)), rain: Math.max(...hrs.map((w) => w.rain ?? 0)) }
}
export const wxLabel = (r) => `${r.lo === r.hi ? r.lo : `${r.lo}–${r.hi}`}° · ${r.wind} mph${r.rain >= 40 ? ` · ${r.rain}% rain` : ''}`
export const wxShort = (r) => `${r.lo === r.hi ? r.lo : `${r.lo}–${r.hi}`}° ${r.wind}mph${r.rain >= 40 ? ` ☂${r.rain}%` : ''}`
export const wxRule = { on: true, age: 6, minTemp: 70, maxWind: 10 }
export const youngOk = (w) => !w || !wxRule.on || (w.temp >= wxRule.minTemp && w.wind <= wxRule.maxWind && (w.rain ?? 0) < 50)
export function Weather({ date, start, dur, youngest, compact }) {
  const { weather } = useApp()
  const w = dur ? wxRange(weather, date, start, dur) : wxAt(weather, date, start)
  if (!w) return compact || !weather?.source ? null : <div className="wx faint">Forecast not available yet for this date.</div>
  const ok = youngOk(w)
  if (compact) return <span className={`badge ${ok ? '' : 'warn'}`}>{w.lo != null ? wxLabel(w) : `${w.temp}° · ${w.wind} mph`}</span>
  return (
    <div className={`wx ${ok ? '' : 'cold'}`}>
      <Icon n={w.rain >= 40 ? 'storm' : 'sun'} />
      <div className="grow">
        <div className="b">{w.lo != null && w.lo !== w.hi ? `${w.lo}–${w.hi}` : w.temp}°F · wind {w.wind} mph{w.rain ? ` · ${w.rain}% rain` : ''}</div>
        {wxRule.on && <div className="xs muted">{ok ? 'Good weather for being outside.' : youngest != null && youngest <= wxRule.age ? `Below our guideline for ages ${wxRule.age} and under (${wxRule.minTemp}°F+, low wind). Consider another time.` : `Cool or windy. Ages ${wxRule.age} and under do best at ${wxRule.minTemp}°F+ with low wind.`}</div>}
      </div>
    </div>
  )
}

export function Empty({ children }) { return <div className="empty">{children}</div> }

// Search swimmers by name, parent, email or phone
export function ClientSearch({ onPick, placeholder = 'Search name, parent, email or phone', autoFocus }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState([])
  useEffect(() => { const id = setTimeout(() => { if (q.trim().length < 2) return setRes([]); api('/search?q=' + encodeURIComponent(q)).then(setRes).catch(() => {}) }, 150); return () => clearTimeout(id) }, [q])
  return (
    <div className="col">
      <div className="search"><Icon n="search" size={18} /><input className="input" autoFocus={autoFocus} placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" /></div>
      {q.trim().length >= 2 && (res.length ? (
        <div className="card list">
          {res.map((s) => (
            <button key={s.id} className="item" onClick={() => { onPick(s); setQ('') }}>
              <Avatar name={s.name} size="sm" />
              <div className="grow"><div className="b ellip">{s.name}{s.age != null && <span className="faint"> · {s.age}</span>}</div>
                <div className="xs muted ellip">{s.parent === s.name ? 'Account holder' : s.parent} · {s.phone} · {s.email}</div></div>
            </button>
          ))}
        </div>
      ) : <div className="faint sm">No match.</div>)}
    </div>
  )
}

// Screen history with a Back button. Also hooks the phone's back gesture / browser back.
// go(next) pushes the current screen; back() returns to the previous one.
export function useNavStack(initial) {
  const [cur, setCur] = useState(initial)
  const curRef = useRef(initial), stack = useRef([]), pushed = useRef(0)
  const [depth, setDepth] = useState(0)
  const pop = useCallback(() => {
    if (!stack.current.length) return
    const prev = stack.current.pop(); curRef.current = prev; setCur(prev); setDepth(stack.current.length); window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    const onPop = () => { if (pushed.current > 0) { pushed.current--; pop() } }
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop)
  }, [pop])
  const go = useCallback((next) => {
    if (JSON.stringify(next) === JSON.stringify(curRef.current)) return
    stack.current.push(curRef.current)
    try { window.history.pushState({ clubNav: stack.current.length }, ''); pushed.current++ } catch { /* sandboxed frame: in-app back still works */ }
    curRef.current = next; setCur(next); setDepth(stack.current.length); window.scrollTo(0, 0)
  }, [])
  const back = useCallback(() => {
    if (!stack.current.length) return
    const before = stack.current.length
    if (pushed.current > 0) {
      try {
        window.history.back()
        // Some embedded views never fire popstate; fall back to an in-app pop
        setTimeout(() => { if (stack.current.length === before) { pushed.current = Math.max(0, pushed.current - 1); pop() } }, 350)
        return
      } catch { /* fall through */ }
    }
    pop()
  }, [pop])
  return { cur, go, back, depth, prev: stack.current[stack.current.length - 1] }
}

// Text / Call / Email in one row. Text opens the phone's messaging app with `body` already typed.
export function Contact({ phone, email, body, subject }) {
  if (!phone && !email) return null
  return (
    <div className="row contact">
      {phone && <a className="btn secondary sm grow" href={smsHref(phone, body)}><Icon n="msg" size={16} />Text</a>}
      {phone && <a className="btn secondary sm grow" href={`tel:${tel(phone)}`}><Icon n="phone" size={16} />Call</a>}
      {email && <a className="btn secondary sm grow" href={`mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`}><Icon n="mail" size={16} />Email</a>}
    </div>
  )
}
// Time of day as a native picker (phones show their own wheel). Value is minutes after midnight.
const toHHMM = (m) => (m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
export function TimeInput({ value, onChange, label, id }) {
  return <input id={id} type="time" step={900} className="input time" aria-label={label} value={toHHMM(value)} onChange={(e) => { if (!e.target.value) return; const [h, m] = e.target.value.split(':').map(Number); onChange(h * 60 + m) }} />
}

// The name members see for this business's app: its own app name (e.g. "Cooper Connect") if set, else the business name
export const appTitle = (biz) => biz?.brand?.appName || biz?.name || ''
