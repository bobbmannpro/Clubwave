import { useState } from 'react'
import { useApp, useApi, api, Icon, DateStrip, Empty, addDays, fmtDayLong, fmtTime, first } from '../ui/kit.jsx'

// Member spa booking: service → therapist (or anyone) → day/time → confirm. Plus upcoming spa visits with cancel.
export function Spa({ back }) {
  const { boot, user, notify } = useApp()
  const [spa] = useApi('/spa')
  const [mine, reloadMine] = useApi(`/families/${user.familyId}/spa`)
  const [svc, setSvc] = useState(null)
  const [ther, setTher] = useState('')
  const [date, setDate] = useState(addDays(boot.today, 1))
  const [start, setStart] = useState(null)
  const [times] = useApi(svc ? `/spa/open?serviceId=${svc.id}&date=${date}${ther ? `&therapistId=${ther}` : ''}` : null, [svc?.id, date, ther])
  const [confirm, setConfirm] = useState(null)
  const book = async () => {
    try { await api('/spa/book', { body: { serviceId: svc.id, date, start, therapistId: ther || undefined, familyId: user.familyId, by: user.name } }); notify(`Booked ${svc.name} · ${fmtTime(start)}. See you then!`); setSvc(null); setStart(null); reloadMine() } catch (e) { notify(e.message, 'err') }
  }
  const cancel = async (b) => { await api(`/spa/${b.id}/cancel`, { body: { by: user.name } }); setConfirm(null); notify('Spa appointment cancelled'); reloadMine() }
  if (!spa) return <Empty>Loading…</Empty>
  return (
    <div className="col gap16">
      <div className="spa-hero">
        <button className="iconbtn" onClick={svc ? () => { setSvc(null); setStart(null) } : back} aria-label="Back"><Icon n="back" /></button>
        <div><h1 style={{ color: '#fff' }}>Spa</h1><div className="sm" style={{ opacity: 0.9 }}>{svc ? `${svc.name} · ${svc.duration} min · $${svc.price}` : 'Massage, skin care and recovery. Open Mon–Sat, 9 AM – 7 PM.'}</div></div>
      </div>
      {!svc ? (
        <>
          {mine?.length > 0 && (
            <div className="card list">{mine.map((b) => (
              <div key={b.id} className="item" style={{ flexWrap: 'wrap' }}>
                <Icon n="sun" /><div className="grow"><div className="b">{b.service}</div><div className="sm muted">{fmtDayLong(b.date)} · {fmtTime(b.start_min)} with {first(spa.staff.find((t) => t.id === b.therapist_id)?.name || '')}</div></div>
                {confirm === b.id ? null : <button className="btn ghost sm" onClick={() => setConfirm(b.id)}>Cancel</button>}
                {confirm === b.id && <div className="cancel-confirm"><span className="sm">Cancel this appointment? Less than 24 hours' notice is charged.</span><div className="row"><button className="btn secondary sm" onClick={() => setConfirm(null)}>Keep it</button><button className="btn danger sm" onClick={() => cancel(b)}>Yes, cancel</button></div></div>}
              </div>
            ))}</div>
          )}
          {[...new Set(spa.services.map((s) => s.category))].map((cat) => (
            <div key={cat} className="col" style={{ gap: 8 }}>
              <div className="section-title" style={{ margin: 0 }}>{cat}</div>
              <div className="card list">{spa.services.filter((s) => s.category === cat).map((s) => (
                <button key={s.id} className="svc" onClick={() => { setSvc(s); setStart(null) }}>
                  <div className="grow"><div className="b">{s.name}</div><div className="sm muted">{s.duration} min · {s.description}</div></div>
                  <div className="b">${s.price}</div><Icon n="chev" />
                </button>
              ))}</div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="field"><label>Therapist</label>
            <div className="pills">{[['', 'Anyone available'], ...spa.staff.filter((t) => t.skills.split(',').includes(svc.category)).map((t) => [t.id, first(t.name)])].map(([id, l]) => <button key={id || 'any'} className={`pill ${ther === id ? 'on' : ''}`} onClick={() => { setTher(id); setStart(null) }}>{l}</button>)}</div></div>
          <DateStrip from={addDays(boot.today, 0)} days={14} value={date} onChange={(d) => { setDate(d); setStart(null) }} />
          <div className="b">{fmtDayLong(date)}</div>
          {!times ? <div className="faint">Loading…</div> : times.length === 0 ? <div className="note">{new Date(date + 'T12:00').getDay() === 0 ? 'The spa is closed on Sundays.' : 'Nothing open this day. Try another day or therapist.'}</div> : (
            <div className="slots">{times.map((t) => <button key={t.start} className={`slot ${start === t.start ? 'on' : ''}`} onClick={() => setStart(t.start)}>{fmtTime(t.start)}</button>)}</div>
          )}
          <div className="m-cta"><div>
            <div className="grow sm">{start != null ? <><span className="b">${svc.price}</span> <span className="muted">· {fmtTime(start)} · pay at your visit</span></> : <span className="muted">Pick a time</span>}</div>
            <button className="btn" disabled={start == null} onClick={book}>Book</button>
          </div></div>
        </>
      )}
    </div>
  )
}

// Account: membership + billing statement
export function Billing() {
  const { user, notify } = useApp()
  const [b] = useApi(`/families/${user.familyId}/billing`)
  if (!b) return null
  const up = b.rows.filter((r) => r.status === 'scheduled').reverse(), past = b.rows.filter((r) => r.status !== 'scheduled')
  const D = { dues: 'Membership', swim: 'Swim', spa: 'Spa', cafe: 'Café', retail: 'Retail', programs: 'Programs' }
  return (
    <>
      <div className="section-title">Membership</div>
      <div className="card pad col" style={{ gap: 6 }}>
        <div className="row between"><span className="b" style={{ fontSize: 18 }}>{b.plan?.name || '—'}</span><span className={`badge ${b.status === 'active' ? 'good' : 'warn'}`}>{b.status === 'frozen' ? `Frozen${b.freeze_until ? ` until ${b.freeze_until}` : ''}` : b.status}</span></div>
        <div className="sm muted">{b.plan?.includes}</div>
        {b.plan?.monthly > 0 && <div className="sm">${b.plan.monthly}/month · renews {b.renews_on}{b.status === 'frozen' ? ' · $15/month hold fee while frozen' : ''}</div>}
        {b.balance > 0 && <div className="note bad row between" style={{ marginTop: 6 }}><span><b>Balance due: ${b.balance}</b></span><button className="btn sm" onClick={() => notify('The front desk can take payment, or it charges your card tonight.')}>Pay</button></div>}
      </div>
      {up.length > 0 && <><div className="section-title">Upcoming charges</div><Statement rows={up.slice(0, 6)} D={D} /></>}
      <div className="section-title">Recent charges</div>
      {past.length ? <Statement rows={past.slice(0, 15)} D={D} /> : <Empty>No charges yet.</Empty>}
    </>
  )
}
const Statement = ({ rows, D }) => (
  <div className="card list">{rows.map((r) => (
    <div key={r.kind + r.id} className="item"><div className="grow" style={{ minWidth: 0 }}><div className="sm b ellip">{r.description}</div><div className="xs muted">{r.date} · {D[r.dept] || r.dept}{r.status === 'due' ? ' · due' : r.status === 'scheduled' ? ' · charged the day of' : ''}</div></div><span className={`b ${r.status === 'due' ? 'bad-text' : ''}`}>${Number(r.amount).toFixed(2).replace(/\.00$/, '')}</span></div>
  ))}</div>
)
