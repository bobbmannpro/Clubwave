import { useEffect, useMemo, useRef, useState } from 'react'
import { cap, smsHref, wxRule, useApp, useApi, api, Icon, Avatar, Weather, Empty, Switch, addDays, fmtDay, fmtDayLong, fmtTime, fmtTimeShort, first, lessonKind, wxRange, wxLabel, wxShort, youngOk } from '../ui/kit.jsx'
import { LessonDrawer, CreateLesson, SessionDrawer, WindowTool } from './Drawers.jsx'
import { LandscapingBanner } from './Maintenance.jsx'
import { BlockDrawer, DayHoursDrawer, CoverDayDrawer, hoursText } from './Schedule.jsx'

const H0 = 5, H1 = 22, PX = 72
const y = (m) => ((m - H0 * 60) / 60) * PX
// Overlapping items in one column sit side by side (like Square) instead of stacking on top of each other.
function sideBySide(list) {
  const out = new Map(); let cluster = [], end = -1
  const flush = () => {
    const lanes = []
    for (const it of cluster) { let i = lanes.findIndex((e) => e <= it.start); if (i < 0) { i = lanes.length; lanes.push(0) } lanes[i] = it.start + it.dur; out.set(it, i) }
    for (const it of cluster) out.set(it, { i: out.get(it), n: lanes.length })
    cluster = []
  }
  for (const it of [...list].sort((a, b) => a.start - b.start || b.dur - a.dur)) { if (it.start >= end && cluster.length) flush(); cluster.push(it); end = Math.max(end, it.start + it.dur) }
  if (cluster.length) flush()
  return out
}
const tint = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }

