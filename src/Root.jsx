import { useEffect, useState, useCallback } from 'react'
import { setApi, api, platform, Icon, applyTheme, DEFAULT_BRAND, BizMark } from './ui/kit.jsx'
import App from './App.jsx'
import { AuthScreen, Claim } from './member/Auth.jsx'

// The front door. Web addresses:
//   /               Clubwave home (start a business, sign in, try the demo)
//   /demo           the demo business
//   /new            create a business
//   /signin         sign in (finds your business from your email)
//   /b/<business>   that business's app: clients book here, staff run the day here
//   /b/<business>/join/<code>   one-time invite link (set a password)
const tokenKey = (slug) => `cw:${slug}`
const getToken = (slug) => { try { return localStorage.getItem(tokenKey(slug)) } catch { return null } }
const putToken = (slug, t) => { try { t ? localStorage.setItem(tokenKey(slug), t) : localStorage.removeItem(tokenKey(slug)) } catch { /* private mode */ } }

export default function Root() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => { const f = () => setPath(location.pathname); window.addEventListener('popstate', f); return () => window.removeEventListener('popstate', f) }, [])
  const nav = useCallback((to, replace) => { history[replace ? 'replaceState' : 'pushState']({}, '', to); setPath(to.split('?')[0]); window.scrollTo(0, 0) }, [])
  const m = path.match(/^\/b\/([a-z0-9-]+)(?:\/join\/([a-f0-9]+))?\/?$/)
  if (path !== '/demo' && !m) applyTheme(DEFAULT_BRAND)
  if (path === '/demo') return <Business key="demo" slug="demo" nav={nav} />
  if (path === '/cooper') return <Business key="cooper" slug="cooper" nav={nav} /> // private pitch copy, not linked anywhere
  // Static demo build (Netlify/GitHub Pages): only the demo businesses exist, and every other address opens the Cooper copy
  if (import.meta.env.VITE_STATIC) return <Business key="cooper" slug="cooper" nav={nav} />
  if (m) return <Business key={m[1]} slug={m[1]} join={m[2]} nav={nav} />
  if (path === '/new') return <Create nav={nav} />
  if (path === '/signin') return <SignIn nav={nav} />
  return <Landing nav={nav} />
}

function Business({ slug, join, nav }) {
  const demo = slug === 'demo' || slug === 'cooper' // the demo, or a private pitch copy of it
  const [token, setTokenRaw] = useState(() => (demo ? null : getToken(slug)))
  const [pub, setPub] = useState(null), [err, setErr] = useState(null)
  setApi(slug, token)
  const setToken = (t) => { putToken(slug, t); setApi(slug, t); setTokenRaw(t) }
  useEffect(() => { api('/public').then(setPub).catch((e) => setErr(e.message)) }, [slug])
  useEffect(() => { const f = () => setToken(null); window.addEventListener('clubwave-signed-out', f); return () => window.removeEventListener('clubwave-signed-out', f) }, [slug]) // eslint-disable-line
  useEffect(() => {
    if (!pub) return
    const name = pub.brand?.appName || pub.name
    document.title = demo && !pub.brand?.appName ? 'Clubwave demo' : name
    applyTheme(pub.brand?.color, pub.brand?.tint)
    // "Add to Home Screen" uses the business's app name
    let m = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (!m) { m = document.createElement('meta'); m.name = 'apple-mobile-web-app-title'; document.head.appendChild(m) }
    m.content = name
    const l = document.querySelector('link[rel="manifest"]'); if (l && pub.slug) l.href = `/b/${pub.slug}/manifest.webmanifest`
  }, [pub, demo])
  if (err) return <div className="signin"><div className="box col"><h2>We couldn't find that page</h2><p className="muted">{err}</p><button className="btn" onClick={() => nav('/')}>Go to Clubwave</button></div></div>
  if (!pub) return <div className="signin"><div className="faint">Loading…</div></div>
  if (demo) return <App slug={slug} goHome={() => nav('/')} />
  if (join) return <Claim pub={pub} token={join} onDone={(t) => { setToken(t); nav(`/b/${slug}`, true) }} onSignIn={() => nav(`/b/${slug}`, true)} />
  if (!token) return <AuthScreen pub={pub} onAuth={setToken} />
  return <App slug={slug} onSignOut={() => setToken(null)} />
}

export const Mark = ({ size = 30 }) => <span className="cw-mark" aria-hidden="true"><svg viewBox="0 0 64 64" width={size} height={size}><rect width="64" height="64" rx="16" fill="currentColor" /><path d="M12 30c6 0 6-7 13-7s7 7 13 7 7-7 14-7" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" /><path d="M12 43c6 0 6-7 13-7s7 7 13 7 7-7 14-7" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="6" strokeLinecap="round" /></svg></span>

