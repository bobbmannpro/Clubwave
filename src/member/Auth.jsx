import { useEffect, useState } from 'react'
import { api, Icon, BizMark } from '../ui/kit.jsx'

// What a client sees before they're signed in at /b/<business>: sign in, or create their family's account.
export function AuthScreen({ pub, onAuth }) {
  const [tab, setTab] = useState('in')
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { const r = await api('/auth/login', { body: { email, password } }); onAuth(r.token) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="auth">
      <div className="auth-box">
        <div style={{ marginBottom: 14 }}><BizMark biz={pub} size={44} /></div>
        <p className="land-eyebrow" style={{ marginBottom: 6 }}>{tab === 'in' ? 'Welcome back' : 'New here'}</p>
        <h1 className="display sm">{pub.brand?.appName || pub.name}</h1>
        {pub.brand?.appName && pub.brand.appName !== pub.name && <p className="sm muted" style={{ margin: '4px 0 12px' }}>{pub.name}</p>}
        <div className="seg auth-seg" role="tablist"><button role="tab" aria-selected={tab === 'in'} className={tab === 'in' ? 'on' : ''} onClick={() => setTab('in')}>Sign in</button><button role="tab" aria-selected={tab === 'up'} className={tab === 'up' ? 'on' : ''} onClick={() => setTab('up')}>Create account</button></div>
        {tab === 'in' ? (
          <form className="col gap16" onSubmit={submit} noValidate>
            <div className="field"><label htmlFor="ae">Email</label><input id="ae" className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="field"><label htmlFor="ap">Password</label><input id="ap" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            {err && <div className="note bad" role="alert">{err}</div>}
            <button className="btn block lg" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <p className="sm muted" style={{ margin: 0 }}>Forgot your password? Ask {pub.name} to text you a new sign-in link.</p>
          </form>
        ) : <SignUpForm pub={pub} onDone={(r) => onAuth(r.token)} />}
      </div>
      <p className="xs faint auth-foot">Powered by Clubwave</p>
    </div>
  )
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

// A parent (or an adult client) sets up their family. Birthdays and a reachable parent / guardian are required.
// `demo` = inside the demo: no password, the family is simply added.
export function SignUpForm({ pub, demo, staff, onDone, onCancel }) {
  const noPw = demo || staff // inside the demo, or staff adding a family: no password, the family is simply added
  const [f, setF] = useState({ parent: '', email: '', phone: '', password: '', self: false, birthdate: '' })
  const [kids, setKids] = useState([{ name: '', birthdate: '' }])
  const [g2, setG2] = useState(null) // second parent / guardian
  const [em, setEm] = useState({ emergency_name: '', emergency_phone: '' })
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setKid = (i, k, v) => setKids(kids.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const filled = kids.filter((k) => k.name.trim())
  const terms = pub?.terms
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      const body = { ...f, ...em, swimmers: filled, guardian2: g2 }
      const r = noPw ? { familyId: (await api('/families', { body })).id } : await api('/auth/signup', { body })
      onDone(r)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <form className="col gap24" onSubmit={submit} noValidate>
      <div className="col gap16">
        <div className="form-h"><span>1</span>Parent or guardian</div>
        <div className="field"><label htmlFor="su-n">{staff ? 'Parent / guardian name' : 'Your name'}</label><input id="su-n" className="input" autoComplete="name" placeholder="First and last name" value={f.parent} onChange={set('parent')} /></div>
        <div className="field"><label htmlFor="su-p">Mobile</label><input id="su-p" className="input" type="tel" autoComplete="tel" inputMode="tel" placeholder="(555) 555-0123" value={f.phone} onChange={set('phone')} /><span className="xs muted">{staff ? 'Required, so you can always text or call them.' : `So your ${terms?.staff || 'coach'} can reach you about a booking.`}</span></div>
        <div className="field"><label htmlFor="su-e">Email{staff && <span className="faint"> (optional)</span>}</label><input id="su-e" className="input" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={f.email} onChange={set('email')} /></div>
        {!noPw && <div className="field"><label htmlFor="su-w">Create a password</label><input id="su-w" className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} /><span className="xs muted">At least 8 characters.</span></div>}
      </div>

      <div className="col gap16">
        <div className="form-h"><span>2</span>{staff ? `Their ${terms?.clients || 'kids'}` : 'Who are you booking for?'}</div>
        {kids.map((k, i) => (
          <div key={i} className="kid-row">
            <div className="field grow"><label htmlFor={`k-n${i}`}>Child's name</label><input id={`k-n${i}`} className="input" placeholder="First name" value={k.name} onChange={(e) => setKid(i, 'name', e.target.value)} /></div>
            <div className="field"><label htmlFor={`k-b${i}`}>Birthday</label><input id={`k-b${i}`} className="input" type="date" max={today()} value={k.birthdate} onChange={(e) => setKid(i, 'birthdate', e.target.value)} /></div>
            {kids.length > 1 && <button type="button" className="iconbtn" aria-label="Remove" onClick={() => setKids(kids.filter((_, j) => j !== i))}><Icon n="x" size={16} /></button>}
          </div>
        ))}
        {kids.length < 8 && <button type="button" className="btn secondary sm" style={{ alignSelf: 'flex-start' }} onClick={() => setKids([...kids, { name: '', birthdate: '' }])}><Icon n="plus" size={16} />Add another child</button>}
        <label className="check"><input type="checkbox" checked={f.self} onChange={set('self')} /><span>{staff ? 'The parent is a client too' : 'I\'m booking for myself too'}</span></label>
        {f.self && <div className="field" style={{ maxWidth: 220 }}><label htmlFor="su-b">{staff ? 'Parent\'s birthday' : 'Your birthday'}</label><input id="su-b" className="input" type="date" max={today()} value={f.birthdate} onChange={set('birthdate')} /></div>}
        <p className="xs muted" style={{ margin: 0 }}>{staff ? 'Birthdays are required so ages stay right as kids grow. Adult client with no kids? Leave the child rows empty and tick the box.' : 'Birthdays make sure everyone is offered the right options for their age. Just you? Leave the child rows empty.'}</p>
      </div>

      <div className="col gap16">
        <div className="form-h"><span>3</span>Anyone else we should know? <em>Optional</em></div>
        {g2 ? (
          <div className="card pad col">
            <div className="row between"><span className="b sm">Second parent / guardian</span><button type="button" className="btn ghost sm" onClick={() => setG2(null)}>Remove</button></div>
            <div className="row wrap"><input className="input grow" style={{ minWidth: 160 }} placeholder="Full name" aria-label="Second guardian name" value={g2.name} onChange={(e) => setG2({ ...g2, name: e.target.value })} /><input className="input" style={{ width: 130 }} placeholder="Mom, Dad…" aria-label="Relationship" value={g2.relation} onChange={(e) => setG2({ ...g2, relation: e.target.value })} /></div>
            <input className="input" type="tel" inputMode="tel" placeholder="Mobile" aria-label="Second guardian mobile" value={g2.phone} onChange={(e) => setG2({ ...g2, phone: e.target.value })} />
          </div>
        ) : <button type="button" className="btn secondary sm" style={{ alignSelf: 'flex-start' }} onClick={() => setG2({ name: '', relation: '', phone: '' })}><Icon n="plus" size={16} />Add a second parent / guardian</button>}
        <div className="row wrap"><input className="input grow" style={{ minWidth: 160 }} placeholder="Emergency contact name" aria-label="Emergency contact name" value={em.emergency_name} onChange={(e) => setEm({ ...em, emergency_name: e.target.value })} /><input className="input grow" style={{ minWidth: 140 }} type="tel" inputMode="tel" placeholder="Emergency phone" aria-label="Emergency contact phone" value={em.emergency_phone} onChange={(e) => setEm({ ...em, emergency_phone: e.target.value })} /></div>
      </div>

      {err && <div className="note bad" role="alert">{err}</div>}
      <button className="btn block lg" type="submit" disabled={busy}>{busy ? 'Saving…' : staff ? 'Add family' : 'Create account'}</button>
      {onCancel && <button type="button" className="btn ghost block" onClick={onCancel}>Cancel</button>}
    </form>
  )
}

