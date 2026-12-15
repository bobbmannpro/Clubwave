import { useEffect, useState } from 'react'
import { cap, Contact, smsHref, TimeInput, useApp, useApi, api, Icon, Avatar, Drawer, Switch, DateStrip, Weather, Empty, ClientSearch, addDays, fmtDay, fmtDayLong, fmtTime, fmtRange, money, dayLong, first, lessonKind, UntilPicker, weeksUntil } from '../ui/kit.jsx'
import { SeriesList, perSwimmer } from '../member/Book.jsx'

const ALL_TIMES = Array.from({ length: 68 }, (_, i) => 5 * 60 + i * 15)

// ════════════ Lesson details (reschedule, change pool, edit after paid, remove any swimmer) ════════════
export function LessonDrawer({ id, onClose, onChanged, onOpenLesson }) {
  const { boot, user, staffById, notify, t, biz, sent, canNotify } = useApp()
  const [l, reload] = useApi(`/lessons/${id}`, [id])
  const [mode, setMode] = useState(null) // 'reschedule' | 'edit' | 'add'
  const [sure, setSure] = useState(false)
  if (!l) return <Drawer title={cap(t.lesson)} onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const svc = boot.services.find((s) => s.id === l.service_id)
  const fam = l.swimmers[0]
  const done = (msg) => { notify(msg); reload(); onChanged() }
  const patch = async (body, msg) => { try { await api(`/lessons/${l.id}`, { method: 'PATCH', body: { ...body, by: user.name } }); setMode(null); done(msg) } catch (e) { notify(e.message, 'err') } }
  const removeSwimmer = async (s) => { try { await api(`/lessons/${l.id}/swimmers/${s.id}`, { method: 'DELETE' }); done(`${s.name} removed from this lesson`) } catch (e) { notify(e.message, 'err') } }
  // After a change, offer a one-tap text to the parent (unless the app already sent one)
  const textParent = (msg) => (!canNotify && fam.phone ? { label: `Text ${first(fam.parent)}`, href: smsHref(fam.phone, msg) } : undefined)
  const who = l.swimmers.map((s) => first(s.name)).join(' & ')
  const cancel = async (scope) => { try { await api(`/lessons/${l.id}/cancel`, { body: { by: user.name, scope } }); notify(`Cancelled${sent}`, null, textParent(`Hi ${first(fam.parent)}, ${who}'s ${t.lesson} on ${fmtDay(l.date)} at ${fmtTime(l.start_min)} is cancelled. ${first(user.name)}, ${biz.name}`)); onChanged(); onClose() } catch (e) { notify(e.message, 'err') } }
  const pay = async (paid, method) => { try { await api(`/lessons/${l.id}/pay`, { body: { paid, method, by: user.name } }); done(paid ? `Marked paid (${method})` : 'Marked unpaid') } catch (e) { notify(e.message, 'err') } }
  const cancelled = l.status === 'cancelled'

  if (mode === 'reschedule') return <Reschedule l={l} onBack={() => setMode(null)} onSave={async (b) => { try { await api(`/lessons/${l.id}`, { method: 'PATCH', body: { ...b, by: user.name } }); setMode(null); notify(`Moved to ${fmtDay(b.date)} at ${fmtTime(b.start)}${sent}`, null, textParent(`Hi ${first(fam.parent)}, ${who}'s ${t.lesson} is moved to ${fmtDay(b.date)} at ${fmtTime(b.start)}. ${first(user.name)}, ${biz.name}`)); reload(); onChanged() } catch (e) { notify(e.message, 'err') } }} onClose={onClose} />
  if (mode === 'edit') return <EditLesson l={l} onBack={() => setMode(null)} onSave={(b) => patch(b, 'Updated')} onClose={onClose} />
  if (mode === 'add') return (
    <Drawer title={`Add a ${t.client}`} onClose={onClose} right={<button className="btn ghost sm" onClick={() => setMode(null)}>Back</button>}>
      <ClientSearch autoFocus onPick={async (s) => { await api(`/lessons/${l.id}/swimmers`, { body: { swimmerId: s.id } }); setMode(null); done(`${s.name} added`) }} />
    </Drawer>
  )

  return (
    <Drawer title={l.swimmers.map((s) => first(s.name)).join(' & ')} onClose={onClose}
      footer={!cancelled && <><button className="btn secondary grow" onClick={() => setMode('reschedule')}><Icon n="cal" size={18} />Reschedule</button><button className="btn secondary grow" onClick={() => setMode('edit')}><Icon n="edit" size={18} />Edit</button></>}>
      <div className="col gap16">
        {cancelled && <div className="note bad">This was cancelled.</div>}
        <div className="card list">
          <div className="item"><Icon n="clock" /><div className="grow"><div className="b">{fmtDayLong(l.date)}</div><div className="sm muted">{fmtRange(l.start_min, l.duration)}{l.series_id ? ' · repeats weekly' : ''}</div></div><Weather date={l.date} start={l.start_min} dur={l.duration} compact /></div>
          <div className="item"><Icon n="swim" /><div className="grow"><div className="b">{svc?.name}</div><div className="sm muted">with {staffById[l.staff_id]?.name}</div></div><KindTag l={l} /></div>
          {l.pool_id && <div className="item"><Icon n="pin" /><div className="grow"><div className="b">{boot.pools.find((p) => p.id === l.pool_id)?.name}</div>{l.lane && <div className="sm muted">{boot.pools.find((p) => p.id === l.pool_id)?.spot_label || 'Lane'} {l.lane}</div>}</div></div>}
          <div className="item" style={{ flexWrap: 'wrap' }}><Icon n="card" /><div className="grow"><div className="b">{money(l.price_each * l.swimmers.length)}{l.swimmers.length > 1 ? <span className="muted" style={{ fontWeight: 400 }}> · {money(l.price_each)} each</span> : null}</div><div className="sm muted">{l.paid ? `Paid${l.pay_method ? ` · ${l.pay_method}` : ''}` : l.price_each > 0 ? 'Not paid yet' : 'No charge'}</div></div>
            {l.paid ? <button className="btn ghost sm" onClick={() => pay(false)}>Undo</button> : l.price_each > 0 && !cancelled ? <div className="row gap4">{['cash', 'card', 'other'].map((m) => <button key={m} className="btn secondary sm" onClick={() => pay(true, m)}>{cap(m)}</button>)}</div> : null}
          </div>
        </div>
        {l.notes && <div className="note">{l.notes}</div>}

        {l.pair_id && <PairNote l={l} onOpenLesson={onOpenLesson} />}
        <div className="section-title" style={{ margin: 0 }}>{cap(t.clients)}</div>
        <div className="card list">
          {l.swimmers.map((s) => (
            <div key={s.id} className="item">
              <Avatar name={s.name} size="sm" />
              <div className="grow"><div className="b">{s.name}</div><div className="sm muted">{s.age != null ? `Age ${s.age} · ` : ''}{s.attendance === 'here' ? 'Attended' : s.attendance === 'noshow' ? 'No-show' : 'Not marked'}</div>{s.medical && <div className="xs" style={{ color: 'var(--warn)' }}>{s.medical}</div>}</div>
              {!cancelled && l.swimmers.length > 1 && <button className="btn danger sm" onClick={() => removeSwimmer(s)}>Remove</button>}
            </div>
          ))}
          {!cancelled && <button className="item" onClick={() => setMode('add')}><Icon n="plus" /><span className="b">Add a {t.client}</span></button>}
        </div>

        <div className="section-title" style={{ margin: 0 }}>Parent / guardian</div>
        {[...new Map(l.swimmers.map((x) => [x.family_id, x])).values()].map((p) => (
          <div key={p.family_id} className="card pad col">
            <div className="row"><Avatar name={p.parent} /><div className="grow"><div className="b">{p.parent}</div><div className="sm muted">{[p.phone, p.email].filter(Boolean).join(' · ')}</div></div></div>
            <Contact phone={p.phone} email={p.email} subject={biz.name} body={`Hi ${first(p.parent)}, this is ${first(user.name)} from ${biz.name} about ${l.swimmers.filter((x) => x.family_id === p.family_id).map((x) => first(x.name)).join(' & ')}'s ${t.lesson} ${fmtDay(l.date)} at ${fmtTime(l.start_min)}. `} />
          </div>
        ))}

        <Upcoming familyId={fam.family_id} current={l.id} onOpenLesson={onOpenLesson} />
        {!cancelled && !sure && <button className="btn danger" onClick={() => setSure(true)}>Cancel this {t.lesson}</button>}
        {!cancelled && sure && (
          <div className="cancel-confirm">
            <span className="sm"><b>Cancel {who}'s {t.lesson}?</b>{canNotify ? ` ${fam.parent} gets a message.` : ' You can text the parent right after.'}</span>
            <div className="row wrap"><button className="btn secondary sm" onClick={() => setSure(false)}>Keep it</button><button className="btn danger sm" onClick={() => cancel()}>Yes, cancel{l.series_id ? ' this one' : ''}</button>{l.series_id && <button className="btn danger sm" onClick={() => cancel('following')}>This and all following</button>}</div>
          </div>
        )}
      </div>
    </Drawer>
  )
}

