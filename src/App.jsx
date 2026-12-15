import { useEffect, useState, useCallback, useRef } from 'react'
import { AppCtx, api, Icon, wxRule, applyTheme } from './ui/kit.jsx'
import MemberApp from './member/MemberApp.jsx'
import StaffApp from './staff/StaffApp.jsx'
import { SignUpForm } from './member/Auth.jsx'
import { Onboarding } from './staff/Settings.jsx'

// One business's app. In the demo, a bar along the top flips between the client app and the staff app and
// picks which made-up person you are. In a real business, who you are comes from your sign-in.
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }

export default function App({ slug, onSignOut, goHome }) {
  const [boot, setBoot] = useState(null)
  const [weather, setWeather] = useState(null)
  const [mode, setModeRaw] = useState(() => read('clubwave-mode') || 'client')
  const [member, setMemberRaw] = useState(() => read(`clubwave-member:${slug}`))
  const [staffId, setStaffRaw] = useState(() => read('clubwave-staff'))
  const [toast, setToast] = useState(null)
  const timer = useRef()
  const [err, setErr] = useState(null)

  const reload = useCallback(() => api('/bootstrap').then(setBoot).catch((e) => setErr(e.message)), [])
  useEffect(() => { reload(); api('/weather').then(setWeather).catch(() => {}) }, [reload])
  // toast: notify('Saved') · notify('Problem', 'err') · notify('Moved', null, { label: 'Text parent', href: 'sms:…' })
  const notify = useCallback((msg, kind, action) => { setToast({ msg, kind, action }); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), action ? 7000 : 3200) }, [])
  const setMode = (m) => { write('clubwave-mode', m); setModeRaw(m); window.scrollTo(0, 0) }
  const setMember = (id) => { write(`clubwave-member:${slug}`, id); setMemberRaw(id) }
  const setStaff = (id) => { write('clubwave-staff', id); setStaffRaw(id) }

  if (err) return <div className="signin"><div className="box col"><h2>We couldn't load this</h2><p className="muted">{err}</p><button className="btn" onClick={() => location.reload()}>Try again</button></div></div>
  if (!boot) return <div className="signin"><div className="faint">Loading…</div></div>

  const biz = boot.business, demo = biz.demo, me = boot.me
  applyTheme(biz.brand?.color, biz.brand?.tint)
  Object.assign(wxRule, { on: !!biz.weather?.youngRule, age: biz.weather?.youngAge ?? 6, minTemp: biz.weather?.minTemp ?? 70, maxWind: biz.weather?.maxWind ?? 10 })
  const staffById = Object.fromEntries([...(boot.staffArchive || []), ...boot.staff].map((s) => [s.id, s]))
  const signOut = async () => { try { await api('/auth/logout', { body: {} }) } catch { /* already signed out */ } onSignOut?.() }
  // What we can honestly say after a change: only claim a message went out if email or text is really connected
  const sent = boot.notify.email || boot.notify.sms ? ` · confirmation sent by ${[boot.notify.email && 'email', boot.notify.sms && 'text'].filter(Boolean).join(' and ')}` : ''
  const sentLong = sent ? ` Confirmation sent by ${sent.split(' by ')[1]}.` : ''
  const base = { sentLong, boot, biz, demo, t: biz.terms, feat: (k) => !!biz.features?.[k], reload, weather, notify, signOut, staffById, sent, canNotify: !!sent, origin: location.origin, slug }
  const Toast = () => toast && <div className={`toast ${toast.kind === 'err' ? 'err' : ''}`} role="status"><Icon n={toast.kind === 'err' ? 'x' : 'check'} size={18} /><span>{toast.msg}</span>{toast.action && <a className="toast-act" href={toast.action.href} onClick={() => setToast(null)}>{toast.action.label}</a>}</div>

  // ───── a real business: you are whoever signed in ─────
  if (!demo) {
    if (!me) return null
    if (me.role === 'client') {
      const fams = boot.families
      if (!fams.length) return <div className="signin"><div className="box col"><h2>No family on this account yet</h2><p className="muted">Ask {biz.name} to send you an invite link.</p><button className="btn secondary" onClick={signOut}>Sign out</button></div></div>
      const fam = fams.find((f) => f.id === member) || fams[0]
      const user = { role: 'member', familyId: fam.id, name: me.name, memberType: fam.member_type, email: me.email }
      return <AppCtx.Provider value={{ ...base, user, families: fams, setFamily: setMember }}><div className="app-body client real"><MemberApp key={'m' + fam.id} /></div><Toast /></AppCtx.Provider>
    }
    const st = boot.staff.find((s) => s.id === me.staffId) || boot.staff[0]
    const user = { role: me.isManager ? 'manager' : 'instructor', staffId: st.id, name: me.name, owner: me.role === 'owner', email: me.email }
    return (
      <AppCtx.Provider value={{ ...base, user }}>
        <div className="app-body staff real">{me.role === 'owner' && !biz.onboarded ? <Onboarding /> : <StaffApp key={'s' + st.id} />}</div>
        <Toast />
      </AppCtx.Provider>
    )
  }

  // ───── the demo: pick who you are ─────
  const signingUp = mode === 'client' && member === 'signup'
  const famId = boot.families.some((f) => f.id === member) ? member : (boot.families.find((f) => f.parent === 'Rachel Brennan') || boot.families[0]).id
  const fam = boot.families.find((f) => f.id === famId)
  const st = boot.staff.find((s) => s.id === staffId) || boot.staff[0]
  const user = mode === 'client'
    ? { role: 'member', familyId: fam.id, name: fam.parent, memberType: fam.member_type }
    : { role: st.is_manager ? 'manager' : 'instructor', staffId: st.id, name: st.name }
  return (
    <AppCtx.Provider value={{ ...base, user, families: [fam], setFamily: () => {} }}>
      <div className="demobar" role="banner">
        <button className="demobar-home" onClick={goHome} aria-label="Back to Clubwave home"><Icon n="back" size={16} /><span className="hide-sm">Demo</span></button>
        <div className="seg" role="tablist" aria-label="Which app">
          <button role="tab" aria-selected={mode === 'client'} className={mode === 'client' ? 'on' : ''} onClick={() => setMode('client')}>Client app</button>
          <button role="tab" aria-selected={mode === 'staff'} className={mode === 'staff' ? 'on' : ''} onClick={() => setMode('staff')}>Staff app</button>
        </div>
        <label className="demobar-acct">
          <span className="hide-sm">Viewing as</span>
          {mode === 'client'
            ? <select value={signingUp ? 'signup' : fam.id} onChange={(e) => setMember(e.target.value === 'signup' ? 'signup' : Number(e.target.value))} aria-label="Client account"><option value="signup">+ New client sign-up</option>{boot.families.map((f) => <option key={f.id} value={f.id}>{f.parent}{f.member_type === 'nonmember' ? ' (non-member)' : ''}</option>)}</select>
            : <select value={st.id} onChange={(e) => setStaff(e.target.value)} aria-label="Staff account">{boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_manager ? ' (manager)' : ''}</option>)}</select>}
        </label>
      </div>
      <div className={`app-body ${mode}`}>
        {signingUp ? (
          <>
            <header className="m-top"><div className="m-top-in"><div className="brand grow">{biz.name}</div></div></header>
            <main className="m-main"><div className="m-page"><SignUpForm demo onDone={async (r) => { await reload(); setMember(r.familyId); window.scrollTo(0, 0) }} onCancel={() => setMember(fam.id)} /></div></main>
          </>
        ) : mode === 'client' ? <MemberApp key={'m' + fam.id} /> : <StaffApp key={'s' + st.id} />}
      </div>
      <Toast />
    </AppCtx.Provider>
  )
}