// One-time link from the business: set a password (new client, new staff member, or a reset)
export function Claim({ pub, token, onDone, onSignIn }) {
  const [inv, setInv] = useState(null), [gone, setGone] = useState(null)
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  useEffect(() => { api(`/invite/${token}`).then((i) => { setInv(i); setEmail(i.email || '') }).catch((e) => setGone(e.message)) }, [token])
  if (gone) return <div className="auth"><div className="auth-box"><h1 className="display sm">{pub.name}</h1><p className="muted">{gone}</p><button className="btn block" onClick={onSignIn}>Go to sign in</button></div></div>
  if (!inv) return <div className="signin"><div className="faint">Loading…</div></div>
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { const r = await api('/auth/claim', { body: { token, email, password } }); onDone(r.token) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const firstName = (inv.name || '').split(' ')[0]
  return (
    <div className="auth">
      <div className="auth-box">
        <p className="land-eyebrow" style={{ marginBottom: 6 }}>{pub.name}</p>
        <h1 className="display sm">{inv.kind === 'reset' ? 'Choose a new password' : `Welcome${firstName ? `, ${firstName}` : ''}`}</h1>
        <p className="muted" style={{ margin: '6px 0 20px' }}>{inv.kind === 'reset' ? 'Then you\'re back in.' : inv.kind === 'staff' ? 'Set a password for your staff sign-in.' : inv.hasAccount ? 'You already have an account here. Enter its password to add this family to it.' : 'Set a password and you can book, move and cancel on your own.'}</p>
        <form className="col gap16" onSubmit={submit} noValidate>
          {inv.kind !== 'reset' && <div className="field"><label htmlFor="ce">Email</label><input id="ce" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>}
          <div className="field"><label htmlFor="cp">{inv.hasAccount ? 'Password' : 'Create a password'}</label><input id="cp" className="input" type="password" autoComplete={inv.hasAccount ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />{!inv.hasAccount && <span className="xs muted">At least 8 characters.</span>}</div>
          {err && <div className="note bad" role="alert">{err}</div>}
          <button className="btn block lg" disabled={busy || !password}>{busy ? 'One moment…' : inv.kind === 'reset' ? 'Save and sign in' : 'Finish setting up'}</button>
        </form>
      </div>
    </div>
  )
}
