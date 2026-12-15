import { useState } from 'react'
import { useApp, useApi, api, Icon, Drawer, Empty, ClientSearch, addDays, fmtDay, fmtTime, first } from '../ui/kit.jsx'

const H0 = 9, H1 = 19, PX = 64
const y = (m) => ((m - H0 * 60) / 60) * PX

// Staff: spa schedule by therapist for a day, tap to see details/cancel, and book for a member.
export function SpaStaff() {
  const { boot, user, notify } = useApp()
  const [date, setDate] = useState(boot.today)
  const [spa] = useApi('/spa')
  const [list, reload] = useApi(`/spa/day?date=${date}`, [date])
  const [open, setOpen] = useState(null)
  const [booking, setBooking] = useState(false)
  const cancel = async (b) => { await api(`/spa/${b.id}/cancel`, { body: { by: user.name } }); notify('Spa appointment cancelled'); setOpen(null); reload() }
  return (
    <>
      <div className="s-head">
        <button className="btn secondary sm" onClick={() => setDate(boot.today)}>Today</button>
        <div className="row gap4"><button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><Icon n="left" /></button><button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day"><Icon n="right" /></button></div>
        <h2 style={{ fontSize: 18 }} className="ellip grow">Spa · {fmtDay(date)}</h2>
        <button className="btn sm" onClick={() => setBooking(true)}><Icon n="plus" size={16} />Book</button>
      </div>
      {!spa || !list ? <Empty>Loading…</Empty> : new Date(date + 'T12:00').getDay() === 0 ? <Empty>The spa is closed on Sundays.</Empty> : (
        <div className="cal spa-cal">
          <div className="cal-cols"><div className="gut" />{spa.staff.map((t) => <div key={t.id} className="cal-col-h"><div className="row gap4"><span className="av sm" style={{ background: t.color }}>{t.name.split(' ').map((w) => w[0]).join('')}</span><span className="b sm ellip">{t.name}</span></div><span className="xs muted">{t.title}</span></div>)}</div>
          <div className="cal-body" style={{ height: (H1 - H0) * PX + 8 }}>
            <div className="cal-gut">{Array.from({ length: H1 - H0 }, (_, i) => i > 0 && <span key={i} style={{ top: i * PX }}>{fmtTime((H0 + i) * 60).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')}</span>)}</div>
            {spa.staff.map((t) => (
              <div key={t.id} className="cal-col">
                {Array.from({ length: (H1 - H0) * 2 }, (_, i) => <div key={i} className={`cal-hr ${i % 2 ? 'dot' : ''}`} style={{ top: i * PX / 2 }} />)}
                {list.filter((b) => b.therapist_id === t.id).map((b) => (
                  <button key={b.id} className="appt" style={{ top: y(b.start_min) + 1, height: Math.max(24, (b.duration / 60) * PX - 2), background: t.color + '1a', borderColor: t.color + '40', borderLeftColor: t.color }} onClick={() => setOpen(b)}>
                    <span className="n">{b.person}</span><span className="s">{fmtTime(b.start_min)} · {b.service} · {spa.rooms.find((r) => r.id === b.room_id)?.name.replace('Treatment ', '')}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      {open && (
        <Drawer title={open.person} onClose={() => setOpen(null)} footer={<button className="btn danger block" onClick={() => cancel(open)}>Cancel appointment</button>}>
          <div className="card list">
            <div className="item"><Icon n="clock" /><div className="grow"><div className="b">{fmtDay(open.date)} · {fmtTime(open.start_min)} – {fmtTime(open.start_min + open.duration)}</div><div className="sm muted">{open.service} · ${open.price}</div></div></div>
            <div className="item"><Icon n="user" /><div className="grow"><div className="b">{spa.staff.find((t) => t.id === open.therapist_id)?.name}</div><div className="sm muted">{spa.rooms.find((r) => r.id === open.room_id)?.name}</div></div></div>
            <div className="item"><Icon n="phone" /><div className="grow"><div className="b">{open.phone}</div></div><a className="btn secondary sm" href={`tel:${open.phone}`}>Call</a></div>
          </div>
        </Drawer>
      )}
      {booking && <StaffSpaBook spa={spa} date={date} onClose={() => setBooking(false)} onDone={(d) => { setBooking(false); setDate(d); reload() }} />}
    </>
  )
}

function StaffSpaBook({ spa, date: d0, onClose, onDone }) {
  const { user, notify } = useApp()
  const [who, setWho] = useState(null)
  const [svc, setSvc] = useState(spa.services[0].id)
  const [ther, setTher] = useState('')
  const [date, setDate] = useState(d0)
  const [times] = useApi(`/spa/open?serviceId=${svc}&date=${date}${ther ? `&therapistId=${ther}` : ''}`, [svc, date, ther])
  const book = async (start) => {
    try { await api('/spa/book', { body: { serviceId: svc, date, start, therapistId: ther || undefined, familyId: who.family_id, person: who.parent, by: user.name } }); notify(`Booked for ${who.parent} at ${fmtTime(start)}`); onDone(date) } catch (e) { notify(e.message, 'err') }
  }
  return (
    <Drawer title="Book a spa appointment" onClose={onClose}>
      <div className="col gap16">
        {who ? <div className="row between card" style={{ padding: '10px 14px' }}><span className="b">{who.parent}</span><button className="btn ghost sm" onClick={() => setWho(null)}>Change</button></div> : <ClientSearch onPick={setWho} placeholder="Search member" />}
        <div className="field"><label htmlFor="ss">Service</label><select id="ss" className="input" value={svc} onChange={(e) => setSvc(e.target.value)}>{spa.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration} min · ${s.price}</option>)}</select></div>
        <div className="row wrap gap16">
          <div className="field"><label htmlFor="sd">Date</label><input id="sd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field grow"><label htmlFor="st">Therapist</label><select id="st" className="input" value={ther} onChange={(e) => setTher(e.target.value)}><option value="">Any available</option>{spa.staff.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        </div>
        <div className="field"><label>Open times</label>
          {!times ? <div className="faint">Loading…</div> : times.length === 0 ? <div className="note">{new Date(date + 'T12:00').getDay() === 0 ? 'The spa is closed on Sundays.' : 'Nothing open. Try another day or therapist.'}</div> : (
            <div className="slots">{times.map((t) => <button key={t.start} className="slot" disabled={!who} onClick={() => book(t.start)}>{fmtTime(t.start)}<small>{t.therapists.length} free</small></button>)}</div>
          )}
          {!who && <span className="xs muted">Pick the member first.</span>}
        </div>
      </div>
    </Drawer>
  )
}
