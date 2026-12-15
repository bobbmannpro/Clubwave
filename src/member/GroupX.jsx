import { useState } from 'react'
import { useApp, useApi, api, Icon, Drawer, DateStrip, Weather, Empty, addDays, fmtDayLong, fmtTime, first } from '../ui/kit.jsx'

const range = (c) => `${fmtTime(c.start_min)} – ${fmtTime(c.start_min + c.duration)}`

// Group Exercise ("Group X") for members: browse the week, book, join the waitlist, cancel.
export function GroupX({ back }) {
  const { boot, user, notify } = useApp()
  const [date, setDate] = useState(boot.today)
  const [list, reload] = useApi(`/gx?from=${date}&days=1&familyId=${user.familyId}`, [date])
  const [open, setOpen] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const book = async (c) => {
    try { const r = await api('/gx/book', { body: { classId: c.id, date: c.date, familyId: user.familyId, by: user.name } }); notify(r.mine?.status === 'waitlist' ? `You're #${r.mine.position} on the waitlist. We'll move you in if a spot opens.` : `Booked ${c.name} · ${fmtTime(c.start_min)}`); reload() } catch (e) { notify(e.message, 'err') }
  }
  const unbook = async (c) => { await api('/gx/unbook', { body: { bookingId: c.mine.id, by: user.name } }); setConfirm(null); notify(c.mine.status === 'waitlist' ? 'Removed from the waitlist' : 'Class cancelled'); reload() }
  const instr = (id) => boot.gxInstructors.find((i) => i.id === id)
  const res = (id) => boot.resources.find((r) => r.id === id)?.name
  return (
    <div className="col gap16">
      <div className="gx-hero">
        <button className="iconbtn" onClick={back} aria-label="Back"><Icon n="back" /></button>
        <div><h1 style={{ color: '#fff' }}>Group Exercise</h1><div className="sm" style={{ opacity: 0.85 }}>Classes on the outdoor turf. Book up to 7 days ahead.</div></div>
      </div>
      <DateStrip from={boot.today} days={8} value={date} onChange={setDate} showWeather />
      <div className="b">{fmtDayLong(date)}</div>
      {!list ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>No classes this day.</Empty> : (
        <div className="col gap16">
          {list.map((c) => {
            const left = c.capacity - c.booked, it = instr(c.instructor_id)
            return (
              <div key={c.id + c.date} className={`card gx-card ${c.cancelled ? 'cancelled' : ''}`}>
                <button className="gx-main" onClick={() => setOpen(c)}>
                  <div className="gx-time"><div className="b">{fmtTime(c.start_min)}</div><div className="xs muted">{c.duration} min</div></div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="b">{c.name} <span className="badge">{c.kind}</span></div>
                    <div className="sm muted">{it?.name} · {res(c.resource_id)}</div>
                    <div className="row gap4 wrap" style={{ marginTop: 6 }}>
                      {c.cancelled ? <span className="badge bad">Cancelled · {c.cancelled}</span>
                        : left > 0 ? <span className={`badge ${left <= 3 ? 'warn' : 'good'}`}>{left} of {c.capacity} spots left</span>
                          : <span className="badge bad">Full{c.waitlist ? ` · ${c.waitlist} on waitlist` : ''}</span>}
                      <Weather date={c.date} start={c.start_min} dur={c.duration} compact />
                    </div>
                  </div>
                </button>
                {!c.cancelled && !c.past && (
                  <div className="gx-act">
                    {confirm === c.id ? (
                      <div className="cancel-confirm" style={{ marginTop: 0 }}>
                        <span className="sm">{c.mine.status === 'waitlist' ? 'Leave the waitlist?' : 'Cancel your spot? It goes to the next person on the waitlist.'}</span>
                        <div className="row"><button className="btn secondary sm" onClick={() => setConfirm(null)}>Keep it</button><button className="btn danger sm" onClick={() => unbook(c)}>Yes, cancel</button></div>
                      </div>
                    ) : c.mine ? (
                      <div className="row between"><span className={`sm b ${c.mine.status === 'booked' ? 'ok-text' : ''}`}><Icon n="check" size={16} /> {c.mine.status === 'booked' ? "You're booked" : `On the waitlist · #${c.mine.position}`}</span><button className="btn ghost sm" onClick={() => setConfirm(c.id)}>{c.mine.status === 'booked' ? 'Cancel' : 'Leave'}</button></div>
                    ) : <button className={`btn block ${left > 0 ? '' : 'secondary'}`} onClick={() => book(c)}>{left > 0 ? 'Book' : 'Join waitlist'}</button>}
                  </div>
                )}
                {c.past && !c.cancelled && <div className="gx-act xs muted">{c.mine ? 'You were booked for this class' : 'Class finished'}</div>}
              </div>
            )
          })}
        </div>
      )}
      {open && (
        <Drawer title={open.name} onClose={() => setOpen(null)}>
          <div className="col gap16">
            <div className="row gap4 wrap"><span className="badge">{open.kind}</span><span className="badge">{open.duration} min</span><span className="badge">Max {open.capacity}</span></div>
            <div className="card list">
              <div className="item"><Icon n="clock" /><div className="grow"><div className="b">{fmtDayLong(open.date)}</div><div className="sm muted">{range(open)}</div></div></div>
              <div className="item"><Icon n="pin" /><div className="grow"><div className="b">{res(open.resource_id)}</div><div className="sm muted">Outdoors. If weather cancels class, you'll get a text.</div></div></div>
              <div className="item"><Icon n="user" /><div className="grow"><div className="b">{instr(open.instructor_id)?.name}</div><div className="sm muted">{instr(open.instructor_id)?.bio}</div></div></div>
            </div>
            <p style={{ margin: 0 }}>{open.description}</p>
            {open.bring && <div className="note"><b>Bring:</b> {open.bring}</div>}
            <Weather date={open.date} start={open.start_min} dur={open.duration} />
          </div>
        </Drawer>
      )}
    </div>
  )
}

