import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Drawer, Empty, Contact, fmtDay, fmtTime, first, cap, fmtBirthday } from '../ui/kit.jsx'
import { LessonDrawer, CreateLesson } from './Drawers.jsx'
import { MembershipPanel } from './Pages.jsx'
import { SignUpForm } from '../member/Auth.jsx'
import { InviteLink } from './Settings.jsx'

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const isNewFam = (f) => f.member_since && (Date.now() - new Date(f.member_since + 'T12:00').getTime()) / 864e5 <= 30

// ════════════ Clients: every family, searchable, one tap to text / call / email ════════════
export function Clients() {
  const { t, feat, biz } = useApp()
  const [list, reloadList] = useApi('/members')
  const [tours, reloadTours] = useApi(feat('nonmembers') ? '/tours' : null)
  const [kind, setKind] = useState('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(null), [adding, setAdding] = useState(false)
  const [hits, setHits] = useState(null)
  useEffect(() => { const id = setTimeout(() => { if (q.trim().length < 2) return setHits(null); api('/search?q=' + encodeURIComponent(q)).then(setHits) }, 150); return () => clearTimeout(id) }, [q])
  const famIds = hits ? new Set(hits.map((h) => h.family_id)) : null
  const ql = q.trim().toLowerCase()
  const rows = (list || []).filter((f) => (!ql || ql.length < 2 || famIds?.has(f.id) || f.parent.toLowerCase().includes(ql)) && (kind === 'all' || (kind === 'non' ? f.member_type === 'nonmember' : f.member_type !== 'nonmember')))
  const newTours = (tours || []).filter((x) => x.status === 'new')
  const contacted = async (x) => { await api(`/tours/${x.id}`, { method: 'PATCH', body: { status: 'contacted' } }); reloadTours() }
  const plans = feat('memberships')
  return (
    <>
      <div className="s-head"><h2 className="grow">Clients</h2><span className="muted sm hide-sm">{list?.length || 0} {list?.length === 1 ? 'family' : 'families'}</span><button className="btn sm" onClick={() => setAdding(true)}><Icon n="plus" size={16} />Add family</button></div>
      <div className="s-page"><div className="s-page-in col gap16">
        {newTours.length > 0 && (
          <div className="card">
            <div className="item" style={{ background: 'var(--bg-2)' }}><Icon n="user" /><div className="grow b">Tour requests · {newTours.length}</div></div>
            <div className="list">{newTours.map((x) => (
              <div key={x.id} className="item" style={{ flexWrap: 'wrap' }}>
                <div className="grow" style={{ minWidth: 200 }}><div className="b">{x.name}</div><div className="sm muted">{[x.phone, x.email].filter(Boolean).join(' · ')}</div><div className="xs muted">{[x.preferred && `Best: ${x.preferred}`, x.interests && `Interested in: ${x.interests}`].filter(Boolean).join(' · ')}</div>{x.notes && <div className="xs">{x.notes}</div>}</div>
                <a className="btn secondary sm" href={`tel:${x.phone}`}><Icon n="phone" size={16} />Call</a>
                <button className="btn sm" onClick={() => contacted(x)}>Mark contacted</button>
              </div>
            ))}</div>
          </div>
        )}
        <div className="search"><Icon n="search" size={18} /><input className="input" placeholder={`Search ${t.client}, parent, email or phone`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" /></div>
        {feat('nonmembers') && <div className="pills">{[['all', 'Everyone'], ['mem', 'Members'], ['non', 'Non-members']].map(([k, v]) => <button key={k} className={`pill ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{v}</button>)}</div>}
        {list && !list.length ? (
          <div className="empty-big"><Icon n="users" size={30} stroke={1.5} /><h3>No families yet</h3><p className="muted">Add one yourself, or share your booking link (Settings → Business) and let parents sign up.</p><button className="btn" onClick={() => setAdding(true)}><Icon n="plus" size={16} />Add your first family</button></div>
        ) : (
          <div className="card list">
            {rows.map((f) => (
              <div key={f.id} className="item fam-row">
                <button className="row grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setOpen(f.id)}>
                  <Avatar name={f.parent} size="sm" />
                  <div className="grow"><div className="b ellip">{f.parent}{isNewFam(f) && <span className="badge good" style={{ marginLeft: 6 }}>New</span>}{f.member_type === 'nonmember' && <span className="badge" style={{ marginLeft: 6 }}>Non-member</span>}{f.balance > 0 && <span className="badge bad" style={{ marginLeft: 6 }}>${f.balance} due</span>}</div>
                    <div className="sm muted ellip">{f.swimmers || `No ${t.clients} yet`}{plans && f.plan ? ` · ${f.plan}` : ''}</div></div>
                </button>
                {f.phone && <a className="iconbtn line" href={`sms:${f.phone.replace(/[^\d+]/g, '')}`} aria-label={`Text ${f.parent}`} title={`Text ${f.parent}`}><Icon n="msg" size={18} /></a>}
                {f.phone && <a className="iconbtn line hide-sm" href={`tel:${f.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${f.parent}`} title={`Call ${f.parent}`}><Icon n="phone" size={18} /></a>}
              </div>
            ))}
            {list && !rows.length && <Empty>No match.</Empty>}
          </div>
        )}
      </div></div>
      {open && <ClientDrawer id={open} onClose={() => { setOpen(null); reloadList() }} />}
      {adding && <Drawer title="Add a family" onClose={() => setAdding(false)}><SignUpForm staff pub={{ terms: t, name: biz.name }} onDone={async (r) => { setAdding(false); await reloadList(); setOpen(r.familyId) }} /></Drawer>}
    </>
  )
}

// Edit one person in a family (name, birthday, level, notes)
function PersonEditor({ person, familyId, onDone, onCancel }) {
  const { notify, t } = useApp()
  const [f, setF] = useState({ name: person?.name || '', birthdate: person?.birthdate || '', level: person?.level || '', medical: person?.medical || '', notes: person?.notes || '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    try {
      if (person) await api(`/swimmers/${person.id}`, { method: 'PATCH', body: f }); else await api(`/families/${familyId}/swimmers`, { body: f })
      notify(person ? 'Saved' : `${first(f.name)} added`); onDone()
    } catch (e) { notify(e.message, 'err') }
  }
  const remove = async () => { try { await api(`/swimmers/${person.id}`, { method: 'DELETE' }); notify('Removed'); onDone() } catch (e) { notify(e.message, 'err') } }
  return (
    <div className="card pad col" style={{ background: 'var(--bg-2)' }}>
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <div className="field grow" style={{ minWidth: 160 }}><label>Full name</label><input className="input" value={f.name} onChange={set('name')} autoFocus /></div>
        <div className="field"><label>Birthday</label><input className="input" type="date" max={today()} value={f.birthdate} onChange={set('birthdate')} /></div>
      </div>
      <div className="field"><label>Level <span className="faint">(optional)</span></label><input className="input" value={f.level} onChange={set('level')} placeholder="Beginner, Level 2…" /></div>
      <div className="field"><label>Medical or safety notes <span className="faint">(optional)</span></label><input className="input" value={f.medical} onChange={set('medical')} placeholder="Allergies, ear tubes, asthma…" /></div>
      <div className="field"><label>{cap(t.staff)} notes <span className="faint">(only staff see this)</span></label><textarea className="input" rows={2} style={{ minHeight: 60 }} value={f.notes} onChange={set('notes')} /></div>
      <div className="row"><button className="btn sm" disabled={!f.name.trim() || !f.birthdate} onClick={save}>Save</button><button className="btn ghost sm" onClick={onCancel}>Cancel</button><div className="grow" />{person && <button className="btn danger sm" onClick={remove}>Remove</button>}</div>
    </div>
  )
}

export function ClientDrawer({ id, onClose }) {
  const { boot, staffById, notify, t, feat, biz, user, origin } = useApp()
  const [f, reload] = useApi(`/families/${id}`, [id])
  const [lesson, setLesson] = useState(null)
  const [book, setBook] = useState(null)
  const [person, setPerson] = useState(null) // person being edited, or 'new'
  const [info, setInfo] = useState(null)     // family info being edited
  const [g, setG] = useState(null)           // guardian being added
  if (lesson) return <LessonDrawer id={lesson} onClose={() => setLesson(null)} onChanged={reload} onOpenLesson={setLesson} />
  if (book) return <CreateLesson preset={{ swimmers: [book] }} onClose={() => setBook(null)} onDone={() => { setBook(null); reload() }} />
  if (!f) return <Drawer title="Client" onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const up = f.lessons.filter((l) => l.date >= boot.today && l.status !== 'cancelled')
  const past = f.lessons.filter((l) => l.date < boot.today).slice(-6).reverse()
  const hello = `Hi ${first(f.parent)}, this is ${first(user.name)} from ${biz.name}. `
  const schedule = up.length ? `Hi ${first(f.parent)}, here's what's coming up at ${biz.name}:\n${up.slice(0, 8).map((l) => `• ${fmtDay(l.date)} ${fmtTime(l.start_min)}: ${l.swimmers.map((s) => first(s.name)).join(' & ')} with ${first(staffById[l.staff_id]?.name || '')}`).join('\n')}` : hello
  const saveInfo = async () => { try { await api(`/families/${f.id}`, { method: 'PATCH', body: info }); notify('Saved'); setInfo(null); reload() } catch (e) { notify(e.message, 'err') } }
  const addGuardian = async () => { try { await api(`/families/${f.id}/guardians`, { body: g }); notify(`${first(g.name)} added`); setG(null); reload() } catch (e) { notify(e.message, 'err') } }
  const delGuardian = async (x) => { await api(`/guardians/${x.id}`, { method: 'DELETE' }); reload() }
  return (
    <Drawer title={f.parent} onClose={onClose}>
      <div className="col gap16">
        {/* primary parent / guardian */}
        <div className="card pad col">
          <div className="row"><Avatar name={f.parent} size="lg" /><div className="grow"><div className="b">{f.parent}</div><div className="sm muted">Parent / guardian · primary</div><div className="sm muted">{[f.phone, f.email].filter(Boolean).join(' · ')}</div></div><button className="btn ghost sm" onClick={() => setInfo({ parent: f.parent, phone: f.phone || '', email: f.email || '', emergency_name: f.emergency_name || '', emergency_phone: f.emergency_phone || '', notes: f.notes || '' })}><Icon n="edit" size={16} />Edit</button></div>
          <Contact phone={f.phone} email={f.email} body={hello} subject={biz.name} />
        </div>
        {info && (
          <div className="card pad col" style={{ background: 'var(--bg-2)' }}>
            <div className="field"><label>Parent / guardian name</label><input className="input" value={info.parent} onChange={(e) => setInfo({ ...info, parent: e.target.value })} /></div>
            <div className="row wrap"><div className="field grow"><label>Mobile</label><input className="input" type="tel" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} /></div><div className="field grow"><label>Email</label><input className="input" type="email" value={info.email} onChange={(e) => setInfo({ ...info, email: e.target.value })} /></div></div>
            <div className="row wrap"><div className="field grow"><label>Emergency contact</label><input className="input" value={info.emergency_name} onChange={(e) => setInfo({ ...info, emergency_name: e.target.value })} /></div><div className="field grow"><label>Emergency phone</label><input className="input" type="tel" value={info.emergency_phone} onChange={(e) => setInfo({ ...info, emergency_phone: e.target.value })} /></div></div>
            <div className="field"><label>Family notes <span className="faint">(only staff see this)</span></label><textarea className="input" rows={2} style={{ minHeight: 60 }} value={info.notes} onChange={(e) => setInfo({ ...info, notes: e.target.value })} /></div>
            <div className="row"><button className="btn sm" onClick={saveInfo}>Save</button><button className="btn ghost sm" onClick={() => setInfo(null)}>Cancel</button></div>
          </div>
        )}
        {f.notes && !info && <div className="note">{f.notes}</div>}

        {/* other guardians */}
        {f.guardians.map((x) => (
          <div key={x.id} className="card pad col">
            <div className="row"><Avatar name={x.name} /><div className="grow"><div className="b">{x.name}</div><div className="sm muted">{x.relation || 'Parent / guardian'}{x.phone ? ` · ${x.phone}` : ''}</div></div><button className="iconbtn" aria-label={`Remove ${x.name}`} onClick={() => delGuardian(x)}><Icon n="x" size={16} /></button></div>
            <Contact phone={x.phone} email={x.email} body={`Hi ${first(x.name)}, this is ${first(user.name)} from ${biz.name}. `} subject={biz.name} />
          </div>
        ))}
        {g ? (
          <div className="card pad col" style={{ background: 'var(--bg-2)' }}>
            <div className="row wrap"><input className="input grow" style={{ minWidth: 160 }} placeholder="Full name" aria-label="Guardian name" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} autoFocus /><input className="input" style={{ width: 130 }} placeholder="Mom, Dad, Nanny…" aria-label="Relationship" value={g.relation} onChange={(e) => setG({ ...g, relation: e.target.value })} /></div>
            <div className="row wrap"><input className="input grow" type="tel" placeholder="Mobile" aria-label="Guardian mobile" value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} /><input className="input grow" type="email" placeholder="Email (optional)" aria-label="Guardian email" value={g.email} onChange={(e) => setG({ ...g, email: e.target.value })} /></div>
            <div className="row"><button className="btn sm" onClick={addGuardian}>Add</button><button className="btn ghost sm" onClick={() => setG(null)}>Cancel</button></div>
          </div>
        ) : <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setG({ name: '', relation: '', phone: '', email: '' })}><Icon n="plus" size={16} />Add another parent / guardian</button>}
        {(f.emergency_name || f.emergency_phone) && <div className="row sm"><Icon n="alert" size={18} /><span className="grow">Emergency: <b>{f.emergency_name}</b> {f.emergency_phone}</span>{f.emergency_phone && <a className="btn secondary sm" href={`tel:${f.emergency_phone.replace(/[^\d+]/g, '')}`}>Call</a>}</div>}

        {/* sign-in */}
        {!biz.demo && (f.login
          ? <div className="col" style={{ gap: 6 }}><div className="sm muted"><Icon n="check" size={14} /> Books online as <b>{f.login}</b></div><InviteLink key={'r' + f.id} label="Get a password reset link" onGet={() => api(`/families/${f.id}/invite`, { body: { origin } })} /></div>
          : <InviteLink key={'i' + f.id} label="Invite to book online" hint={`${first(f.parent)} hasn't set up online booking yet. Send a link and they just pick a password.`} onGet={() => api(`/families/${f.id}/invite`, { body: { origin } })} />)}

        {feat('memberships') && <MembershipPanel familyId={f.id} />}

        <div className="section-title" style={{ margin: 0 }}>{cap(t.clients)}</div>
        <div className="card list">
          {f.swimmers.map((s) => (
            <div key={s.id} className="item">
              <Avatar name={s.name} size="sm" />
              <button className="grow" style={{ textAlign: 'left' }} onClick={() => setPerson(s)}>
                <div className="b">{s.name}</div>
                <div className="sm muted">{s.age != null ? `Age ${s.age}` : 'No birthday on file'}{s.birthdate ? ` · born ${fmtBirthday(s.birthdate)}` : ''}{s.level ? ` · ${s.level}` : ''}</div>
                {s.medical && <div className="xs" style={{ color: 'var(--warn)' }}>{s.medical}</div>}
                {s.notes && <div className="xs muted">{s.notes}</div>}
              </button>
              <button className="btn secondary sm" onClick={() => setBook({ ...s, parent: f.parent, phone: f.phone })}>Book</button>
            </div>
          ))}
          {person !== 'new' && <button className="item" onClick={() => setPerson('new')}><Icon n="plus" /><span className="b">Add a {t.client}</span></button>}
        </div>
        {person && <PersonEditor key={person === 'new' ? 'new' : person.id} person={person === 'new' ? null : person} familyId={f.id} onCancel={() => setPerson(null)} onDone={() => { setPerson(null); reload() }} />}

        <div className="row between"><div className="section-title" style={{ margin: 0 }}>Upcoming ({up.length})</div>{up.length > 0 && f.phone && <a className="btn ghost sm" href={`sms:${f.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(schedule)}`}><Icon n="send" size={16} />Text schedule</a>}</div>
        {up.length ? <div className="card list">{up.map((l) => (
          <button key={l.id} className="item" onClick={() => setLesson(l.id)}><div className="grow"><div className="b sm">{fmtDay(l.date)} · {fmtTime(l.start_min)}</div><div className="xs muted">{l.swimmers.map((s) => first(s.name)).join(' & ')} · {boot.services.find((s) => s.id === l.service_id)?.name} · {staffById[l.staff_id]?.name}{l.series_id ? ' · weekly' : ''}</div></div>{!l.paid && l.price_each > 0 && <span className="badge warn">Unpaid</span>}<Icon n="chev" size={16} /></button>
        ))}</div> : <Empty>Nothing scheduled.</Empty>}
        {f.sessions.length > 0 && <><div className="section-title" style={{ margin: 0 }}>Programs</div><div className="card list">{f.sessions.slice(0, 8).map((s) => <div key={s.id} className="item"><Icon n="trophy" /><div className="grow"><div className="b sm">{s.program.name}</div><div className="xs muted">{s.label} · {fmtDay(s.date)}</div></div></div>)}</div></>}
        {past.length > 0 && <><div className="section-title" style={{ margin: 0 }}>Recent attendance</div><div className="card list">{past.map((l) => (
          <div key={l.id} className="item"><div className="grow"><div className="sm b">{fmtDay(l.date)} · {fmtTime(l.start_min)}</div><div className="xs muted">{l.swimmers.map((s) => first(s.name)).join(' & ')}</div></div>
            {l.swimmers.map((s) => <span key={s.id} className={`badge ${s.attendance === 'here' ? 'good' : s.attendance === 'noshow' ? 'bad' : ''}`}>{s.attendance === 'here' ? 'Here' : s.attendance === 'noshow' ? 'No-show' : '—'}</span>)}</div>
        ))}</div></>}
      </div>
    </Drawer>
  )
}
