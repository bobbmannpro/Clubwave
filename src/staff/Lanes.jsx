import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Drawer, DateStrip, Empty, ClientSearch, Contact, fmtDay, fmtTime, first } from '../ui/kit.jsx'

// Lap lanes for staff: the whole day for one pool, every reservation in time order.
// Tap a reservation to change its lane, time, day or pool in one save, or cancel it.
const TIMES = Array.from({ length: 68 }, (_, i) => 5 * 60 + i * 15) // 5:00 AM – 9:45 PM
const LENGTHS = [30, 45, 60, 90]

export function LanesPage() {
  const { boot } = useApp()
  const pools = boot.pools.filter((p) => p.lanes > 0)
  const [pool, setPool] = useState(pools[0]?.id)
  const [date, setDate] = useState(boot.today)
  const [data, reload] = useApi(pool ? `/lanes?pool=${pool}&date=${date}` : null, [pool, date])
  const [edit, setEdit] = useState(null) // a reservation, or { new: true }
  if (!pools.length) return <><div className="s-head"><h2 className="grow">Lanes</h2></div><div className="s-page"><div className="s-page-in"><Empty>No pools with lap lanes yet. Add the number of lanes to a pool under Settings → Pools.</Empty></div></div></>
  const P = pools.find((p) => p.id === pool)
  // Lessons and practices that hold lanes, grouped so each shows once
  const groups = new Map()
  // Lessons show one row each (with the instructor) so a shared lane is easy to spot; practices group by time
  for (const x of data?.blocked || []) { const k = x.label === 'Lesson' ? `L|${x.start_min}|${x.lane}|${x.coach}` : `${x.start_min}|${x.duration}|${x.label}`; const g = groups.get(k) || { ...x, lanes: [] }; g.lanes.push(x.lane); groups.set(k, g) }
  const rows = [...(data?.bookings || []).map((b) => ({ kind: 'r', t: b.start_min, b })), ...[...groups.values()].map((g) => ({ kind: 'x', t: g.start_min, g }))].sort((a, b) => a.t - b.t || (a.kind === 'x' ? -1 : 1))
  const used = new Set((data?.bookings || []).map((b) => b.lane)).size
  return (
    <>
      <div className="s-head"><h2 className="grow">Lanes</h2><button className="btn sm" onClick={() => setEdit({ new: true })}><Icon n="plus" size={16} />Reserve</button></div>
      <div className="s-page"><div className="s-page-in col gap16" style={{ maxWidth: 820 }}>
        {pools.length > 1 && <div className="pills">{pools.map((p) => <button key={p.id} className={`pill ${pool === p.id ? 'on' : ''}`} onClick={() => setPool(p.id)}>{p.name}</button>)}</div>}
        <DateStrip from={boot.today} days={14} value={date} onChange={setDate} />
        <div className="row between wrap"><div><span className="b">{P.name}</span><span className="muted"> · {fmtDay(date)}</span></div><span className="sm muted">{data ? `${data.bookings.length} reservation${data.bookings.length === 1 ? '' : 's'} · ${P.lanes} lanes${used ? ` · ${used} in use today` : ''}` : ''}</span></div>
        {!data ? <Empty>Loading…</Empty> : rows.length ? (
          <div className="card list">{rows.map((r) => r.kind === 'r' ? (
            <button key={'r' + r.b.id} className="item lane-row" onClick={() => setEdit(r.b)}>
              <div className="lr-time">{fmtTime(r.b.start_min)}<small>to {fmtTime(r.b.start_min + r.b.duration)}</small></div>
              <span className="lane-chip">Lane {r.b.lane}</span>
              <div className="grow" style={{ minWidth: 0 }}><div className="b ellip">{r.b.swimmer}</div><div className="xs muted ellip">{r.b.parent !== r.b.swimmer ? `${r.b.parent} · ` : ''}{r.b.duration} min</div></div>
              <Icon n="chev" size={16} />
            </button>
          ) : (
            <div key={'x' + r.t + r.g.label} className="item lane-row blocked-row">
              <div className="lr-time">{fmtTime(r.g.start_min)}<small>to {fmtTime(r.g.start_min + r.g.duration)}</small></div>
              <span className="lane-chip">{(() => { const ls = [...new Set(r.g.lanes)]; return ls.length > 1 ? `Lanes ${ls.join(', ')}` : `Lane ${ls[0]}` })()}</span>
              <div className="grow sm">{r.g.label === 'Lesson' ? <>Swim lesson{r.g.coach ? ` · ${first(r.g.coach)}` : ''}{r.g.shared && <span className="shared-tag">Shared lane</span>}</> : r.g.label}</div>
            </div>
          ))}</div>
        ) : <Empty>No lanes reserved this day.</Empty>}
      </div></div>
      {edit && <LaneDrawer res={edit.new ? null : edit} pool={pool} date={date} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload() }} />}
    </>
  )
}