export function KindTag({ l }) {
  const k = lessonKind(l)
  return k === 'private' ? <span className="badge">Private</span> : <span className={k === 'together' ? 'tag-tog' : 'tag-b2b'}>{k === 'together' ? `Together · ${l.swimmers.length}` : k === 'same time' ? 'Same time' : 'Back to back'}</span>
}

// Back-to-back bookings are separate private lessons that share a pair_id. Show the instructor the full block.
function PairNote({ l, onOpenLesson }) {
  const { staffById } = useApp()
  const [f] = useApi(`/families/${l.swimmers[0].family_id}`, [l.id])
  const pair = f?.lessons.filter((x) => x.pair_id === l.pair_id && x.status !== 'cancelled') || []
  if (pair.length < 2) return null
  return (
    <div className="note warn col" style={{ alignItems: 'stretch' }}>
      {l.pair_id.startsWith('X')
        ? <div><b>Same time.</b> Booked together at {fmtTime(l.start_min)}, each with their own person:</div>
        : <div><b>Back to back.</b> The family booked {pair.length} in a row with {first(staffById[l.staff_id]?.name || '')}:</div>}
      {pair.map((x) => (
        <button key={x.id} className="row between" style={{ textAlign: 'left', fontWeight: x.id === l.id ? 700 : 400 }} onClick={() => x.id !== l.id && onOpenLesson?.(x.id)}>
          <span>{fmtTime(x.start_min)} · {x.swimmers.map((s) => first(s.name)).join(' & ')}{l.pair_id.startsWith('X') ? ` with ${first(staffById[x.staff_id]?.name || '')}` : ''}</span><span>{x.id === l.id ? 'This one' : 'Open'}</span>
        </button>
      ))}
    </div>
  )
}

