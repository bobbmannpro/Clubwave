import { useState } from 'react'
import { useApp, Icon, Avatar, useApi, api, fmtDay, fmtDayLong, fmtTime, money, Weather, Empty, first, toDate, dayShort, useNavStack, cap, fmtBirthday, addDays, BizMark } from '../ui/kit.jsx'
import { GroupX, MyClasses, Tour } from './GroupX.jsx'
import { Spa, Billing } from './Spa.jsx'
import Book from './Book.jsx'
import swimPhoto from '../assets/swim-banner.svg'
import { Programs, Lanes, Team, Coaches } from './Explore.jsx'

const DEPTS = ['Fitness Training', 'Mind/Body & Pilates', 'Tennis', 'Pickleball', 'Nutrition', 'Camp', 'Martial Arts', 'Events']
// What a non-member can see but not use (they come for swim and tennis lessons only)
const MEMBERS_ONLY = ['Group Exercise', 'Spa', 'Fitness Center', 'Lap lanes', 'Swim programs & team', 'Pickleball', 'Mind/Body & Pilates', 'Camp']

export default function MemberApp({ start = 'home' }) {
  const { user, biz, demo, feat, families, setFamily } = useApp()
  const classic = demo && biz.kind === 'club' // the demo club keeps its department-style home screen
  const nav = useNavStack({ tab: start, view: null }) // remembers screens so Back (and the phone's back gesture) works
  const { tab, view } = nav.cur // view = sub-screen inside Home: 'swim','gx','tour','programs','lanes','team','coaches'
  const [bookKey, setBookKey] = useState(0)
  const [bookPreset, setBookPreset] = useState(null)
  const go = (t, v = null) => nav.go({ tab: t, view: v })
  const up = (fallback) => () => (nav.depth ? nav.back() : go('home', fallback))
  const member = user.memberType !== 'nonmember'
  const startBooking = (preset) => { setBookPreset(preset || null); setBookKey((k) => k + 1); go('book') }

  let body
  if (tab === 'book') body = <Book key={bookKey} preset={bookPreset} onDone={() => go('bookings')} />
  else if (tab === 'bookings') body = <Bookings onBook={() => startBooking()} />
  else if (tab === 'account') body = <Account />
  else if (view === 'swim') body = <SwimHub go={go} book={startBooking} back={up(null)} />
  else if (view === 'gx' && member && feat('classes')) body = <GroupX back={up(null)} />
  else if (view === 'tour') body = <Tour back={up(null)} />
  else if (view === 'spa' && member && feat('spa')) body = <Spa back={up(null)} />
  else if (view === 'programs' && member && feat('programs')) body = <Programs back={up(classic ? 'swim' : null)} />
  else if (view === 'lanes' && member && feat('lanes')) body = <Lanes back={up(classic ? 'swim' : null)} />
  else if (view === 'team' && member) body = <Team back={up('swim')} />
  else if (view === 'coaches') body = <Coaches back={up(classic ? 'swim' : null)} book={startBooking} />
  else body = !classic ? <SimpleHome go={go} book={startBooking} /> : member ? <ClubHome go={go} /> : <GuestHome go={go} />

  return (
    <>
      <header className="m-top"><div className="m-top-in">
        <BizMark biz={biz} size={30} />
        <div className="brand grow ellip">{biz.brand?.logo && !biz.brand?.appName ? null : (biz.brand?.appName || biz.name)}{!classic ? null : view === 'gx' ? <span> · Group Exercise</span> : view === 'spa' ? <span> · Spa</span> : view && view !== 'tour' ? <span> · Swim</span> : null}</div>
        {!member && <span className="badge" style={{ background: 'rgba(255,255,255,.15)', color: '#fff' }}>Lessons only</span>}
        {families?.length > 1 && <select className="fam-switch" value={user.familyId} onChange={(e) => setFamily(Number(e.target.value))} aria-label="Which family">{families.map((f) => <option key={f.id} value={f.id}>{f.parent}</option>)}</select>}
        <button onClick={() => go('account')} aria-label="Account"><Avatar name={user.name} size="sm" /></button>
      </div></header>
      <main className="m-main">{body}</main>
      <nav className="m-tabs" aria-label="Main">
        {[['home', 'Home', 'home'], ['book', 'Book', 'cal'], ['bookings', 'Bookings', 'ticket'], ['account', 'Account', 'user']].map(([id, label, ic]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => (id === 'book' ? startBooking() : go(id, id === 'home' ? null : view))}><Icon n={ic} size={22} stroke={1.8} />{label}</button>
        ))}
      </nav>
    </>
  )
}