function LaneDrawer({ res, pool: pool0, date: date0, onClose, onDone }) {
  const { boot, notify, user, biz } = useApp()
  const pools = boot.pools.filter((p) => p.lanes > 0)
  const [who, setWho] = useState(null) // swimmer picked for a new reservation
  const [pool, setPool] = useState(res?.pool_id || pool0)
  const [date, setDate] = useState(res?.date || date0)
  const [start, setStart] = useState(res?.start_min ?? 6 * 60)
  const [dur, setDur] = useState(res?.duration || 30)
  const [lane, setLane] = useState(res?.lane || null)
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(false)
  const [day] = useApi(`/lanes?pool=${pool}&date=${date}`, [pool, date])
  const P = boot.pools.find((p) => p.id === pool)
  useEffect(() => { if (lane && Number(lane) > (P?.lanes || 0)) setLane(null) }, [pool]) // eslint-disable-line
  const over = (x) => x.start_min < start + dur && x.start_min + x.duration > start
  const state = (l) => (day?.blocked?.find((x) => x.lane === l && over(x)) ? 'used' : day?.bookings.find((x) => x.lane === l && x.id !== res?.id && over(x)) ? 'taken' : 'open')
  const changed = res && (pool !== res.pool_id || date !== res.date || start !== res.start_min || dur !== res.duration || lane !== res.lane)
  const save = async () => {
    setBusy(true)
    try {
      if (res) { await api(`/lanes/${res.id}`, { method: 'PATCH', body: { poolId: pool, date, start, duration: dur, lane, by: user.name } }); notify(`${first(res.swimmer)} moved to ${P.name}, lane ${lane}, ${fmtDay(date)} at ${fmtTime(start)}`) }
      else { await api('/lanes', { body: { poolId: pool, date, start, duration: dur, lane, swimmerId: who.id, by: user.name } }); notify(`Lane ${lane} reserved for ${first(who.name)}`) }
      onDone()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  const cancel = async () => { try { await api(`/lanes/${res.id}`, { method: 'DELETE' }); notify('Reservation cancelled'); onDone() } catch (e) { notify(e.message, 'err') } }
  const name = res?.swimmer || who?.name
  const canSave = lane && state(lane) === 'open' && (res ? changed : !!who)
  return (
    <Drawer title={res ? res.swimmer : 'Reserve a lane'} onClose={onClose}
      footer={<button className="btn block" disabled={!canSave || busy} onClick={save}>{res ? (changed ? `Save: ${P?.name}, lane ${lane || '–'}, ${fmtTime(start)}` : 'Change something to save') : who ? (lane ? `Reserve lane ${lane} for ${first(who.name)}` : 'Pick a lane') : 'Pick who is swimming'}</button>}>
      <div className="col gap16">
        {res ? (
          <div className="card pad col">
            <div className="b">{res.swimmer}</div>
            <div className="sm muted">{res.parent !== res.swimmer ? `${res.parent} · ` : ''}{res.phone || res.email || ''}</div>
            <Contact phone={res.phone} email={res.email} subject={biz.name} body={`Hi ${first(res.parent)}, this is ${first(user.name)} from ${biz.name} about ${first(res.swimmer)}'s lane on ${fmtDay(res.date)} at ${fmtTime(res.start_min)}. `} />
          </div>
        ) : who ? (
          <div className="card pad row"><div className="grow"><div className="b">{who.name}</div><div className="sm muted">{who.parent}</div></div><button className="btn ghost sm" onClick={() => setWho(null)}>Change</button></div>
        ) : <ClientSearch autoFocus placeholder="Who is swimming? Search a member" onPick={setWho} />}

        {pools.length > 1 && <div className="field"><label>Pool</label><div className="pills">{pools.map((p) => <button key={p.id} className={`pill ${pool === p.id ? 'on' : ''}`} onClick={() => setPool(p.id)}>{p.name}</button>)}</div></div>}
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="ld">Day</label><input id="ld" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="lt">Time</label><select id="lt" className="input" value={start} onChange={(e) => setStart(Number(e.target.value))}>{TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
        </div>
        <div className="field"><label>Length</label><div className="seg">{LENGTHS.map((m) => <button key={m} className={dur === m ? 'on' : ''} onClick={() => setDur(m)}>{m} min</button>)}</div></div>
        <div className="field"><label>Lane</label>
          <div className="lane-pick">{Array.from({ length: P?.lanes || 0 }, (_, i) => String(i + 1)).map((l) => { const st = state(l); return (
            <button key={l} className={`lp ${st} ${lane === l ? 'mine' : ''}`} disabled={st !== 'open'} onClick={() => setLane(l)} aria-label={`Lane ${l}, ${st}`}>
              <b>{l}</b><small>{lane === l ? (res && l === res.lane && !changed ? 'Now' : 'Here') : st === 'open' ? 'Open' : st === 'used' ? 'In use' : 'Taken'}</small>
            </button>) })}</div>
          {lane && state(lane) !== 'open' && <span className="xs" style={{ color: 'var(--bad)' }}>Lane {lane} isn't free at {fmtTime(start)}. Pick an open lane.</span>}
        </div>
        {res && <div className="note">{name ? `${first(name)} is` : 'This is'} booked for {fmtDay(res.date)}, {fmtTime(res.start_min)}–{fmtTime(res.start_min + res.duration)}, lane {res.lane} at {boot.pools.find((p) => p.id === res.pool_id)?.name}. Change any of the above and save once.</div>}
        {res && (sure
          ? <div className="row"><span className="grow sm">Cancel this reservation?</span><button className="btn ghost sm" onClick={() => setSure(false)}>Keep it</button><button className="btn danger sm" onClick={cancel}>Yes, cancel</button></div>
          : <button className="btn danger" onClick={() => setSure(true)}>Cancel reservation</button>)}
      </div>
    </Drawer>
  )
}