function Upcoming({ familyId, current, onOpenLesson }) {
  const { boot, staffById } = useApp()
  const [f] = useApi(`/families/${familyId}`, [familyId])
  if (!f) return null
  const up = f.lessons.filter((x) => x.date >= boot.today && x.status !== 'cancelled').slice(0, 8)
  return (
    <div className="col">
      <div className="section-title" style={{ margin: 0 }}>Upcoming for this family</div>
      <div className="card list">
        {up.map((x) => (
          <button key={x.id} className="item" onClick={() => x.id !== current && onOpenLesson?.(x.id)} style={{ background: x.id === current ? 'var(--bg-2)' : undefined }}>
            <div className="grow"><div className="b sm">{fmtDay(x.date)} · {fmtTime(x.start_min)}</div><div className="xs muted">{x.swimmers.map((s) => first(s.name)).join(' & ')} · {staffById[x.staff_id]?.name}</div></div>
            {x.id === current ? <span className="badge">This one</span> : <Icon n="chev" size={16} />}
          </button>
        ))}
      </div>
    </div>
  )
}

function Reschedule({ l, onBack, onSave, onClose }) {
  const { boot, staffById } = useApp()
  const [date, setDate] = useState(l.date)
  const [times, setTimes] = useState(null)
  const [start, setStart] = useState(null)
  const [scope, setScope] = useState('one')
  useEffect(() => { setTimes(null); api(`/open-times?staff=${l.staff_id}&date=${date}&duration=${l.duration}&ignore=${l.id}`).then((r) => setTimes(r.times)) }, [date]) // eslint-disable-line
  return (
    <Drawer title="Reschedule" onClose={onClose} right={<button className="btn ghost sm" onClick={onBack}>Back</button>}
      footer={<button className="btn block" disabled={start == null} onClick={() => onSave({ date, start, scope: scope === 'following' ? 'following' : undefined })}>{start == null ? 'Pick a new time' : `Move to ${fmtDay(date)} at ${fmtTime(start)}`}</button>}>
      <div className="col gap16">
        {l.series_id && <div className="seg"><button className={scope === 'one' ? 'on' : ''} onClick={() => setScope('one')}>Just this one</button><button className={scope === 'following' ? 'on' : ''} onClick={() => setScope('following')}>This and following</button></div>}
        <DateStrip from={boot.today} value={date} onChange={(d) => { setDate(d); setStart(null) }} showWeather />
        <div className="sm muted">{staffById[l.staff_id]?.name}'s open times · {fmtDayLong(date)}</div>
        {times == null ? <div className="faint">Loading…</div> : times.length ? <div className="slots">{times.map((m) => <button key={m} className={`slot ${start === m ? 'on' : ''}`} onClick={() => setStart(m)}>{fmtTime(m)}</button>)}</div> : <div className="note">No open times this day.</div>}
      </div>
    </Drawer>
  )
}