// A calendar file for one booking, so a parent can drop it on their own calendar
const icsHref = (l, title, where) => {
  const z = (n) => String(n).padStart(2, '0'), dt = (m) => `${l.date.replace(/-/g, '')}T${z(Math.floor(m / 60))}${z(m % 60)}00`
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Clubwave//EN', 'BEGIN:VEVENT', `UID:lesson-${l.id}@clubwave`, `DTSTART:${dt(l.start_min)}`, `DTEND:${dt(l.start_min + l.duration)}`, `SUMMARY:${title}`, where ? `LOCATION:${where}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n'))
}
const dayWord = (date, today) => (date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : fmtDayLong(date))

// Home for any business: what's next, one big button to book, and only the extras that are switched on
function SimpleHome({ go, book }) {
  const { user, boot, biz, t, feat, staffById } = useApp()
  const member = user.memberType !== 'nonmember'
  const [fam] = useApi(`/families/${user.familyId}`)
  const up = fam?.lessons.filter((l) => l.status !== 'cancelled' && (l.date > boot.today || (l.date === boot.today && l.start_min + l.duration > boot.now))) || []
  const next = up[0]
  const where = next && boot.pools.find((p) => p.id === next.pool_id)?.name
  const tiles = [
    feat('classes') && member && ['gx', 'gx', 'Classes', 'Sign up for a group class'],
    feat('programs') && member && boot.programs.length > 0 && ['programs', 'trophy', 'Programs & events', 'Camps, clinics and more'],
    feat('lanes') && member && boot.pools.some((p) => p.lanes > 0) && ['lanes', 'lane', `Reserve a ${t.spot}`, 'Pick your own time'],
    feat('spa') && member && ['spa', 'sun', 'Spa', 'Book a treatment'],
    boot.staff.filter((s) => s.bookable !== 0).length > 1 && ['coaches', 'users', `Meet the ${t.staffs}`, `${boot.staff.filter((s) => s.bookable !== 0).length} on the team`],
  ].filter(Boolean)
  return (
    <div className="col gap24 home">
      <div><p className="land-eyebrow">{dayWord(boot.today, boot.today)}, {fmtDay(boot.today).split(', ')[1]}</p><h1 className="display">Hi, {first(user.name)}.</h1></div>
      {!fam ? <div className="next-card ghost" /> : next ? (
        <div className="next-card">
          <div className="row between"><span className="next-label">Next up</span><Weather date={next.date} start={next.start_min} dur={next.duration} compact /></div>
          <div className="next-when">{dayWord(next.date, boot.today)}<span> at {fmtTime(next.start_min)}</span></div>
          <div className="next-who">{next.swimmers.map((s) => first(s.name)).join(' & ')} with {staffById[next.staff_id]?.name}{where ? ` · ${where}` : ''}</div>
          <div className="row wrap" style={{ marginTop: 14 }}>
            <a className="btn light sm" href={icsHref(next, `${next.swimmers.map((s) => first(s.name)).join(' & ')}: ${biz.name}`, where)} download="booking.ics"><Icon n="cal" size={16} />Add to my calendar</a>
            <button className="btn clear sm" onClick={() => go('bookings')}>{up.length > 1 ? `See all ${up.length}` : 'Manage'}</button>
          </div>
        </div>
      ) : (
        <div className="next-card empty"><span className="next-label">Nothing booked yet</span><div className="next-when">Pick a time that works.<span> It takes about a minute.</span></div></div>
      )}
      <button className="btn lg block" onClick={() => book()}><Icon n="plus" size={20} />Book a {t.lesson}</button>
      {up.length > 1 && (
        <div className="col">
          <div className="section-title" style={{ margin: 0 }}>Coming up</div>
          <div className="card list">{up.slice(1, 4).map((l) => (
            <button key={l.id} className="item" onClick={() => go('bookings')}>
              <div className="cal-chip"><span>{dayShort(l.date)}</span><b>{toDate(l.date).getDate()}</b></div>
              <div className="grow"><div className="b">{fmtTime(l.start_min)}</div><div className="sm muted ellip">{l.swimmers.map((s) => first(s.name)).join(' & ')} with {first(staffById[l.staff_id]?.name || '')}</div></div><Icon n="chev" size={16} />
            </button>
          ))}</div>
        </div>
      )}
      {tiles.length > 0 && <div className="tiles">{tiles.map(([v, ic, title, sub]) => <button key={v} className="tile" onClick={() => go('home', v)}><Icon n={ic} size={24} stroke={1.6} /><span className="b">{title}</span><span className="sm muted">{sub}</span></button>)}</div>}
      {fam && (
        <div className="col">
          <div className="row between"><div className="section-title" style={{ margin: 0 }}>Your family</div><button className="btn ghost sm" onClick={() => go('account')}>Edit</button></div>
          <div className="fam-chips">{fam.swimmers.map((s) => <span key={s.id} className="fam-chip"><Avatar name={s.name} size="sm" /><span><b>{first(s.name)}</b>{s.age != null && <span className="muted"> · {s.age}</span>}</span></span>)}</div>
        </div>
      )}
    </div>
  )
}