// Upcoming class bookings, shown in the Bookings tab
export function MyClasses({ classes, reload }) {
  const { boot, user, notify } = useApp()
  const [confirm, setConfirm] = useState(null)
  if (!classes?.length) return null
  const unbook = async (c) => { await api('/gx/unbook', { body: { bookingId: c.id, by: user.name } }); setConfirm(null); notify('Class cancelled'); reload() }
  return (
    <>
      <div className="section-title">Group exercise</div>
      <div className="card list">{classes.map((c) => (
        <div key={c.id} className="item" style={{ flexWrap: 'wrap' }}>
          <Icon n="gx" />
          <div className="grow"><div className="b">{c.name} · {fmtTime(c.start_min)}</div><div className="sm muted">{fmtDayLong(c.date)} · {boot.gxInstructors.find((i) => i.id === c.instructor_id)?.name.split(' ')[0]}{c.status === 'waitlist' ? ' · waitlist' : ''}</div></div>
          {c.cancelled ? <span className="badge bad">Cancelled</span> : confirm === c.id ? null : <button className="btn ghost sm" onClick={() => setConfirm(c.id)}>Cancel</button>}
          {confirm === c.id && <div className="cancel-confirm"><span className="sm">Cancel your spot in {c.name}?</span><div className="row"><button className="btn secondary sm" onClick={() => setConfirm(null)}>Keep it</button><button className="btn danger sm" onClick={() => unbook(c)}>Yes, cancel</button></div></div>}
        </div>
      ))}</div>
    </>
  )
}

// Non-members: request a tour; it goes to the membership office (staff see it under Clients)
export function Tour({ back }) {
  const { user, notify } = useApp()
  const [fam] = useApi(`/families/${user.familyId}`)
  const [f, setF] = useState(null)
  const [done, setDone] = useState(false)
  const v = f || (fam ? { name: fam.parent, phone: fam.phone, email: fam.email, notes: '' } : null)
  const [pref, setPref] = useState([]), [ints, setInts] = useState([])
  const chip = (list, set, x) => <button type="button" key={x} className={`pill ${list.includes(x) ? 'on' : ''}`} onClick={() => set(list.includes(x) ? list.filter((y) => y !== x) : [...list, x])}>{x}</button>
  const submit = async (e) => {
    e.preventDefault()
    try { await api('/tours', { body: { ...v, familyId: user.familyId, preferred: pref.join(', '), interests: ints } }); setDone(true); notify('Tour request sent to the membership office') } catch (x) { notify(x.message, 'err') }
  }
  return (
    <div className="col gap16">
      <div className="row"><button className="iconbtn" onClick={back} aria-label="Back"><Icon n="back" /></button><h1>Schedule a tour</h1></div>
      {done ? (
        <div className="card pad col gap16" style={{ textAlign: 'center', alignItems: 'center' }}>
          <span className="tour-ok"><Icon n="check" size={28} stroke={3} /></span>
          <h2 style={{ margin: 0 }}>Request sent</h2>
          <p className="muted" style={{ margin: 0 }}>The membership office will reach out to set up your tour. In the meantime you can keep booking swim and tennis lessons.</p>
          <button className="btn" onClick={back}>Done</button>
        </div>
      ) : !v ? <Empty>Loading…</Empty> : (
        <form className="col gap16" onSubmit={submit}>
          <p className="muted" style={{ margin: 0 }}>See the fitness center, pools, group classes, courts and spa. The membership office will contact you to pick a time.</p>
          <div className="card pad col gap16">
            <div className="field"><label htmlFor="t-n">Name</label><input id="t-n" className="input" value={v.name} onChange={(e) => setF({ ...v, name: e.target.value })} /></div>
            <div className="row wrap gap16">
              <div className="field grow" style={{ minWidth: 160 }}><label htmlFor="t-p">Phone</label><input id="t-p" className="input" type="tel" value={v.phone} onChange={(e) => setF({ ...v, phone: e.target.value })} /></div>
              <div className="field grow" style={{ minWidth: 160 }}><label htmlFor="t-e">Email</label><input id="t-e" className="input" type="email" value={v.email} onChange={(e) => setF({ ...v, email: e.target.value })} /></div>
            </div>
          </div>
          <div className="field"><label>Best time for a tour</label><div className="pills" style={{ flexWrap: 'wrap' }}>{['Weekday mornings', 'Weekday afternoons', 'Evenings', 'Weekends'].map((x) => chip(pref, setPref, x))}</div></div>
          <div className="field"><label>Interested in</label><div className="pills" style={{ flexWrap: 'wrap' }}>{['Fitness center', 'Group exercise', 'Pools & lap swimming', 'Tennis & pickleball', 'Spa', 'Kids & family'].map((x) => chip(ints, setInts, x))}</div></div>
          <div className="field"><label htmlFor="t-x">Anything else? <span className="muted">(optional)</span></label><textarea id="t-x" className="input" rows={3} value={v.notes} onChange={(e) => setF({ ...v, notes: e.target.value })} /></div>
          <button className="btn block" type="submit">Request a tour</button>
        </form>
      )}
    </div>
  )
}