function EditLesson({ l, onBack, onSave, onClose }) {
  const { boot, user, t } = useApp()
  const [svc, setSvc] = useState(l.service_id), [staff, setStaffRaw] = useState(l.staff_id), [pool, setPool] = useState(l.pool_id), [lane, setLane] = useState(l.lane), [notes, setNotes] = useState(l.notes || '')
  const tierOf = (id) => boot.staff.find((s) => s.id === id)?.tier
  // Changing the coach switches to that coach's lesson of the same length, so the price follows (Swim Pro vs Instructor)
  const setStaff = (id) => {
    setStaffRaw(id)
    const cur = boot.services.find((s) => s.id === svc)
    if (cur && cur.tier !== 'any' && cur.tier !== tierOf(id)) { const alt = boot.services.find((s) => s.active !== 0 && (s.tier === tierOf(id) || s.tier === 'any') && s.duration === cur.duration); if (alt) setSvc(alt.id) }
  }
  const types = boot.services.filter((s) => s.id === svc || (s.active !== 0 && (s.tier === 'any' || s.tier === tierOf(staff))))
  const poolObj = boot.pools.find((p) => p.id === pool)
  const svcObj = boot.services.find((s) => s.id === svc)
  const [override, setOverride] = useState(false)
  return (
    <Drawer title={`Edit ${t.lesson}`} onClose={onClose} right={<button className="btn ghost sm" onClick={onBack}>Back</button>}
      footer={<button className="btn block" onClick={() => onSave({ serviceId: svc !== l.service_id ? svc : undefined, staffId: staff, poolId: pool, lane, override, notes })}>Save changes</button>}>
      <div className="col gap16">
        <div className="note">{l.paid ? 'Already marked paid. ' : ''}You can change anything here without cancelling.</div>
        <div className="field"><label htmlFor="es">{cap(t.lesson)}</label><select id="es" className="input" value={svc} onChange={(e) => setSvc(e.target.value)}>{types.map((s) => <option key={s.id} value={s.id}>{s.name} · {money(s.prices[1])}{s.prices[2] ? ` / ${money(s.prices[2])} each shared` : ''}</option>)}</select></div>
        {svcObj && svc !== l.service_id && <div className="note">New price: <b>{money(l.swimmers.length > 1 && svcObj.prices[2] ? svcObj.prices[2] : svcObj.prices[1])}</b> each (was {money(l.price_each)}).</div>}
        <div className="field"><label htmlFor="ei">{cap(t.staff)}</label><select id="ei" className="input" value={staff} onChange={(e) => setStaff(e.target.value)}>{boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        {boot.pools.length > 1 && <div className="field"><label>{cap(t.location)}</label><div className="pills">{boot.pools.map((p) => <button key={p.id} className={`pill ${pool === p.id ? 'on' : ''}`} onClick={() => setPool(p.id)}>{p.name}</button>)}</div></div>}
        {poolObj?.lanes > 0 && <div className="field"><label>{poolObj.spot_label || cap(t.spot)}</label><div className="pills">{Array.from({ length: poolObj.lanes }, (_, i) => String(i + 1)).map((n) => <button key={n} className={`pill ${lane === n ? 'on' : ''}`} onClick={() => setLane(n)}>{n}</button>)}</div></div>}
        <div className="field"><label htmlFor="en">Note <span className="faint">(only staff see this)</span></label><textarea id="en" className="input" rows={2} style={{ minHeight: 60 }} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        {user.role === 'manager' && <div className="row between"><div><div className="b">Allow outside set hours</div><div className="sm muted">Lets you save even if the new {t.staff} isn't normally open then</div></div><Switch on={override} onChange={setOverride} label="Allow outside hours" /></div>}
      </div>
    </Drawer>
  )
}

// ════════════ Create lesson (staff) ════════════
export function CreateLesson({ preset, onClose, onDone }) {
  const { boot, user, notify, t, sent, canNotify, biz } = useApp()
  const isMgr = user.role === 'manager'
  const [who, setWho] = useState(preset.swimmers || [])
  const bookable = boot.staff.filter((x) => x.bookable !== 0)
  const [staffId, setStaffRaw] = useState(preset.staffId || (bookable.some((x) => x.id === user.staffId) ? user.staffId : bookable[0]?.id || boot.staff[0].id))
  const tierOf = (id) => boot.staff.find((x) => x.id === id)?.tier
  const offered = (stId) => boot.services.filter((x) => x.active !== 0 && (x.tier === 'any' || x.tier === tierOf(stId)))
  const [svcId, setSvc] = useState(() => offered(preset.staffId || staffId)[0]?.id || null)
  // Changing who teaches keeps the same length and switches to their price
  const setStaff = (id) => { setStaffRaw(id); const cur = boot.services.find((x) => x.id === svcId); const list = offered(id); if (!list.some((x) => x.id === svcId)) setSvc((list.find((x) => x.duration === cur?.duration) || list[0])?.id || null) }
  const [date, setDate] = useState(preset.date && preset.date >= boot.today ? preset.date : boot.today)
  const [start, setStart] = useState(preset.start ?? null)
  const [status, setStatus] = useState(null)
  const [override, setOverride] = useState(false)
  const [repeat, setRepeat] = useState(false)
  const [untilRaw, setUntil] = useState(null)
  const until = untilRaw && untilRaw > date ? untilRaw : addDays(date, 35) // default: about 6 weeks
  const weeks = weeksUntil(date, until)
  const [series, setSeries] = useState(null)
  const [pool, setPool] = useState(boot.pools[0]?.id || null)
  const [open, setOpen] = useState([])
  const [mode, setMode] = useState('together')
  const svc = boot.services.find((s) => s.id === svcId) || { duration: 30, prices: { 1: 0 }, name: '' }
  const n = who.length, b2b = mode === 'b2b' && n > 1
  const block = b2b ? svc.duration * n : svc.duration
  const each = b2b ? svc.prices[1] : perSwimmer(svc, n || 1)
  const lens = [...new Set(boot.services.filter((x) => x.active !== 0).map((x) => x.duration))].sort((a, b) => a - b)
  const textParent = (msg) => (!canNotify && who[0]?.phone ? { label: `Text ${first(who[0].parent)}`, href: smsHref(who[0].phone, msg) } : undefined)
  // Same time, own coach: each swimmer gets their own coach at one start time
  const split = mode === 'split' && n > 1
  const [len, setLen] = useState(() => boot.services.find((x) => x.id === svcId)?.duration || 30)
  const [openMap, setOpenMap] = useState({})
  const [asg, setAsg] = useState({})
  const svcFor = (stId) => { const st = boot.staff.find((x) => x.id === stId); return st && (boot.services.find((x) => x.active !== 0 && x.tier === st.tier && x.duration === len) || boot.services.find((x) => x.active !== 0 && x.tier === 'any' && x.duration === len)) }
  useEffect(() => {
    if (!split) return
    Promise.all(bookable.filter((st) => svcFor(st.id)).map((st) => api(`/open-times?staff=${st.id}&date=${date}&duration=${len}`).then((r) => [st.id, r.times])))
      .then((rows) => { const m = {}; for (const [id, ts] of rows) for (const t of ts) (m[t] ||= []).push(id); setOpenMap(m) })
  }, [split, date, len]) // eslint-disable-line
  const splitTimes = Object.keys(openMap).map(Number).filter((m) => openMap[m].length >= n).sort((a, b) => a - b)
  const pickSplitTime = (m) => { setStart(m); const free = [...(openMap[m] || [])]; const a = {}; who.forEach((k, i) => { a[k.id] = free[i] || null }); setAsg(a) }
  const asgIds = who.map((k) => asg[k.id])
  const splitOk = split && start != null && asgIds.every(Boolean) && new Set(asgIds).size === n
  const splitOff = split && start != null ? asgIds.filter((id) => id && !(openMap[start] || []).includes(id)) : []
  const splitTotal = asgIds.reduce((t, id) => t + (svcFor(id)?.prices[1] || 0), 0)
  const saveSplit = async () => {
    const occs = Array.from({ length: repeat ? weeks : 1 }, (_, i) => ({ date: addDays(date, i * 7), start }))
    try {
      await api('/lessons', { body: { mode: 'split', assignments: who.map((k) => ({ swimmerId: k.id, staffId: asg[k.id], serviceId: svcFor(asg[k.id]).id })), occurrences: occs, override, poolId: pool, bookedBy: user.name } })
      notify(`${who.map((k) => `${first(k.name)} with ${first(boot.staff.find((x) => x.id === asg[k.id]).name)}`).join(' and ')} at ${fmtTime(start)}${occs.length > 1 ? ` × ${occs.length} weeks` : ''}${sent}`, null, textParent(`Hi ${first(who[0].parent)}, you're booked at ${biz.name}: ${who.map((k) => first(k.name)).join(' & ')} on ${fmtDay(date)} at ${fmtTime(start)}${occs.length > 1 ? `, weekly for ${occs.length} weeks` : ''}. ${first(user.name)}`)); onDone()
    } catch (e) { notify(e.message, 'err') }
  }
  useEffect(() => { api(`/open-times?staff=${staffId}&date=${date}&duration=${block}`).then((r) => setOpen(r.times)) }, [staffId, date, svcId, block]) // eslint-disable-line
  useEffect(() => { if (start == null) return setStatus(null); api(`/slot?staff=${staffId}&date=${date}&start=${start}&duration=${block}`).then((r) => setStatus(r.status)) }, [staffId, date, start, svcId, block]) // eslint-disable-line
  useEffect(() => {
    if (!repeat || start == null) return setSeries(null)
    api('/series/check', { body: { staffId, date, start, duration: block, weeks } })
      .then((r) => setSeries(r.occurrences.map((o) => ({ ...o, choice: o.status === 'ok' ? start : o.status === 'outside' && override ? start : o.alts[0] ?? null, skip: false }))))
  }, [repeat, start, weeks, date, staffId, svcId, override, block]) // eslint-disable-line

  const occ = series ? series.filter((o) => !o.skip && o.choice != null).map((o) => ({ date: o.date, start: o.choice })) : start != null ? [{ date, start }] : []
  const blocked = !series && (status === 'busy' || (status === 'outside' && !override))
  const save = async () => {
    try {
      await api('/lessons', { body: { serviceId: svcId, staffId, swimmerIds: who.map((s) => s.id), occurrences: occ, override, poolId: pool, bookedBy: user.name, mode: b2b ? 'b2b' : 'together' } })
      notify(`${b2b ? `${n} back to back` : occ.length > 1 ? `${occ.length} ${t.lessons}` : cap(t.lesson)} booked${sent}`, null, textParent(`Hi ${first(who[0].parent)}, you're booked at ${biz.name}: ${who.map((k) => first(k.name)).join(' & ')} with ${first(boot.staff.find((x) => x.id === staffId).name)} on ${fmtDay(occ[0].date)} at ${fmtTime(occ[0].start)}${occ.length > 1 ? `, weekly for ${occ.length} weeks` : ''}. ${first(user.name)}`)); onDone()
    } catch (e) { notify(e.message, 'err') }
  }
  return (
    <Drawer title={`New ${t.lesson}`} onClose={onClose}
      footer={split
        ? <button className="btn block" disabled={!splitOk || (splitOff.length > 0 && !override)} onClick={saveSplit}>{splitOk ? `Book ${n} at ${fmtTime(start)} · ${money(splitTotal)}` : `Pick a time and a ${t.staff} for each`}</button>
        : <button className="btn block" disabled={!who.length || !occ.length || blocked || !svcId} onClick={save}>{!who.length ? `Add a ${t.client}` : !occ.length ? 'Pick a time' : `Book${occ.length > 1 ? ` ${occ.length} ${t.lessons}` : ''} · ${money(each * n * occ.length)}`}</button>}>
      <div className="col gap16">
        {!boot.services.some((x) => x.active !== 0) && <div className="note warn">Nothing to book yet. Add what you offer under <b>Settings → {cap(t.lessons)}</b> first.</div>}
        <div className="field"><label>Who's it for?</label>
          {who.length > 0 && <div className="card list">{who.map((s) => (
            <div key={s.id} className="item"><Avatar name={s.name} size="sm" /><div className="grow"><div className="b">{s.name}</div><div className="xs muted">{s.parent === s.name ? 'Account holder' : s.parent}{s.age != null ? ` · age ${s.age}` : ''}</div></div><button className="btn danger sm" onClick={() => setWho(who.filter((x) => x.id !== s.id))}>Remove</button></div>
          ))}</div>}
          <ClientSearch onPick={(s) => setWho((w) => (w.some((x) => x.id === s.id) ? w : [...w, s]))} placeholder={who.length ? `Add another ${t.client}` : `Search ${t.client}, parent, email or phone`} />
        </div>
        {n > 1 && (
          <div className="field"><label>How should we book them?</label>
            <div className="choice2 three" style={{ marginTop: 0 }}>
              <button className={mode === 'together' ? 'on' : ''} onClick={() => setMode('together')}><span className="b">Together</span><span className="sm muted">One shared {t.lesson}, shared rate</span></button>
              <button className={mode === 'b2b' ? 'on' : ''} onClick={() => setMode('b2b')}><span className="b">Back to back</span><span className="sm muted">{n} in a row, same {t.staff}</span></button>
              <button className={mode === 'split' ? 'on' : ''} onClick={() => { setMode('split'); setStart(null) }}><span className="b">Same time, own {t.staff}</span><span className="sm muted">{n} at once, {n} different {t.staffs}</span></button>
            </div>
          </div>
        )}
        {split && (
          <>
            <div className="field"><label>Length</label><div className="seg">{lens.map((d) => <button key={d} className={len === d ? 'on' : ''} onClick={() => { setLen(d); setStart(null) }}>{d} min</button>)}</div></div>
            <div className="field"><label>Date</label><DateStrip from={boot.today} value={date} onChange={(d) => { setDate(d); setStart(null) }} days={35} /></div>
            <div className="field"><label>Times with {n}+ {t.staffs} free at once</label>
              {splitTimes.length ? <div className="row wrap gap4">{splitTimes.map((m) => <button key={m} className={`pill ${start === m ? 'on' : ''}`} style={{ height: 34, fontSize: 13 }} onClick={() => pickSplitTime(m)}>{fmtTime(m)} <span className="xs muted">· {openMap[m].length}</span></button>)}</div> : <div className="note">No time this day with {n} {t.staffs} free together. Try another day{isMgr ? ', or pick a time below and override' : ''}.</div>}
              {isMgr && <select className="input" value={start ?? ''} onChange={(e) => e.target.value !== '' && pickSplitTime(Number(e.target.value))} aria-label="Any start time"><option value="">Any time</option>{ALL_TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select>}
            </div>
            {start != null && (
              <div className="card list">
                {who.map((k) => (
                  <div key={k.id} className="item">
                    <Avatar name={k.name} size="sm" />
                    <div className="grow"><div className="b">{k.name}</div><div className="xs muted">{asg[k.id] ? `${money(svcFor(asg[k.id])?.prices[1] || 0)}` : `Pick a ${t.staff}`}</div></div>
                    <select className="input" style={{ width: 'auto' }} value={asg[k.id] || ''} onChange={(e) => setAsg({ ...asg, [k.id]: e.target.value || null })} aria-label={`${cap(t.staff)} for ${k.name}`}>
                      <option value="">Choose…</option>
                      {bookable.filter((st) => svcFor(st.id)).map((st) => { const free = (openMap[start] || []).includes(st.id), taken = who.some((o) => o.id !== k.id && asg[o.id] === st.id); return <option key={st.id} value={st.id} disabled={taken}>{st.name}{free ? ' · open' : ' · busy/off'}{taken ? ' · taken' : ''}</option> })}
                    </select>
                  </div>
                ))}
              </div>
            )}
            {splitOff.length > 0 && (
              <div className="card pad col">
                <div className="note warn">{splitOff.map((id) => first(boot.staff.find((x) => x.id === id).name)).join(' & ')} isn't open at {fmtTime(start)}.</div>
                {isMgr && <div className="row between"><div><div className="b">Book anyway</div><div className="sm muted">Outside their set hours</div></div><Switch on={override} onChange={setOverride} label="Book anyway" /></div>}
              </div>
            )}
            {splitOk && <div className="note"><b>{money(splitTotal)} total.</b> Each pays their own {t.staff}'s one-on-one price.</div>}
            {start != null && <div className="card pad col"><div className="row between"><div><div className="b">Repeat every {dayLong(date)}</div><div className="sm muted">Same {t.staffs} at {fmtTime(start)}</div></div><Switch on={repeat} onChange={setRepeat} label="Repeat weekly" /></div>
              {repeat && <UntilPicker from={date} value={until} onChange={setUntil} />}</div>}
          </>
        )}
        {!split && <>
        <div className="field"><label htmlFor="cs">{cap(t.lesson)}</label><select id="cs" className="input" value={svcId || ''} onChange={(e) => setSvc(e.target.value)}>{offered(staffId).filter((s) => b2b || n <= 1 || (s.max_swimmers ?? 6) >= n).map((s) => <option key={s.id} value={s.id}>{s.name} · {money(b2b ? s.prices[1] : perSwimmer(s, n || 1))}{n > 1 ? ' each' : ''}</option>)}</select></div>
        {n > 1 && <div className="note">{b2b ? <><b>Back to back: {n} × {svc.duration} min at {money(each)} = {money(each * n)}.</b> {start != null ? who.map((s, i) => `${first(s.name)} ${fmtTime(start + i * svc.duration)}`).join(', ') : `Holds ${block} minutes.`}</> : <><b>Together: {money(each)} each × {n} = {money(each * n)}.</b></>}</div>}
        <div className="field" style={{ display: bookable.length > 1 ? undefined : 'none' }}><label htmlFor="ci">{cap(t.staff)}</label><select id="ci" className="input" value={staffId} onChange={(e) => setStaff(e.target.value)}>{bookable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Date</label><DateStrip from={boot.today} value={date} onChange={setDate} days={35} /></div>
        <div className="field"><label htmlFor="ct">Start time</label>
          <select id="ct" className="input" value={start ?? ''} onChange={(e) => setStart(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">Choose a time</option>
            {ALL_TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}{open.includes(m) ? ' · open' : ''}</option>)}
          </select>
          {open.length > 0 && <div className="row wrap gap4">{open.slice(0, 10).map((m) => <button key={m} className={`pill ${start === m ? 'on' : ''}`} style={{ height: 30, fontSize: 13 }} onClick={() => setStart(m)}>{fmtTime(m)}</button>)}</div>}
        </div>
        {status === 'busy' && <div className="note bad">Already booked or blocked at that time.</div>}
        {status === 'outside' && (
          <div className="card pad col">
            <div className="note warn">Outside {first(boot.staff.find((s) => s.id === staffId).name)}'s set hours.</div>
            {isMgr ? <div className="row between"><div><div className="b">Book anyway</div><div className="sm muted">Manager only: fit someone in outside set hours</div></div><Switch on={override} onChange={setOverride} label="Book anyway" /></div> : <div className="sm muted">Only a manager can book outside set hours. Pick an open time, or ask your manager.</div>}
          </div>
        )}
        {boot.pools.length > 1 && <div className="field"><label>{cap(t.location)}</label><div className="pills">{boot.pools.map((p) => <button key={p.id} className={`pill ${pool === p.id ? 'on' : ''}`} onClick={() => setPool(p.id)}>{p.name}</button>)}</div></div>}
        {start != null && (
          <div className="card pad col">
            <div className="row between"><div><div className="b">Repeat every {dayLong(date)}</div><div className="sm muted">at {fmtTime(start)}</div></div><Switch on={repeat} onChange={setRepeat} label="Repeat weekly" /></div>
            {repeat && <UntilPicker from={date} value={until} onChange={setUntil} />}
          </div>
        )}
        {series && <SeriesList series={series} setSeries={setSeries} start={start} coach={first(boot.staff.find((s) => s.id === staffId).name)} />}
        </>}
      </div>
    </Drawer>
  )
}

// ════════════ Program session: roster, add from calendar, edit after paid ════════════
export function SessionDrawer({ id, onClose, onChanged, onCompose }) {
  const { boot, user, staffById, notify } = useApp()
  const [s, reload] = useApi(`/sessions/${id}`, [id])
  const [edit, setEdit] = useState(false)
  const [adding, setAdding] = useState(false)
  if (!s) return <Drawer title="Program" onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const done = (m) => { notify(m); reload(); onChanged?.() }
  const patch = async (b) => { await api(`/sessions/${s.id}`, { method: 'PATCH', body: { ...b, by: user.name } }); done('Saved') }
  const patchProg = async (b) => { await api(`/programs/${s.program_id}`, { method: 'PATCH', body: b }); done('Saved') }
  return (
    <Drawer title={s.program.name} onClose={onClose} right={<button className="btn ghost sm" onClick={() => setEdit(!edit)}><Icon n="edit" size={16} />{edit ? 'Done' : 'Edit'}</button>}>
      <div className="col gap16">
        <div className="card list">
          <div className="item"><Icon n="clock" /><div className="grow"><div className="b">{s.label}</div><div className="sm muted">{fmtDayLong(s.date)} · {fmtRange(s.start_min, s.duration)}</div></div><Weather date={s.date} start={s.start_min} compact /></div>
          <div className="item"><Icon n="pin" /><div className="grow"><div className="b">{boot.pools.find((p) => p.id === s.pool_id)?.name || s.pool_id}</div><div className="sm muted">{s.coach_id ? `Led by ${staffById[s.coach_id]?.name}` : ''}</div></div><span className="badge">{s.roster.length}/{s.capacity}</span></div>
        </div>
        {edit && (
          <div className="card pad col gap16">
            <div className="note">{s.roster.length} people are booked. Edits apply without cancelling anyone.</div>
            <div className="field"><label>Where</label><div className="seg">{boot.pools.map((p) => <button key={p.id} className={s.pool_id === p.id ? 'on' : ''} onClick={() => patch({ poolId: p.id })}>{p.name}</button>)}</div></div>
            <div className="row">
              <div className="field grow"><label htmlFor="sst">Start</label><select id="sst" className="input" value={s.start_min} onChange={(e) => patch({ start: Number(e.target.value) })}>{ALL_TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
              <div className="field" style={{ width: 120 }}><label htmlFor="scap">Capacity</label><input id="scap" className="input" type="number" defaultValue={s.capacity} onBlur={(e) => Number(e.target.value) && patch({ capacity: Number(e.target.value) })} /></div>
            </div>
          </div>
        )}
        <div className="row"><button className="btn grow" onClick={() => setAdding(!adding)}><Icon n="plus" size={18} />Add someone</button><button className="btn secondary grow" onClick={() => { onClose(); onCompose?.({ emails: [...new Set(s.roster.map((r) => r.email))], subject: `${s.program.name}: ${s.label}` }) }}><Icon n="mail" size={18} />Email roster</button></div>
        {adding && <ClientSearch autoFocus onPick={async (sw) => { try { await api(`/sessions/${s.id}/roster`, { body: { swimmerId: sw.id } }); setAdding(false); done(`${sw.name} added`) } catch (e) { notify(e.message, 'err') } }} />}
        <div className="section-title" style={{ margin: 0 }}>Roster</div>
        {s.roster.length ? (
          <div className="card list">
            {s.roster.map((r) => (
              <div key={r.id} className="item"><Avatar name={r.name} size="sm" /><div className="grow"><div className="b">{r.name}</div><div className="xs muted">{r.age != null ? `Age ${r.age} · ` : ''}{r.parent} · {r.phone}</div></div>
                <button className="btn danger sm" onClick={async () => { await api(`/sessions/${s.id}/roster/${r.id}`, { method: 'DELETE' }); done(`${r.name} removed`) }}>Remove</button></div>
            ))}
          </div>
        ) : <Empty>No one registered yet.</Empty>}
      </div>
    </Drawer>
  )
}

// ════════════ Message / cancel everyone in a time window ════════════
export function WindowTool({ date: d0, onClose, onDone }) {
  const { boot, user, notify, t, biz } = useApp()
  const on = boot.notify
  const [date, setDate] = useState(d0 >= boot.today ? d0 : boot.today)
  const [from, setFrom] = useState(15 * 60), [to, setTo] = useState(17 * 60)
  const [staffIds, setStaffIds] = useState(boot.staff.map((s) => s.id))
  const [progs, setProgs] = useState(true)
  const [sms, setSms] = useState(on.sms), [email, setEmail] = useState(on.email), [cancel, setCancel] = useState(true)
  const [msg, setMsg] = useState('')
  const [preview, setPreview] = useState(null)
  useEffect(() => { setMsg(`Due to weather, ${t.lessons} on ${fmtDay(date)} from ${fmtTime(from)} to ${fmtTime(to)} are cancelled. We'll reach out to schedule a make-up. Thank you!\n\n${user.name}, ${biz.name}`) }, [date, from, to])
  useEffect(() => { api('/window', { body: { date, from, to, staffIds, includePrograms: progs } }).then(setPreview) }, [date, from, to, staffIds, progs])
  const send = async () => {
    const r = await api('/window', { body: { date, from, to, staffIds, includePrograms: progs, send: true, cancel, message: msg, channels: [sms && 'text', email && 'email'].filter(Boolean), by: user.name } })
    const auto = (sms && r.delivered.sms) || (email && r.delivered.email)
    notify(`${auto ? `Sent to ${r.sent} families` : `${r.sent} families affected`}${r.cancelled ? ` · ${r.cancelled} cancelled` : ''}`, null, !r.delivered.sms && r.phones.length ? { label: `Text all ${r.phones.length}`, href: `sms:${r.phones.map((p) => p.replace(/[^\d+]/g, '')).join(',')}?&body=${encodeURIComponent(msg)}` } : undefined); onDone()
  }
  const times = ALL_TIMES.filter((m) => m % 30 === 0)
  return (
    <Drawer title="Message a time window" onClose={onClose}
      footer={<button className="btn block" disabled={!preview?.families.length} onClick={send}><Icon n="send" size={18} />{on.sms || on.email ? `Send to ${preview?.families.length || 0} families` : `Continue · ${preview?.families.length || 0} families`}{cancel && preview?.lessons.length ? ` & cancel ${preview.lessons.length}` : ''}</button>}>
      <div className="col gap16">
        <DateStrip from={boot.today} value={date} onChange={setDate} days={14} showWeather />
        <div className="row">
          <div className="field grow"><label htmlFor="wf">From</label><select id="wf" className="input" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{times.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
          <div className="field grow"><label htmlFor="wt">To</label><select id="wt" className="input" value={to} onChange={(e) => setTo(Number(e.target.value))}>{times.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
        </div>
        <div className="field" style={{ display: boot.staff.length > 1 ? undefined : 'none' }}><label>{cap(t.staffs)}</label><div className="row wrap gap4">{boot.staff.map((s) => { const on = staffIds.includes(s.id); return <button key={s.id} className={`pill ${on ? 'on' : ''}`} onClick={() => setStaffIds((x) => on ? x.filter((y) => y !== s.id) : [...x, s.id])}>{first(s.name)}</button> })}</div></div>
        <div className="row between"><span className="b">Include programs</span><Switch on={progs} onChange={setProgs} label="Include programs" /></div>
        <Weather date={date} start={from} />
        <div className="section-title" style={{ margin: 0 }}>Affected · {preview?.lessons.length || 0} {t.lessons} · {preview?.families.length || 0} families</div>
        {preview && (preview.lessons.length + preview.sessions.length ? (
          <div className="card list">
            {preview.lessons.map((l) => <div key={'l' + l.id} className="item"><div style={{ width: 72 }} className="b sm">{fmtTime(l.start_min)}</div><div className="grow"><div className="b sm">{l.swimmers.map((s) => s.name).join(', ')}</div><div className="xs muted">{first(boot.staff.find((s) => s.id === l.staff_id).name)} · {l.swimmers[0].parent} · {l.swimmers[0].phone}</div></div></div>)}
            {preview.sessions.map((s) => <div key={'s' + s.id} className="item"><div style={{ width: 72 }} className="b sm">{fmtTime(s.start_min)}</div><div className="grow"><div className="b sm">{s.program.name}</div><div className="xs muted">{s.roster.length} on roster</div></div></div>)}
          </div>
        ) : <Empty>No one booked in this window.</Empty>)}
        <div className="field"><label htmlFor="wm">Message</label><textarea id="wm" className="input" rows={6} value={msg} onChange={(e) => setMsg(e.target.value)} /></div>
        <div className="card list">
          {on.sms && <div className="item between"><span className="b">Send as text</span><Switch on={sms} onChange={setSms} label="Text" /></div>}
          {on.email && <div className="item between"><span className="b">Send as email</span><Switch on={email} onChange={setEmail} label="Email" /></div>}
          {!on.sms && <div className="item"><Icon n="msg" /><div className="grow sm muted">Texting isn't connected, so after this step you'll get a <b>Text all</b> button that opens one group text on your phone with this message filled in.</div></div>}
          <div className="item between"><div className="b">Also cancel these {t.lessons}</div><Switch on={cancel} onChange={setCancel} label="Cancel" /></div>
        </div>
      </div>
    </Drawer>
  )
}