function ClubHome({ go }) {
  const { user } = useApp()
  return (
    <div className="col gap24">
      <div><h1>Hi, {first(user.name)}</h1><p className="muted">What would you like to do today?</p></div>
      <div className="sq-grid">
        <button className="sq sq-photo" onClick={() => go('home', 'swim')} aria-label="Open Swim">
          <img src={swimPhoto} alt="" />
          <span className="sq-in"><Icon n="swim" size={26} stroke={1.7} /><span><span className="sq-t">Swim</span><span className="sq-s">Lessons, programs, lanes</span></span></span>
        </button>
        <button className="sq sq-gx" onClick={() => go('home', 'gx')} aria-label="Open Group Exercise">
          <span className="sq-in"><Icon n="gx" size={26} stroke={1.7} /><span><span className="sq-t">Group Exercise</span><span className="sq-s">Classes on the turf</span></span></span>
        </button>
        <button className="sq sq-spa" onClick={() => go('home', 'spa')} aria-label="Open Spa">
          <span className="sq-in"><Icon n="sun" size={26} stroke={1.7} /><span><span className="sq-t">Spa</span><span className="sq-s">Massage, facials, stretch</span></span></span>
        </button>
        <button className="sq sq-plain" onClick={() => go('bookings')} aria-label="My bookings">
          <span className="sq-in"><Icon n="ticket" size={26} stroke={1.7} /><span><span className="sq-t">My bookings</span><span className="sq-s">See and change</span></span></span>
        </button>
      </div>
      <div className="section-title" style={{ margin: 0 }}>Coming soon</div>
      <div className="sq-grid small">
        {DEPTS.map((d) => <button key={d} className="sq sq-soon" disabled aria-disabled="true"><span className="sq-in"><span className="xs">Coming soon</span><span className="sq-t">{d}</span></span></button>)}
      </div>
    </div>
  )
}

// Non-members: swim and tennis lessons only. Everything else is visible but locked, with a tour button.
function GuestHome({ go }) {
  const { user } = useApp()
  return (
    <div className="col gap24">
      <div><h1>Hi, {first(user.name)}</h1><p className="muted" style={{ margin: '4px 0 0' }}>Your account is set up for <b>swim lessons</b> and <b>tennis lessons</b>.</p></div>
      <div className="sq-grid">
        <button className="sq sq-photo" onClick={() => go('home', 'swim')} aria-label="Swim lessons">
          <img src={swimPhoto} alt="" />
          <span className="sq-in"><Icon n="swim" size={26} stroke={1.7} /><span><span className="sq-t">Swim lessons</span><span className="sq-s">Book a lesson</span></span></span>
        </button>
        <button className="sq sq-soon" disabled aria-disabled="true"><span className="sq-in"><span className="xs">Coming soon</span><span className="sq-t">Tennis lessons</span></span></button>
      </div>
      <div className="card pad col gap16 tour-card">
        <div><div className="b" style={{ fontSize: 18 }}>Want the whole club?</div><div className="sm muted">Members get the fitness center, group classes, lap lanes, swim programs, courts and more.</div></div>
        <button className="btn" onClick={() => go('home', 'tour')}>Schedule a tour</button>
      </div>
      <div className="section-title" style={{ margin: 0 }}>Members only</div>
      <div className="sq-grid small">
        {MEMBERS_ONLY.map((d) => <button key={d} className="sq sq-soon sq-locked" onClick={() => go('home', 'tour')} aria-label={`${d}, members only. Schedule a tour`}><span className="sq-in"><span className="xs"><Icon n="lock" size={12} /> Members only</span><span className="sq-t">{d}</span></span></button>)}
      </div>
    </div>
  )
}

