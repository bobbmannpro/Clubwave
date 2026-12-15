import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Empty, fmtTime } from '../ui/kit.jsx'

const usd = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`

// Front desk: check members in (with alerts and today's bookings) and ring up café/retail sales.
export function FrontDesk() {
  const [tab, setTab] = useState('checkin')
  return (
    <>
      <div className="s-head"><h2 className="grow">Front desk</h2>
        <div className="seg"><button className={tab === 'checkin' ? 'on' : ''} onClick={() => setTab('checkin')}>Check-in</button><button className={tab === 'pos' ? 'on' : ''} onClick={() => setTab('pos')}>Register</button></div>
      </div>
      {tab === 'checkin' ? <CheckIn /> : <Register />}
    </>
  )
}

function useMemberSearch() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [n, bump] = useState(0)
  useEffect(() => { const id = setTimeout(() => { if (q.trim().length < 2) return setHits([]); api('/frontdesk/search?q=' + encodeURIComponent(q)).then(setHits).catch(() => {}) }, 150); return () => clearTimeout(id) }, [q, n])
  return { q, setQ, hits, refresh: () => bump((x) => x + 1) }
}

function CheckIn() {
  const { user, notify } = useApp()
  const s = useMemberSearch()
  const [list, reload] = useApi('/checkins')
  const checkIn = async (f, person) => {
    const r = await api('/checkin', { body: { familyId: f.id, person, by: user.name } })
    const bad = r.alerts.filter((a) => a.level === 'bad')
    notify(bad.length ? `${person} checked in · ${bad.map((a) => a.text).join(' · ')}` : `${person} checked in`, bad.length ? 'err' : undefined)
    s.setQ(''); reload()
  }
  return (
    <div className="s-page"><div className="s-page-in fd-grid">
      <div className="col gap16">
        <div className="search fd-search"><Icon n="search" size={20} /><input className="input" autoFocus placeholder="Name, phone, email, or a kid's name" value={s.q} onChange={(e) => s.setQ(e.target.value)} aria-label="Find member" /></div>
        {s.q.trim().length >= 2 && s.hits.length === 0 && <Empty>No match.</Empty>}
        {s.hits.map((f) => (
          <div key={f.id} className="card pad col gap16">
            <div className="row"><Avatar name={f.parent} /><div className="grow"><div className="b">{f.parent}</div><div className="sm muted">{f.plan || '—'} · {f.status}{f.checkedIn ? ' · already in today' : ''}</div></div>
              <button className="btn" onClick={() => checkIn(f, f.parent)}><Icon n="check" size={18} />Check in</button></div>
            {f.alerts.length > 0 && <div className="col" style={{ gap: 6 }}>{f.alerts.map((a) => <div key={a.text} className={`note ${a.level} row`} style={{ padding: '8px 12px' }}><Icon n="alert" size={16} />{a.text}</div>)}</div>}
            {f.today.length > 0 && <div className="sm"><b>Today:</b> {f.today.map((t) => `${t.time} ${t.what}`).join(' · ')}</div>}
            {f.people.length > 0 && <div className="row wrap gap4"><span className="xs muted">Also check in:</span>{f.people.filter((p) => p.name !== f.parent).map((p) => <button key={p.name} className="pill" style={{ height: 32 }} onClick={() => checkIn(f, p.name)}>{p.name.split(' ')[0]}</button>)}</div>}
          </div>
        ))}
        {!s.q && <div className="note">Search, then tap <b>Check in</b>. Frozen or cancelled memberships, missing cards and balances due show in red before you let them in.</div>}
      </div>
      <div className="card fd-side">
        <div className="item" style={{ background: 'var(--bg-2)' }}><span className="b grow">Checked in today</span><span className="badge">{list?.length || 0}</span></div>
        <div className="list fd-list">{(list || []).map((c) => (
          <div key={c.id} className="item"><span className="xs muted" style={{ width: 62 }}>{fmtTime(c.at_min)}</span><div className="grow"><div className="sm b">{c.person}</div><div className="xs muted">{c.plan}{c.status !== 'active' ? ` · ${c.status}` : ''}</div></div></div>
        ))}</div>
      </div>
    </div></div>
  )
}

function Register() {
  const { user, notify } = useApp()
  const [products] = useApi('/products')
  const [cart, setCart] = useState({})
  const [member, setMember] = useState(null)
  const [pay, setPay] = useState('card')
  const s = useMemberSearch()
  const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ ...products.find((p) => p.id === id), qty }))
  const total = items.reduce((t, i) => t + i.price * i.qty, 0)
  const add = (id, d = 1) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) + d) }))
  const sell = async () => {
    try {
      const r = await api('/pos/sale', { body: { familyId: member?.id, items: items.map((i) => ({ id: i.id, qty: i.qty })), pay, by: user.name } })
      notify(`Sold ${usd(r.total)}${member ? ` · ${member.parent}` : ''} · ${pay === 'account' ? 'charged to account' : pay}`); setCart({}); setMember(null); setPay('card')
    } catch (e) { notify(e.message, 'err') }
  }
  if (!products) return <Empty>Loading…</Empty>
  return (
    <div className="s-page"><div className="s-page-in fd-grid">
      <div className="col gap16">
        {['cafe', 'retail'].map((cat) => (
          <div key={cat} className="col" style={{ gap: 8 }}>
            <div className="section-title" style={{ margin: 0 }}>{cat === 'cafe' ? 'Café' : 'Retail'}</div>
            <div className="pos-grid">{products.filter((p) => p.category === cat).map((p) => (
              <button key={p.id} className={`pos-item ${cart[p.id] ? 'on' : ''}`} onClick={() => add(p.id)}>
                <span className="b sm">{p.name}</span><span className="sm muted">{usd(p.price)}</span>{cart[p.id] > 0 && <span className="pos-q">{cart[p.id]}</span>}
              </button>
            ))}</div>
          </div>
        ))}
      </div>
      <div className="card pad col gap16 fd-side">
        <div className="b">Sale</div>
        {items.length === 0 ? <div className="sm muted">Tap items to add them.</div> : (
          <div className="col" style={{ gap: 8 }}>{items.map((i) => (
            <div key={i.id} className="row between"><span className="sm">{i.name}</span><span className="row" style={{ gap: 6 }}><button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => add(i.id, -1)} aria-label={`One less ${i.name}`}>−</button><span className="b sm">{i.qty}</span><button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => add(i.id)} aria-label={`One more ${i.name}`}><Icon n="plus" size={14} /></button><span className="sm" style={{ width: 52, textAlign: 'right' }}>{usd(i.price * i.qty)}</span></span></div>
          ))}<div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><span className="b">Total</span><span className="b" style={{ fontSize: 20 }}>{usd(total)}</span></div></div>
        )}
        <div className="field"><label>Member <span className="muted">(optional)</span></label>
          {member ? <div className="row between card" style={{ padding: '8px 12px' }}><span className="sm b">{member.parent}</span><button className="btn ghost sm" onClick={() => { setMember(null); if (pay === 'account') setPay('card') }}>Change</button></div> : (
            <>
              <div className="search"><Icon n="search" size={18} /><input className="input" placeholder="Search member" value={s.q} onChange={(e) => s.setQ(e.target.value)} aria-label="Search member for sale" /></div>
              {s.hits.slice(0, 4).map((f) => <button key={f.id} className="item card" style={{ padding: '8px 12px' }} onClick={() => { setMember(f); s.setQ('') }}><span className="sm b grow">{f.parent}</span><span className="xs muted">{f.plan}</span></button>)}
            </>
          )}
        </div>
        <div className="field"><label>Payment</label><div className="seg">{[['card', 'Card'], ['cash', 'Cash'], ['account', 'Charge account']].map(([k, l]) => <button key={k} className={pay === k ? 'on' : ''} disabled={k === 'account' && !member} onClick={() => setPay(k)}>{l}</button>)}</div></div>
        <button className="btn block" disabled={!items.length} onClick={sell}>{items.length ? `Complete sale · ${usd(total)}` : 'Complete sale'}</button>
      </div>
    </div></div>
  )
}