function Landing({ nav }) {
  useEffect(() => { document.title = 'Clubwave: scheduling built around families' }, [])
  const points = [
    ['users', 'Built around families', 'One parent, several kids, a second guardian, a grandparent who does pick-up. Book two kids together, back to back, or at the same time with different coaches.'],
    ['clock', 'Availability that keeps up with you', 'Change today\'s hours in two taps. Block a dentist appointment. Split your day. Clients only ever see what\'s really open.'],
    ['cal', 'One calendar', 'Everything flows to your Google Calendar, and your personal events block booking automatically.'],
    ['msg', 'Reach a parent in one tap', 'Every name has Text, Call and Email right beside it, with the message already started.'],
    ['sun', 'Weather on every time slot', 'Outdoor lessons show the forecast for that exact half hour, before anyone books.'],
    ['repeat', 'Weekly lessons, until a date', 'Recurring bookings run to the date you pick, and show the weeks that don\'t fit before you commit.'],
  ]
  return (
    <div className="land">
      <header className="land-top"><div className="land-in row between">
        <div className="row" style={{ gap: 10 }}><Mark /><span className="land-name">Clubwave</span></div>
        <div className="row"><button className="btn ghost sm" onClick={() => nav('/signin')}>Sign in</button><button className="btn sm" onClick={() => nav('/new')}>Start free</button></div>
      </div></header>
      <section className="land-hero"><div className="land-in">
        <p className="land-eyebrow">For coaches, studios and clubs</p>
        <h1 className="display">Scheduling that finally<br />understands <em>families.</em></h1>
        <p className="land-lead">Lessons, classes and appointments in one calm app. Simple enough for a parent booking at a red light. Complete enough to run the whole business.</p>
        <div className="row wrap" style={{ gap: 12 }}>
          <button className="btn lg" onClick={() => nav('/new')}>Set up your business</button>
          <button className="btn secondary lg" onClick={() => nav('/demo')}>Play with the demo<Icon n="chev" size={18} /></button>
        </div>
        <p className="xs faint" style={{ marginTop: 14 }}>The demo is a made-up club with made-up people. Nothing you do there affects anything real.</p>
      </div></section>
      <section className="land-in land-grid">
        {points.map(([ic, t, d]) => <div key={t} className="land-card"><span className="land-ic"><Icon n={ic} size={22} stroke={1.7} /></span><h3>{t}</h3><p>{d}</p></div>)}
      </section>
      <footer className="land-in land-foot"><span>Clubwave</span><span className="faint">Scheduling for people who teach.</span></footer>
    </div>
  )
}

const Shell = ({ nav, title, sub, children }) => (
  <div className="auth">
    <div className="auth-box">
      <button className="row auth-brand" onClick={() => nav('/')} aria-label="Clubwave home"><Mark /><span className="land-name">Clubwave</span></button>
      <h1 className="display sm">{title}</h1>
      {sub && <p className="muted" style={{ margin: '6px 0 0' }}>{sub}</p>}
      {children}
    </div>
  </div>
)

function Create({ nav }) {
  const [kinds, setKinds] = useState({})
  const [f, setF] = useState({ business: '', kind: 'swim', name: '', email: '', phone: '', password: '' })
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  useEffect(() => { document.title = 'Set up your business · Clubwave'; platform('/status').then((s) => setKinds(s.kinds)).catch(() => {}) }, [])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      const r = await platform('/businesses', { ...f, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
      putToken(r.slug, r.token); nav(`/b/${r.slug}`)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Shell nav={nav} title="Set up your business" sub="Two minutes. You can change everything later.">
      <form className="col gap16" style={{ marginTop: 22 }} onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="nb">Business name</label><input id="nb" className="input" placeholder="Northside Swim School" value={f.business} onChange={set('business')} autoFocus /></div>
        <div className="field"><label htmlFor="nk">What kind of business?</label><select id="nk" className="input" value={f.kind} onChange={set('kind')}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><span className="xs muted">Sets the starting words (swimmer, athlete, client…) and features.</span></div>
        <div className="field"><label htmlFor="nn">Your name</label><input id="nn" className="input" autoComplete="name" placeholder="First and last name" value={f.name} onChange={set('name')} /></div>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="field grow"><label htmlFor="ne">Email</label><input id="ne" className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} /></div>
          <div className="field grow"><label htmlFor="np">Mobile</label><input id="np" className="input" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} /></div>
        </div>
        <div className="field"><label htmlFor="nw">Password</label><input id="nw" className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} /><span className="xs muted">At least 8 characters.</span></div>
        {err && <div className="note bad" role="alert">{err}</div>}
        <button className="btn block lg" disabled={busy}>{busy ? 'Setting up…' : 'Create my business'}</button>
        <button type="button" className="btn ghost block" onClick={() => nav('/signin')}>I already have an account</button>
      </form>
    </Shell>
  )
}

function SignIn({ nav }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null), [many, setMany] = useState(null)
  useEffect(() => { document.title = 'Sign in · Clubwave' }, [])
  const enter = (r) => { putToken(r.slug, r.token); nav(`/b/${r.slug}`) }
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { const r = await platform('/login', { email, password }); r.forEach((x) => putToken(x.slug, x.token)); if (r.length === 1) enter(r[0]); else setMany(r) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  if (many) return (
    <Shell nav={nav} title="Where to?" sub="Your email is used at more than one place.">
      <div className="card list" style={{ marginTop: 22 }}>{many.map((r) => <button key={r.slug} className="item" onClick={() => enter(r)}><div className="grow"><div className="b">{r.name}</div><div className="sm muted">{r.role === 'client' ? 'Client' : r.role === 'owner' ? 'Owner' : 'Staff'}</div></div><Icon n="chev" /></button>)}</div>
    </Shell>
  )
  return (
    <Shell nav={nav} title="Welcome back" sub="Sign in to your business or your family's bookings.">
      <form className="col gap16" style={{ marginTop: 22 }} onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="se">Email</label><input id="se" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
        <div className="field"><label htmlFor="sp">Password</label><input id="sp" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {err && <div className="note bad" role="alert">{err}</div>}
        <button className="btn block lg" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="sm muted" style={{ margin: 0 }}>Forgot your password? Ask the business for a new sign-in link. Owners: see “Reset a password” in the README.</p>
        <button type="button" className="btn ghost block" onClick={() => nav('/new')}>Set up a new business</button>
      </form>
    </Shell>
  )
}