function SwimHub({ go, book, back }) {
  const { user, boot } = useApp()
  const member = user.memberType !== 'nonmember'
  const [fam] = useApi(`/families/${user.familyId}`)
  const next = fam?.lessons.filter((l) => l.status !== 'cancelled' && l.date >= boot.today)[0]
  const rows = [
    ['cal', 'Book a lesson', 'Private and semi-private lessons', () => book()],
    ['user', 'Our coaches', `${boot.staff.length} swim professionals`, () => go('home', 'coaches')],
    ...(member ? [
      ['trophy', 'Programs & events', 'Triathlons, clinics and more', () => go('home', 'programs')],
      ['lane', 'Reserve a lane', 'Your own lane in either pool', () => go('home', 'lanes')],
      ['users', 'Swim team & Masters', 'Youth team and adult Masters', () => go('home', 'team')],
    ] : [
      ['lock', 'Programs, lanes & swim team', 'Members only · schedule a tour', () => go('home', 'tour')],
    ]),
  ]
  return (
    <div className="col gap24">
      <div className="photo-hero">
        <img src={swimPhoto} alt="Swimmer in a lane at the pool" />
        <button className="iconbtn photo-back" onClick={back} aria-label="Back"><Icon n="back" /></button>
      </div>
      {fam?.isNew && fam.swimmers.some((s) => s.newMemberOk) && (
        <button className="card pad row" style={{ textAlign: 'left', borderColor: 'var(--accent)', background: 'color-mix(in srgb, var(--accent) 7%, #fff)' }} onClick={() => book({ svcId: 'new' })}>
          <Icon n="swim" />
          <div className="grow"><div className="b">Your first lesson is free</div><div className="sm muted">New Member Swim Lesson · 30 min · one per swimmer</div></div>
          <Icon n="chev" />
        </button>
      )}
      {next && (
        <div className="card pad col">
          <div className="xs muted b">YOUR NEXT LESSON</div>
          <div className="row between wrap">
            <div><div className="b">{fmtDayLong(next.date)} · {fmtTime(next.start_min)}</div>
              <div className="sm muted">{next.swimmers.map((s) => first(s.name)).join(' & ')} with {boot.staff.find((s) => s.id === next.staff_id)?.name}</div></div>
            <Weather date={next.date} start={next.start_min} compact />
          </div>
        </div>
      )}
      <div className="card list">
        {rows.map(([ic, t, s, fn]) => (
          <button key={t} className="item" onClick={fn}>
            <span className="iconbtn" style={{ background: 'var(--bg-3)' }}><Icon n={ic} /></span>
            <div className="grow"><div className="b">{t}</div><div className="sm muted">{s}</div></div><Icon n="chev" />
          </button>
        ))}
      </div>
    </div>
  )
}

