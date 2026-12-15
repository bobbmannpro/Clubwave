import { useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Drawer, Weather, Empty, ClientSearch, addDays, fmtDay, fmtDayLong, fmtTime, first } from '../ui/kit.jsx'

const REASONS = ['Weather', 'Instructor out', 'Turf unavailable', 'Other']

// Staff: Group X schedule by day, class rosters with check-in, add/remove people, cancel a class.
export function GroupXPage() {
  const { boot } = useApp()
  const [date, setDate] = useState(boot.today)
  const [list, reload] = useApi(`/gx?from=${date}&days=1`, [date])
  const [open, setOpen] = useState(null)
  const instr = (id) => boot.gxInstructors.find((i) => i.id === id)
  const res = (id) => boot.resources.find((r) => r.id === id)?.name
  return (
    <>
      <div className="s-head">
        <button className="btn secondary sm" onClick={() => setDate(boot.today)}>Today</button>
        <div className="row gap4">
          <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><Icon n="left" /></button>
          <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day"><Icon n="right" /></button>
        </div>
        <h2 style={{ fontSize: 18 }} className="ellip grow">Group X · {fmtDay(date)}</h2>
      </div>
      <div className="s-page"><div className="s-page-in col gap16">
        {!list ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>No classes this day.</Empty> : (
          <div className="card list">
            {list.map((c) => {
              const pct = Math.min(100, (c.booked / c.capacity) * 100), it = instr(c.instructor_id)
              return (
                <button key={c.id} className={`item gx-staff ${c.cancelled ? 'cancelled' : ''}`} onClick={() => setOpen(c)}>
                  <div style={{ width: 78 }}><div className="b sm">{fmtTime(c.start_min)}</div><div className="xs muted">{c.duration} min</div></div>
                  <span className="av sm" style={{ background: it?.color }}>{it?.name.split(' ').map((w) => w[0]).join('')}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="b">{c.name}{c.cancelled && <span className="badge bad" style={{ marginLeft: 6 }}>Cancelled · {c.cancelled}</span>}</div>
                    <div className="sm muted ellip">{it?.name} · {res(c.resource_id)}</div>
                    <div className="row gap4" style={{ marginTop: 6, alignItems: 'center' }}>
                      <div className="cap-bar"><i style={{ width: pct + '%', background: c.booked >= c.capacity ? 'var(--bad)' : 'var(--accent)' }} /></div>
                      <span className="xs b">{c.booked}/{c.capacity}</span>{c.waitlist > 0 && <span className="xs muted">· {c.waitlist} waitlist</span>}
                      <span className="hide-sm"><Weather date={c.date} start={c.start_min} dur={c.duration} compact /></span>
                    </div>
                  </div>
                  <Icon n="chev" />
                </button>
              )
            })}
          </div>
        )}
        <div className="xs muted">Weekly schedule: Hit the Lawn Mon 7 &amp; 8 AM, Tue–Fri 7 AM, Sat 9 AM (45 min, max 12). Stretch Sat 8:30 AM (30 min). All on the {res('turf')}.</div>
      </div></div>
      {open && <RosterDrawer occ={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  )
}

function RosterDrawer({ occ, onClose, onChanged }) {
  const { boot, user, notify } = useApp()
  const [c, reload] = useApi(`/gx/${occ.id}/${occ.date}`, [occ.id, occ.date])
  const [adding, setAdding] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('Weather')
  if (!c) return <Drawer title={occ.name} onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const done = (msg) => { notify(msg); reload(); onChanged() }
  const booked = c.roster.filter((r) => r.status === 'booked'), wait = c.roster.filter((r) => r.status === 'waitlist')
  const mark = async (r, v) => { await api('/gx/attendance', { body: { bookingId: r.id, attended: v } }); reload() }
  const remove = async (r) => { const x = await api('/gx/unbook', { body: { bookingId: r.id, by: user.name } }); done(`${first(r.person)} removed${x.promoted ? ` · ${first(x.promoted)} moved off the waitlist` : ''}`) }
  const add = async (s) => { try { const x = await api('/gx/book', { body: { classId: c.id, date: c.date, familyId: s.family_id, person: s.parent, by: user.name, staff: true } }); setAdding(false); done(`${s.parent} ${x.mine?.status === 'waitlist' ? 'added to the waitlist' : 'booked'}`) } catch (e) { notify(e.message, 'err') } }
  const cancelClass = async () => { const x = await api('/gx/cancel-class', { body: { classId: c.id, date: c.date, reason, by: user.name } }); setCancelling(false); done(`Class cancelled · ${x.notified} people were signed up`) }
  const restore = async () => { await api('/gx/restore-class', { body: { classId: c.id, date: c.date } }); done('Class is back on') }
  const it = boot.gxInstructors.find((i) => i.id === c.instructor_id)
  if (adding) return <Drawer title="Add someone" onClose={onClose} right={<button className="btn ghost sm" onClick={() => setAdding(false)}>Back</button>}><ClientSearch autoFocus onPick={add} placeholder="Search member name, email or phone" /></Drawer>
  return (
    <Drawer title={`${c.name} · ${fmtTime(c.start_min)}`} onClose={onClose}
      footer={!c.past && (c.cancelled ? <button className="btn secondary block" onClick={restore}>Restore class</button>
        : <><button className="btn secondary grow" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add someone</button><button className="btn danger grow" onClick={() => setCancelling(true)}>Cancel class</button></>)}>
      <div className="col gap16">
        {c.cancelled && <div className="note bad">Cancelled: {c.cancelled}.</div>}
        <div className="card list">
          <div className="item"><Icon n="clock" /><div className="grow"><div className="b">{fmtDayLong(c.date)}</div><div className="sm muted">{fmtTime(c.start_min)} – {fmtTime(c.start_min + c.duration)} · max {c.capacity}</div></div><Weather date={c.date} start={c.start_min} dur={c.duration} compact /></div>
          <div className="item"><Icon n="pin" /><div className="grow"><div className="b">{boot.resources.find((r) => r.id === c.resource_id)?.name}</div><div className="sm muted">Instructor: {it?.name}</div></div></div>
        </div>
        {cancelling && (
          <div className="cancel-confirm" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <span className="sm b">Cancel this class and text/email all {booked.length + wait.length} people?</span>
            <div className="pills" style={{ flexWrap: 'wrap' }}>{REASONS.map((r) => <button key={r} className={`pill ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}</div>
            <div className="row"><button className="btn secondary sm grow" onClick={() => setCancelling(false)}>Keep class</button><button className="btn danger sm grow" onClick={cancelClass}>Cancel &amp; notify</button></div>
          </div>
        )}
        <div className="row between"><div className="section-title" style={{ margin: 0 }}>Booked · {booked.length}/{c.capacity}</div><span className="xs muted">Tap ✓ when they arrive</span></div>
        {booked.length === 0 ? <Empty>No one booked yet.</Empty> : (
          <div className="card list">{booked.map((r) => (
            <div key={r.id} className="item">
              <Avatar name={r.person} size="sm" />
              <div className="grow"><div className="b">{r.person}</div><div className="xs muted">{r.phone}{r.member_type === 'nonmember' ? ' · non-member' : ''}</div></div>
              <button className={`att-box ${r.attended === 1 ? 'here' : r.attended === 0 ? 'ns' : ''}`} style={{ width: 30, height: 30 }} aria-label={`${r.person}: ${r.attended === 1 ? 'here' : r.attended === 0 ? 'no-show' : 'not marked'}`} onClick={() => mark(r, r.attended == null ? true : r.attended === 1 ? false : null)}>{r.attended === 1 ? <Icon n="check" size={16} stroke={3} /> : r.attended === 0 ? <Icon n="x" size={14} stroke={3} /> : null}</button>
              {!c.past && <button className="btn ghost sm" onClick={() => remove(r)}>Remove</button>}
            </div>
          ))}</div>
        )}
        {wait.length > 0 && (
          <>
            <div className="section-title" style={{ margin: 0 }}>Waitlist · {wait.length}</div>
            <div className="card list">{wait.map((r, i) => (
              <div key={r.id} className="item"><span className="b" style={{ width: 22 }}>#{i + 1}</span><div className="grow"><div className="b">{r.person}</div><div className="xs muted">{r.phone}</div></div>{!c.past && <button className="btn ghost sm" onClick={() => remove(r)}>Remove</button>}</div>
            ))}</div>
            <div className="xs muted">When someone cancels, #1 on the waitlist moves in automatically.</div>
          </>
        )}
      </div>
    </Drawer>
  )
}
