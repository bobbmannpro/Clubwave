import { useState } from 'react'
import { useApp, Icon, Drawer, ClientSearch, AppCtx, first } from '../ui/kit.jsx'
import MemberApp from '../member/MemberApp.jsx'
import { SignUpForm } from '../member/Auth.jsx'

// Staff use the client's own booking screens for a family: only open times show, so anyone at the front desk
// can book without training. It is the same app clients use, so it doubles as "see what my clients see".
export function ClientOverlay({ family, start = 'home', onClose }) {
  const ctx = useApp()
  const user = { role: 'member', familyId: family.id, name: family.parent, memberType: family.member_type }
  const value = { ...ctx, user, families: [family], setFamily: () => {}, actingStaff: ctx.user, signOut: onClose }
  return (
    <div className="client-overlay" role="dialog" aria-label={`Client app for ${family.parent}`}>
      <div className="co-bar">
        <Icon n="user" size={18} />
        <span className="grow ellip"><b>{start === 'book' ? 'Booking for' : 'Client view'}:</b> {family.parent}</span>
        <button className="btn light sm" onClick={onClose}>Done</button>
      </div>
      <AppCtx.Provider value={value}>
        <div className="app-body client"><MemberApp start={start} /></div>
      </AppCtx.Provider>
    </div>
  )
}

export function BookForClient({ mode = 'book' }) {
  const { boot, t, biz, reload } = useApp()
  const [fam, setFam] = useState(null), [adding, setAdding] = useState(false)
  const pick = (famId) => { const f = boot.families.find((x) => x.id === famId); if (f) setFam(f) }
  const book = mode === 'book'
  return (
    <>
      <div className="s-head"><h2 className="grow">{book ? 'Book for a client' : 'Client view'}</h2></div>
      <div className="s-page"><div className="s-page-in col gap16" style={{ maxWidth: 640 }}>
        <p className="muted" style={{ margin: 0 }}>{book
          ? `Find the family, then book exactly the way they would. Only open times show, so nothing can be double booked.`
          : `See ${biz.name} exactly the way a family sees it on their phone. Anything you book here is real.`}</p>
        <ClientSearch autoFocus placeholder={`Search ${t.client}, parent, email or phone`} onPick={(s) => pick(s.family_id)} />
        <button className="btn secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}><Icon n="plus" size={16} />New family</button>
        {boot.families.length > 0 && (
          <div className="col">
            <div className="section-title" style={{ margin: 0 }}>All families</div>
            <div className="card list">{boot.families.slice(0, 40).map((f) => (
              <button key={f.id} className="item" onClick={() => setFam(f)}><div className="grow b ellip">{f.parent}</div><span className="btn sm secondary">{book ? 'Book' : 'Open'}</span></button>
            ))}</div>
          </div>
        )}
      </div></div>
      {adding && <Drawer title="Add a family" onClose={() => setAdding(false)}><SignUpForm staff pub={{ terms: t, name: biz.name }} onDone={async (r) => { setAdding(false); await reload(); setFam({ id: r.familyId, parent: 'New family', member_type: 'member' }) }} /></Drawer>}
      {fam && <ClientOverlay family={boot.families.find((f) => f.id === fam.id) || fam} start={book ? 'book' : 'home'} onClose={() => setFam(null)} />}
    </>
  )
}