function Bookings({ onBook }) {
  const { user, boot, staffById, notify, biz, t, feat } = useApp()
  const cancelH = biz.policy?.cancelHours ?? 24
  const [fam, reload] = useApi(`/families/${user.familyId}`)
  const [confirm, setConfirm] = useState(null) // lesson id waiting for "Yes, cancel"
  if (!fam) return <Empty>Loading…</Empty>
  const hoursUntil = (l) => (toDate(l.date).getTime() + l.start_min * 60000 - Date.now()) / 36e5
  const cancelLane = async (b) => { await api(`/lanes/${b.id}`, { method: 'DELETE' }); notify('Lane reservation cancelled'); reload() }
  const up = fam.lessons.filter((l) => l.date >= boot.today && l.status !== 'cancelled')
  const cancel = async (l) => {
    try { await api(`/lessons/${l.id}/cancel`, { body: { by: user.name } }); notify('Cancelled') } catch (e) { notify(e.message, 'err') }
    setConfirm(null); reload()
  }
  return (
    <div className="col gap16">
      <div className="row between"><h1>Bookings</h1><button className="btn sm" onClick={onBook}><Icon n="plus" size={16} />Book</button></div>
      <div className="section-title">{cap(t.lessons)}</div>
      {up.length ? (
        <div className="card list">
          {up.map((l) => (
            <div key={l.id} className="item" style={{ flexWrap: 'wrap' }}>
              <div style={{ width: 48, textAlign: 'center' }}><div className="xs muted">{dayShort(l.date)}</div><div className="b" style={{ fontSize: 20 }}>{toDate(l.date).getDate()}</div></div>
              <div className="grow">
                <div className="b">{fmtTime(l.start_min)}</div>
                <div className="sm ellip">{boot.services.find((s) => s.id === l.service_id)?.name}</div>
                <div className="sm muted ellip">{l.swimmers.map((s) => first(s.name)).join(' & ')} with {first(staffById[l.staff_id]?.name || '')}{l.series_id ? ' · weekly' : ''}</div>
              </div>
              <span className="hide-sm"><Weather date={l.date} start={l.start_min} dur={l.duration} compact /></span>
              {confirm === l.id ? null : !biz.demo && hoursUntil(l) < cancelH ? <span className="xs muted" style={{ maxWidth: 120, textAlign: 'right' }}>Within {cancelH} hrs: call or text us to change</span> : <button className="btn ghost sm" onClick={() => setConfirm(l.id)}>Cancel</button>}
              {confirm === l.id && (
                <div className="cancel-confirm">
                  <span className="sm"><b>Cancel {l.swimmers.map((s) => first(s.name)).join(' & ')} on {fmtDay(l.date)}?</b>{l.series_id ? ' Only this week is cancelled.' : ''}</span>
                  <div className="row"><button className="btn secondary sm" onClick={() => setConfirm(null)}>Keep it</button><button className="btn danger sm" onClick={() => cancel(l)}>Yes, cancel</button></div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : <Empty>Nothing booked yet.</Empty>}
      {fam.lanes.length > 0 && (
        <>
          <div className="section-title">Lane reservations</div>
          <div className="card list">{fam.lanes.map((b) => (
            <div key={b.id} className="item">
              <Icon n="lane" />
              <div className="grow"><div className="b">Lane {b.lane}{b.half} · {boot.pools.find((p) => p.id === b.pool_id)?.name}</div><div className="sm muted">{fmtDay(b.date)} · {fmtTime(b.start_min)} · {b.duration} min · {first(b.swimmer)}</div></div>
              <button className="btn ghost sm" onClick={() => cancelLane(b)}>Cancel</button>
            </div>
          ))}</div>
        </>
      )}
      <MyClasses classes={fam.classes} reload={reload} />
      {feat('programs') && fam.member_type !== 'nonmember' && (fam.sessions.length > 0 || biz.demo) && <div className="section-title">Programs & events</div>}
      {!feat('programs') || fam.member_type === 'nonmember' || (!fam.sessions.length && !biz.demo) ? null : fam.sessions.length ? (
        <div className="card list">{fam.sessions.slice(0, 10).map((s) => (
          <div key={s.id} className="item"><Icon n="trophy" /><div className="grow"><div className="b">{s.program.name}</div><div className="sm muted">{s.label} · {fmtDay(s.date)} {fmtTime(s.start_min)}</div></div></div>
        ))}</div>
      ) : <Empty>Not registered for any programs.</Empty>}
    </div>
  )
}

function Account() {
  const { user, signOut, notify, demo, feat, t, biz } = useApp()
  const [fam, reload] = useApi(`/families/${user.familyId}`)
  const [add, setAdd] = useState(null)   // new family member { name, birthdate }
  const [g, setG] = useState(null)       // new guardian
  const [info, setInfo] = useState(null) // editing contact info
  const [pw, setPw] = useState(null)
  if (!fam) return <Empty>Loading…</Empty>
  const today = new Date().toISOString().slice(0, 10)
  const run = async (fn, msg, after) => { try { await fn(); notify(msg); after?.(); reload() } catch (e) { notify(e.message, 'err') } }
  return (
    <div className="col gap16">
      <h1>Account</h1>
      <div className="card pad col">
        <div className="row"><Avatar name={fam.parent} size="lg" /><div className="grow"><div className="b">{fam.parent}</div><div className="sm muted">{fam.email}</div><div className="sm muted">{fam.phone}</div></div>{!info && <button className="btn ghost sm" onClick={() => setInfo({ phone: fam.phone || '', email: fam.email || '', emergency_name: fam.emergency_name || '', emergency_phone: fam.emergency_phone || '' })}>Edit</button>}</div>
        {info && <>
          <div className="row wrap"><div className="field grow"><label>Mobile</label><input className="input" type="tel" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} /></div><div className="field grow"><label>Contact email</label><input className="input" type="email" value={info.email} onChange={(e) => setInfo({ ...info, email: e.target.value })} /></div></div>
          <div className="row wrap"><div className="field grow"><label>Emergency contact</label><input className="input" value={info.emergency_name} onChange={(e) => setInfo({ ...info, emergency_name: e.target.value })} /></div><div className="field grow"><label>Emergency phone</label><input className="input" type="tel" value={info.emergency_phone} onChange={(e) => setInfo({ ...info, emergency_phone: e.target.value })} /></div></div>
          <div className="row"><button className="btn sm" onClick={() => run(() => api(`/families/${fam.id}`, { method: 'PATCH', body: info }), 'Saved', () => setInfo(null))}>Save</button><button className="btn ghost sm" onClick={() => setInfo(null)}>Cancel</button></div>
        </>}
        {!info && (fam.emergency_name || fam.emergency_phone) && <div className="sm muted">Emergency contact: {fam.emergency_name} {fam.emergency_phone}</div>}
      </div>

      <div className="section-title">Family</div>
      <div className="card list">
        {fam.swimmers.map((s) => <div key={s.id} className="item"><Avatar name={s.name} size="sm" /><div className="grow"><div className="b">{s.name}</div><div className="sm muted">{s.age != null ? `Age ${s.age}` : ''}{s.birthdate ? ` · ${fmtBirthday(s.birthdate)}` : ''}{s.level ? ` · ${s.level}` : ''}</div></div></div>)}
        {add ? (
          <div className="item wrap" style={{ alignItems: 'flex-end' }}>
            <div className="field grow" style={{ minWidth: 160 }}><label>Full name</label><input className="input" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} autoFocus /></div>
            <div className="field"><label>Birthday</label><input className="input" type="date" max={today} value={add.birthdate} onChange={(e) => setAdd({ ...add, birthdate: e.target.value })} /></div>
            <button className="btn" disabled={!add.name.trim() || !add.birthdate} onClick={() => run(() => api(`/families/${fam.id}/swimmers`, { body: add }), `${first(add.name)} added`, () => setAdd(null))}>Add</button>
          </div>
        ) : <button className="item" onClick={() => setAdd({ name: '', birthdate: '' })}><Icon n="plus" /><span className="b">Add a family member</span></button>}
      </div>

      <div className="section-title">Parents & guardians</div>
      <div className="card list">
        <div className="item"><Avatar name={fam.parent} size="sm" /><div className="grow"><div className="b">{fam.parent}</div><div className="sm muted">Primary · {fam.phone}</div></div></div>
        {fam.guardians.map((x) => <div key={x.id} className="item"><Avatar name={x.name} size="sm" /><div className="grow"><div className="b">{x.name}</div><div className="sm muted">{[x.relation, x.phone, x.email].filter(Boolean).join(' · ')}</div></div><button className="btn ghost sm" onClick={() => run(() => api(`/guardians/${x.id}`, { method: 'DELETE' }), 'Removed')}>Remove</button></div>)}
        {g ? (
          <div className="item wrap">
            <input className="input grow" style={{ minWidth: 150 }} placeholder="Full name" aria-label="Name" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} autoFocus />
            <input className="input" style={{ width: 120 }} placeholder="Mom, Dad…" aria-label="Relationship" value={g.relation} onChange={(e) => setG({ ...g, relation: e.target.value })} />
            <input className="input grow" style={{ minWidth: 140 }} type="tel" placeholder="Mobile" aria-label="Mobile" value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} />
            <button className="btn" onClick={() => run(() => api(`/families/${fam.id}/guardians`, { body: g }), `${first(g.name || 'Guardian')} added`, () => setG(null))}>Add</button>
          </div>
        ) : <button className="item" onClick={() => setG({ name: '', relation: '', phone: '' })}><Icon n="plus" /><span className="b">Add a parent or guardian</span></button>}
      </div>
      <p className="xs muted" style={{ margin: 0 }}>Your {t.staff} can text or call anyone listed here about a booking.</p>

      {feat('memberships') && <Billing />}

      {!demo && <>
        <div className="section-title">Sign-in</div>
        <div className="card pad col">
          <div className="sm muted">Signed in as <b>{user.email}</b> at {biz.name}</div>
          {pw ? <>
            <input className="input" type="password" placeholder="Current password" aria-label="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input" type="password" placeholder="New password (8+ characters)" aria-label="New password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <div className="row"><button className="btn sm" onClick={() => run(() => api('/auth/password', { body: pw }), 'Password changed', () => setPw(null))}>Save</button><button className="btn ghost sm" onClick={() => setPw(null)}>Cancel</button></div>
          </> : <div className="row wrap"><button className="btn secondary sm" onClick={() => setPw({ current: '', next: '' })}>Change password</button><button className="btn secondary sm" onClick={signOut}><Icon n="logout" size={16} />Sign out</button></div>}
        </div>
      </>}
    </div>
  )
}