export default function Calendar({ onCompose, onLandscaping }) {
  const { boot, user, staffById, notify, weather, t, feat, sent, canNotify, biz } = useApp()
  const isMgr = user.role === 'manager'
  const [date, setDate] = useState(boot.today)
  const [view, setView] = useState('day')
  const [who, setWho] = useState(isMgr ? 'all' : user.staffId)
  const [data, reload] = useApi(`/calendar?date=${date}`, [date])
  const [open, setOpen] = useState(null) // {kind, id}
  const [create, setCreate] = useState(null)
  const [windowTool, setWindowTool] = useState(false)
  const [quick, setQuick] = useState(null)       // tapped an empty spot: { staffId, start, x, y }
  const [block, setBlock] = useState(null)       // { staffId, date, start, end } or { edit }
  const [dayHours, setDayHours] = useState(null) // staff id whose hours for this date are being changed
  const [cover, setCover] = useState(null)       // staff id whose day is being moved to someone else
  const [att, setAtt] = useState(false)
  const [marks, setMarks] = useState({})
  const [dirty, setDirty] = useState(false)
  const scroller = useRef(null)
  const didScroll = useRef(false)

  // ── Long-press (or click-and-drag with a mouse) to move a lesson to another time or instructor ──
  const [drag, setDrag] = useState(null)       // live preview { it, staffId, start }
  const [pending, setPending] = useState(null) // dropped, waiting for "Move" { it, staffId, start, scope, override, err }
  const dragRef = useRef(null), press = useRef(null), justDragged = useRef(false)
  useEffect(() => { // stop the page from scrolling while a lesson is being dragged on a phone
    const tm = (e) => { if (dragRef.current) e.preventDefault() }
    document.addEventListener('touchmove', tm, { passive: false })
    return () => document.removeEventListener('touchmove', tm)
  }, [])
  const dropAt = (x, yy) => {
    const d = dragRef.current
    const el = document.elementFromPoint(x, yy)?.closest('.cal-col[data-staff]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    const m = Math.round(((yy - r.top - d.grab) / PX * 60 + H0 * 60) / 15) * 15
    return { staffId: el.dataset.staff, start: Math.max(H0 * 60, Math.min(H1 * 60 - d.it.dur, m)) }
  }
  const startPress = (e, it, el) => {
    if (att || (it.kind !== 'lesson' && it.kind !== 'block') || it.l?.status === 'cancelled' || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (it.kind === 'block' && !isMgr && it.col !== user.staffId) return
    const grab = e.clientY - el.getBoundingClientRect().top
    const p = { x: e.clientX, y: e.clientY, it, grab, mouse: e.pointerType === 'mouse' }
    const begin = () => {
      dragRef.current = { it, grab, staffId: it.col, start: it.start }
      setDrag({ it, staffId: it.col, start: it.start })
      navigator.vibrate?.(15)
    }
    p.timer = setTimeout(begin, p.mouse ? 300 : 450)
    const move = (ev) => {
      if (!dragRef.current) {
        if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 8) { if (p.mouse) begin(); else return end() } // finger moved first = scrolling
        else return
      }
      const t = dropAt(ev.clientX, ev.clientY)
      if (t) { dragRef.current = { ...dragRef.current, ...t }; setDrag({ it, ...t }) }
      const sc = scroller.current?.getBoundingClientRect()
      if (sc) { if (ev.clientY < sc.top + 50) scroller.current.scrollTop -= 12; else if (ev.clientY > sc.bottom - 50) scroller.current.scrollTop += 12 }
    }
    const end = () => {
      clearTimeout(p.timer)
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', end)
      const d = dragRef.current
      dragRef.current = null; setDrag(null)
      return d
    }
    const up = () => {
      const d = end()
      if (!d) return
      justDragged.current = true; setTimeout(() => { justDragged.current = false }, 50)
      if (d.start !== it.start || d.staffId !== it.col) setPending({ it, staffId: d.staffId, start: d.start, scope: 'one', override: false, err: null })
    }
    press.current = p
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', end)
  }
  const hoursOf = (staffId) => data?.hours?.[date]?.[staffId] || []
  const conflict = (staffId, start, dur, it) => {
    const over = (a, d) => a < start + dur && a + d > start
    const isBlock = it?.kind === 'block'
    if (data.lessons.some((l) => l.staff_id === staffId && (isBlock || l.id !== it?.id) && l.status !== 'cancelled' && over(l.start_min, l.duration))) return 'busy'
    if (isBlock) return 'ok'
    if (data.sessions.some((x) => x.coach_id === staffId && over(x.start_min, x.duration))) return 'busy'
    if (data.blocks.some((b) => b.staff_id === staffId && over(b.start_min, b.end_min - b.start_min))) return 'busy'
    if (data.busy.some((b) => b.staff_id === staffId && over(b.start_min, b.end_min - b.start_min))) return 'busy'
    return hoursOf(staffId).some(([a, b]) => start >= a && start + dur <= b) ? 'ok' : 'outside'
  }
  const doMove = async () => {
    const { it, staffId, start, scope, override } = pending
    try {
      if (it.kind === 'block') {
        const r = await api(`/blocks/${it.id}`, { method: 'PATCH', body: { staffId, start, end: start + it.dur, date, force: pending.force } })
        if (r.conflict) return setPending((p) => ({ ...p, force: true, err: `${r.conflict.length} booking${r.conflict.length > 1 ? 's are' : ' is'} in that time. Tap Move again to block it anyway (bookings stay).` }))
        notify(`${it.b.title} moved to ${fmtTime(start)}`)
      } else {
        await api(`/lessons/${it.id}`, { method: 'PATCH', body: { staffId, start, date, scope: scope === 'following' ? 'following' : undefined, override, by: user.name } })
        const p = it.people[0], names = it.people.map((x) => first(x.name)).join(' & ')
        notify(`Moved to ${fmtTime(start)}${staffId !== it.col ? ` with ${first(staffById[staffId].name)}` : ''}${sent}`, null,
          !canNotify && p?.phone ? { label: `Text ${first(p.parent)}`, href: smsHref(p.phone, `Hi ${first(p.parent)}, ${names}'s ${t.lesson} on ${fmtDay(date)} is moved to ${fmtTime(start)}${staffId !== it.col ? ` with ${first(staffById[staffId].name)}` : ''}. ${first(user.name)}, ${biz.name}`) } : undefined)
      }
      setPending(null); reload()
    } catch (e) { setPending((p) => ({ ...p, err: e.message })) }
  }
  // Tap an empty spot on the calendar → small menu (new booking, block time, change this day's hours)
  const tapEmpty = (e, staffId) => {
    if (att || justDragged.current || e.target.closest('.appt')) return
    const r = e.currentTarget.getBoundingClientRect()
    const m = Math.max(H0 * 60, Math.min(H1 * 60 - 15, Math.floor(((e.clientY - r.top) / PX * 60 + H0 * 60) / 15) * 15))
    setQuick({ staffId, start: m, x: Math.min(e.clientX, window.innerWidth - 250), y: Math.min(e.clientY, window.innerHeight - 190) })
  }
  const canEdit = (staffId) => isMgr || staffId === user.staffId

  // First load: scroll to late morning. After that, keep the same scroll spot when changing days.
  useEffect(() => { if (data && scroller.current && !didScroll.current) { scroller.current.scrollTop = y(11 * 60) - 8; didScroll.current = true } }, [data])

  const cols = who === 'all' ? boot.staff.filter((s) => s.bookable !== 0 || s.id === user.staffId) : boot.staff.filter((s) => s.id === who)
  const blockItems = (data?.blocks || []).map((b) => ({ kind: 'block', id: b.id, col: b.staff_id, start: b.start_min, dur: b.end_min - b.start_min, b, people: [] }))
  const items = useMemo(() => {
    if (!data) return []
    const ids = new Set(cols.map((c) => c.id))
    return [
      ...data.lessons.filter((l) => ids.has(l.staff_id)).map((l) => ({ kind: 'lesson', id: l.id, col: l.staff_id, start: l.start_min, dur: l.duration, l, people: l.swimmers })),
      ...data.sessions.filter((s) => ids.has(s.coach_id)).map((s) => ({ kind: 'session', id: s.id, col: s.coach_id, start: s.start_min, dur: s.duration, s, people: s.roster })),
    ].sort((a, b) => a.start - b.start)
  }, [data, who]) // eslint-disable-line
  const listItems = useMemo(() => !data ? [] : [...items, ...data.sessions.filter((s) => !s.coach_id).map((s) => ({ kind: 'session', id: s.id, start: s.start_min, dur: s.duration, s, people: s.roster }))].sort((a, b) => a.start - b.start), [items, data])

  // attendance state, keyed "lesson:12:44" / "session:3:9"
  useEffect(() => {
    if (!data) return
    const m = {}
    data.lessons.forEach((l) => l.swimmers.forEach((s) => { if (s.attendance) m[`lesson:${l.id}:${s.id}`] = s.attendance }))
    data.sessions.forEach((x) => x.roster.forEach((s) => { if (s.attendance) m[`session:${x.id}:${s.id}`] = s.attendance }))
    setMarks(m); setDirty(false)
  }, [data])
  const markable = (list) => list.filter((it) => it.l?.status !== 'cancelled').flatMap((it) => it.people.map((p) => `${it.kind}:${it.id}:${p.id}`))
  const visibleKeys = markable(view === 'day' ? items : listItems)
  const cycle = (k) => { setMarks((m) => { const v = m[k]; const n = { ...m }; if (!v) n[k] = 'here'; else if (v === 'here') n[k] = 'noshow'; else delete n[k]; return n }); setDirty(true) }
  const setMany = (keys, v) => { setMarks((m) => { const n = { ...m }; keys.forEach((k) => { if (v === 'here' && n[k] === 'noshow') return; if (v) n[k] = v; else delete n[k] }); return n }); setDirty(true) }
  const counts = { here: visibleKeys.filter((k) => marks[k] === 'here').length, ns: visibleKeys.filter((k) => marks[k] === 'noshow').length }
  const saveAtt = async () => {
    const items = visibleKeys.map((k) => { const [kind, id, sid] = k.split(':'); return { kind, id: Number(id), swimmerId: Number(sid), value: marks[k] || null } })
    const r = await api('/attendance', { body: { items, by: user.name } })
    notify(`Attendance saved · ${r.here} here · ${r.noshow} no-show`); setDirty(false); reload()
  }

  const isToday = date === boot.today
  const nowM = isToday ? new Date().getHours() * 60 + new Date().getMinutes() : null

  return (
    <>
      <div className="s-head">
        <button className="btn secondary sm" onClick={() => setDate(boot.today)}>Today</button>
        <div className="row gap4">
          <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><Icon n="left" /></button>
          <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day"><Icon n="right" /></button>
        </div>
        <h2 style={{ fontSize: 18 }} className="ellip">{fmtDayLong(date)}</h2>
        <div className="grow" />
        <div className="seg"><button className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>Day</button><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>List</button></div>
        {boot.staff.length > 1 && <select className="input" style={{ width: 'auto', height: 40 }} value={who} onChange={(e) => setWho(e.target.value)} aria-label={cap(t.staff)}>
          <option value="all">Everyone</option>
          {boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        <button className={`btn ${att ? 'blue' : 'secondary'} sm`} onClick={() => setAtt(!att)} aria-pressed={att}><Icon n="attend" size={16} />{att ? 'Done' : 'Attendance'}</button>
        {isMgr && feat('messages') && <button className="btn secondary sm hide-sm" onClick={() => setWindowTool(true)} title="Message or cancel everyone in a time window"><Icon n="storm" size={16} />Message window</button>}
        <button className="btn secondary sm" onClick={() => setBlock({ staffId: who === 'all' ? user.staffId : who, date })}><Icon n="block" size={16} />Block</button>
        <button className="btn sm" onClick={() => setCreate({ date })}><Icon n="plus" size={16} />Book</button>
      </div>

      {feat('maintenance') && <LandscapingBanner date={date} onOpen={onLandscaping} />}
      {!data ? <Empty>Loading…</Empty> : view === 'day' ? (
        <div className="cal" ref={scroller}>
          <div className="cal-cols">
            <div className="gut" />
            {cols.map((c) => {
              const keys = markable(items.filter((i) => i.col === c.id)), allIn = keys.length && keys.every((k) => marks[k] === 'here')
              return (
                <div key={c.id} className="cal-col-h">
                  <button className="row gap4 col-who" disabled={!canEdit(c.id)} onClick={() => setDayHours(c.id)} title="Change hours for this day">
                    <Avatar name={c.name} color={c.color} size="sm" />
                    <span className="col" style={{ gap: 0, minWidth: 0, textAlign: 'left' }}><span className="b sm ellip">{c.name}</span><span className={`xs ellip ${data.changed?.[date]?.includes(c.id) ? 'changed' : 'faint'}`}>{hoursText(hoursOf(c.id))}</span></span>
                  </button>
                  {att && keys.length > 0 && <button className="btn secondary sm" style={{ height: 26, fontSize: 12 }} onClick={() => setMany(keys, allIn ? null : 'here')}>{allIn ? 'Clear' : 'All here'}</button>}
                </div>
              )
            })}
          </div>
          <div className="cal-body" style={{ height: (H1 - H0) * PX + 12 }}>
            <div className="cal-gut">{Array.from({ length: H1 - H0 }, (_, i) => i > 0 && <span key={i} style={{ top: i * PX }}>{fmtTimeShort((H0 + i) * 60)}</span>)}</div>
            {cols.map((c) => {
              // Shade everything outside this person's hours for the day (several sets of hours leave gaps shaded too)
              const wins = hoursOf(c.id), off = []
              let cur = H0 * 60
              for (const [a, e] of wins) { if (a > cur) off.push([cur, a]); cur = Math.max(cur, e) }
              if (cur < H1 * 60) off.push([cur, H1 * 60])
              return (
                <div key={c.id} className="cal-col" data-staff={c.id} onClick={(e) => tapEmpty(e, c.id)}>
                  {off.map(([a, e]) => <div key={a} className="cal-off" style={{ top: y(a), height: y(e) - y(a) }} />)}
                  {Array.from({ length: (H1 - H0) * 2 }, (_, i) => <div key={i} className={`cal-hr ${i % 2 ? 'dot' : ''}`} style={{ top: i * PX / 2 }} />)}
                  {nowM != null && nowM > H0 * 60 && <div className="cal-now" style={{ top: y(nowM) }} />}
                  {(() => { const colItems = items.filter((it) => it.col === c.id && it.l?.status !== 'cancelled'), lay = sideBySide(colItems); return items.filter((it) => it.col === c.id).map((it) => <Appt key={it.kind + it.id} it={it} date={date} color={c.color} lay={lay.get(it)} att={att} marks={marks} cycle={cycle} setMany={setMany}
                    lifting={[drag, pending].some((g) => g && g.it.kind === 'lesson' && g.it.id === it.id) && it.kind === 'lesson'} onPress={startPress}
                    onOpen={() => { if (!justDragged.current) setOpen({ kind: it.kind, id: it.id }) }} />) })()}
                  {(data.busy || []).filter((b) => b.staff_id === c.id).map((b) => <div key={'g' + b.id} className="appt gbusy" style={{ top: y(Math.max(b.start_min, H0 * 60)) + 1, height: Math.max(20, ((Math.min(b.end_min, H1 * 60) - Math.max(b.start_min, H0 * 60)) / 60) * PX - 2) }} title="From Google Calendar"><span className="n">{b.title}</span><span className="s">Google Calendar</span></div>)}
                  {blockItems.filter((it) => it.col === c.id).map((it) => { const a = Math.max(it.start, H0 * 60), e = Math.min(it.start + it.dur, H1 * 60); return (
                    <button key={'b' + it.id} className={`appt blocked ${drag?.it === it || (pending?.it.kind === 'block' && pending.it.id === it.id) ? 'lifting' : ''}`} style={{ top: y(a) + 1, height: Math.max(22, ((e - a) / 60) * PX - 2) }}
                      onPointerDown={(ev) => startPress(ev, it, ev.currentTarget)} onContextMenu={(ev) => ev.preventDefault()} onClick={() => { if (!justDragged.current && canEdit(c.id)) setBlock({ edit: it.b }) }} title="Tap to edit · press and hold to move">
                      <span className="n">{it.b.title}</span><span className="s">{it.dur >= 1440 ? 'All day' : `${fmtTime(it.start)} – ${fmtTime(it.start + it.dur)}`}</span>
                    </button>) })}
                  {[drag, pending].filter((g) => g && g.staffId === c.id).slice(0, 1).map((g) => {
                    const st = conflict(g.staffId, g.start, g.it.dur, g.it)
                    return (
                      <div key="ghost" className={`appt ghost ${st}`} style={{ top: y(g.start) + 1, height: Math.max(24, (g.it.dur / 60) * PX - 2), borderLeftColor: c.color }}>
                        <span className="n">{fmtTime(g.start)}{st === 'busy' ? ' · booked' : st === 'outside' ? ' · off hours' : ''}</span>
                        <span className="s">{g.it.kind === 'block' ? g.it.b.title : g.it.people.map((p) => first(p.name)).join(' & ')}</span>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="s-page"><div className="s-page-in col">
          {listItems.length === 0 ? <Empty>Nothing scheduled.</Empty> : (
            <div className="card list">
              {listItems.map((it) => (
                <div key={it.kind + it.id} className="item" style={{ alignItems: 'flex-start', opacity: it.l?.status === 'cancelled' ? 0.5 : 1 }}>
                  <div style={{ width: 76 }}><div className="b sm">{fmtTime(it.start)}</div><div className="xs muted">{it.dur} min</div>{(() => { const w = wxRange(weather, date, it.start, it.dur); return w && <div className="xs" style={{ color: it.people.some((p) => p.age != null && p.age <= wxRule.age) && !youngOk(w) ? 'var(--warn)' : 'var(--ink-3, #777)' }}>{wxLabel(w)}</div> })()}</div>
                  <button className="grow" style={{ textAlign: 'left' }} onClick={() => setOpen({ kind: it.kind, id: it.id })}>
                    <div className="b">{it.kind === 'lesson' ? it.people.map((p) => p.name).join(', ') : it.s.program.name}</div>
                    <div className="sm muted">{it.kind === 'lesson' ? `${it.l.duration} min ${lessonKind(it.l)} · ${staffById[it.l.staff_id]?.name}${it.l.lane ? ` · ${it.l.lane}` : ''}` : `${it.s.label} · ${it.people.length}/${it.s.capacity}${it.s.coach_id ? ` · ${staffById[it.s.coach_id]?.name}` : ''}`}</div>
                  </button>
                  {att ? (
                    <div className="col gap4" style={{ minWidth: 150 }}>
                      {it.people.slice(0, 12).map((p) => { const k = `${it.kind}:${it.id}:${p.id}`; return <AttName key={k} name={p.name} v={marks[k]} onClick={() => cycle(k)} /> })}
                    </div>
                  ) : it.l?.status === 'cancelled' ? <span className="badge">Cancelled</span> : it.l ? <span className={`badge ${it.l.paid ? 'good' : it.l.price_each > 0 ? 'warn' : ''}`}>{it.l.paid ? 'Paid' : it.l.price_each > 0 ? 'Unpaid' : 'Free'}</span> : null}
                </div>
              ))}
            </div>
          )}
        </div></div>
      )}

      {pending && (() => {
        const st = conflict(pending.staffId, pending.start, pending.it.dur, pending.it)
        const moved = pending.staffId !== pending.it.col
        const isBlock = pending.it.kind === 'block'
        const mayOverride = isMgr
        return (
          <div className="att-bar move-bar" role="dialog" aria-label="Confirm move">
            <div className="grow col" style={{ gap: 2, minWidth: 220 }}>
              <div className="b">Move {isBlock ? `"${pending.it.b.title}"` : pending.it.people.map((p) => first(p.name)).join(' & ')} to {fmtTime(pending.start)}{moved ? ` ${isBlock ? 'on' : 'with'} ${staffById[pending.staffId].name}${isBlock ? "'s calendar" : ''}` : ''}?</div>
              <div className="xs muted">Was {fmtTime(pending.it.start)}{moved ? ` with ${staffById[pending.it.col].name}` : ''}. Nothing changes until you confirm.{!isBlock && pending.it.l.pair_id ? ' Only this one moves; the rest of the group stays put.' : ''}</div>
              {!isBlock && moved && staffById[pending.staffId].tier !== staffById[pending.it.col].tier && (() => {
                const cur = boot.services.find((x) => x.id === pending.it.l.service_id)
                const alt = cur && cur.tier !== 'any' && boot.services.find((x) => x.tier === staffById[pending.staffId].tier && x.duration === cur.duration)
                if (!alt) return null
                const p = pending.it.people.length > 1 && alt.prices[2] ? alt.prices[2] : alt.prices[1]
                return <div className="xs" style={{ color: 'var(--accent)' }}>Price changes to {first(staffById[pending.staffId].name)}'s rate: ${p} each (was ${pending.it.l.price_each}).</div>
              })()}
              {st === 'busy' && !isBlock && <div className="xs" style={{ color: 'var(--bad)' }}>That time is already booked or blocked.</div>}
              {st === 'busy' && isBlock && !pending.err && <div className="xs" style={{ color: 'var(--warn)' }}>There are bookings in that time.</div>}
              {st === 'outside' && <div className="xs" style={{ color: 'var(--warn)' }}>Outside {first(staffById[pending.staffId].name)}'s hours for this day.{!mayOverride && !isBlock ? ' Only a manager can book outside set hours.' : ''}</div>}
              {pending.err && <div className="xs" style={{ color: 'var(--bad)' }}>{pending.err}</div>}
            </div>
            {!isBlock && pending.it.l.series_id && <div className="seg"><button className={pending.scope === 'one' ? 'on' : ''} onClick={() => setPending({ ...pending, scope: 'one' })}>Just this one</button><button className={pending.scope === 'following' ? 'on' : ''} onClick={() => setPending({ ...pending, scope: 'following' })}>This &amp; following</button></div>}
            {st === 'outside' && mayOverride && <label className="row sm" style={{ gap: 8 }}><Switch on={pending.override} onChange={(v) => setPending({ ...pending, override: v })} label="Book outside hours" />Allow</label>}
            <button className="btn secondary sm" onClick={() => setPending(null)}>Cancel</button>
            <button className="btn sm" disabled={!isBlock && (st === 'busy' || (st === 'outside' && !pending.override))} onClick={doMove}>{pending.force ? 'Move anyway' : 'Move'}</button>
          </div>
        )
      })()}

      {att && (
        <div className="att-bar">
          <span className="legend" style={{ color: 'var(--good)' }}><i style={{ background: 'var(--good)' }} />{counts.here} here</span>
          <span className="legend" style={{ color: 'var(--bad)' }}><i style={{ background: 'var(--bad)' }} />{counts.ns} no-show</span>
          <span className="legend muted"><i style={{ border: '2px solid #8a8a8a' }} />{visibleKeys.length - counts.here - counts.ns} left</span>
          <span className="xs faint grow hide-sm">Tap a name: once = here, twice = no-show, again = clear</span>
          <button className="btn secondary sm" onClick={() => setMany(visibleKeys, 'here')}>Select all</button>
          <button className="btn secondary sm" onClick={() => setMany(visibleKeys, null)}>Clear</button>
          <button className="btn sm" disabled={!dirty} onClick={saveAtt}>Save attendance</button>
        </div>
      )}

      {open?.kind === 'lesson' && <LessonDrawer id={open.id} onClose={() => setOpen(null)} onChanged={reload} onOpenLesson={(id) => setOpen({ kind: 'lesson', id })} />}
      {open?.kind === 'session' && <SessionDrawer id={open.id} onClose={() => setOpen(null)} onChanged={reload} onCompose={onCompose} />}
      {create && <CreateLesson preset={create} onClose={() => setCreate(null)} onDone={() => { setCreate(null); reload() }} />}
      {windowTool && <WindowTool date={date} onClose={() => setWindowTool(false)} onDone={() => { setWindowTool(false); reload() }} />}
      {quick && (
        <div className="quick-scrim" onClick={() => setQuick(null)}>
          <div className="quick-menu" role="menu" style={{ left: Math.max(8, quick.x), top: Math.max(8, quick.y) }} onClick={(e) => e.stopPropagation()}>
            <div className="quick-h">{fmtTime(quick.start)} · {first(staffById[quick.staffId].name)}</div>
            <button role="menuitem" onClick={() => { setCreate({ date, staffId: quick.staffId, start: quick.start }); setQuick(null) }}><Icon n="plus" size={18} />New {t.lesson}</button>
            {canEdit(quick.staffId) && <button role="menuitem" onClick={() => { setBlock({ staffId: quick.staffId, date, start: quick.start, end: quick.start + 60 }); setQuick(null) }}><Icon n="block" size={18} />Block this time</button>}
            {canEdit(quick.staffId) && <button role="menuitem" onClick={() => { setDayHours(quick.staffId); setQuick(null) }}><Icon n="clock" size={18} />Change hours for this day</button>}
            {isMgr && boot.staff.length > 1 && <button role="menuitem" onClick={() => { setCover(quick.staffId); setQuick(null) }}><Icon n="users" size={18} />Move {first(staffById[quick.staffId].name)}'s day to someone else</button>}
          </div>
        </div>
      )}
      {block && <BlockDrawer preset={block} edit={block.edit} onClose={() => setBlock(null)} onDone={() => { setBlock(null); reload() }} />}
      {dayHours && <DayHoursDrawer staffId={dayHours} date={date} onClose={() => setDayHours(null)} onSaved={reload} onCover={isMgr && boot.staff.length > 1 ? () => { setCover(dayHours); setDayHours(null) } : null} />}
      {cover && <CoverDayDrawer staffId={cover} date={date} onClose={() => setCover(null)} onDone={() => { setCover(null); reload() }} />}
    </>
  )
}

function AttName({ name, v, onClick }) {
  return (
    <button className="att-name" onClick={(e) => { e.stopPropagation(); onClick() }} aria-label={`${name}: ${v === 'here' ? 'here' : v === 'noshow' ? 'no-show' : 'not marked'}`}
      style={{ color: v === 'here' ? 'var(--good)' : v === 'noshow' ? 'var(--bad)' : 'var(--ink)' }}>
      <span className={`att-box ${v === 'here' ? 'here' : v === 'noshow' ? 'ns' : ''}`}>{v === 'here' ? <Icon n="check" size={11} stroke={3.5} /> : v === 'noshow' ? <Icon n="x" size={10} stroke={3.5} /> : null}</span>
      <span className="ellip">{name}</span>
    </button>
  )
}

function Appt({ it, date, lay, color, att, marks, cycle, setMany, onOpen, onPress, lifting }) {
  const { boot, weather } = useApp()
  const wx = wxRange(weather, date, it.start, it.dur)
  const young = it.people.some((p) => p.age != null && p.age <= wxRule.age)
  const wxBad = wx && young && !youngOk(wx)
  const top = y(it.start) + 1, h = Math.max(24, (it.dur / 60) * PX - 2)
  const keys = it.people.map((p) => `${it.kind}:${it.id}:${p.id}`)
  const vals = keys.map((k) => marks[k])
  const cls = it.l?.status === 'cancelled' ? 'cancelled' : vals.length && vals.every((v) => v === 'here') ? 'all-here' : vals.length && vals.every((v) => v === 'noshow') ? 'all-ns' : ''
  const isProg = it.kind === 'session'
  const side = lay && lay.n > 1 ? { left: `calc(${(lay.i / lay.n) * 100}% + 2px)`, right: 'auto', width: `calc(${100 / lay.n}% - 4px)` } : {}
  const style = { ...side, top, height: h, background: tint(color, isProg ? 0.2 : 0.1), borderColor: tint(color, 0.25), borderLeftColor: color }
  const label = isProg ? it.s.program.name : it.people.map((p) => p.name).join(' & ')
  const sub = isProg ? `${it.s.label} · ${it.people.length}/${it.s.capacity}` : `${fmtTime(it.start)} · ${it.l.duration}m ${lessonKind(it.l)}${it.l.lane ? ` · L${it.l.lane}` : ''}${!it.l.paid && it.l.price_each > 0 ? ' · unpaid' : ''}`
  if (att && it.l?.status !== 'cancelled' && (!isProg || it.people.length <= 6)) {
    return (
      <div className={`appt ${cls}`} style={style}>
        <div className="s xs">{isProg ? it.s.program.name : sub}</div>

        {it.people.map((p, i) => <AttName key={p.id} name={p.name} v={vals[i]} onClick={() => cycle(keys[i])} />)}
      </div>
    )
  }
  if (att && isProg) {
    const allIn = vals.every((v) => v === 'here')
    return (
      <div className={`appt ${cls}`} style={style}>
        <div className="n">{label}</div>
        <div className="s">{vals.filter((v) => v === 'here').length}/{it.people.length} here</div>
        <button className="btn secondary sm" style={{ height: 24, fontSize: 12, marginTop: 2, alignSelf: 'flex-start' }} onClick={() => setMany(keys, allIn ? null : 'here')}>{allIn ? 'Clear' : 'All here'}</button>
      </div>
    )
  }
  return (
    <button className={`appt ${cls} ${lifting ? 'lifting' : ''}`} style={style} onClick={onOpen} aria-label={`${label}, ${fmtTime(it.start)}`}
      onPointerDown={(e) => onPress(e, it, e.currentTarget)} onContextMenu={(e) => it.kind === 'lesson' && e.preventDefault()}
      title={it.kind === 'lesson' ? 'Tap to open · press and hold to move' : undefined}>
      <span className="n">{label}</span>
      {h > 30 && (h >= 50 || !wx || isProg ? <span className="s">{sub}</span> : <span className="s"><WxText wx={wx} bad={wxBad} /> · {fmtTime(it.start)}</span>)}
      {wx && h >= 50 && !isProg && <span className="s"><WxText wx={wx} bad={wxBad} /></span>}
    </button>
  )
}

function WxText({ wx, bad }) {
  return <span className={`wx-t ${bad ? 'bad' : ''}`} title={`${wxLabel(wx)}${bad ? ' · outside your weather guideline for young kids' : ''}`}>{wxShort(wx)}</span>
}
