import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Drawer, Switch, Empty, TimeInput, addDays, dow, dayShort, dayLong, fmtDay, fmtDayLong, fmtTime, fmtTimeShort, first, toDate, copyText } from '../ui/kit.jsx'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const hoursText = (wins) => (wins?.length ? wins.map(([a, b]) => `${fmtTimeShort(a)}–${fmtTimeShort(b)}`).join(', ') : 'Off')
const fmtStamp = (s) => (s ? new Date(s.endsWith('Z') ? s : s + 'Z').toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

// One or more sets of hours in a day (e.g. 6–9 AM and 2–6 PM)
export function HoursEditor({ value, onChange }) {
  const set = (i, j, v) => onChange(value.map((w, k) => (k === i ? (j ? [w[0], v] : [v, w[1]]) : w)))
  const add = () => { const last = value[value.length - 1]; const a = last ? Math.min(last[1] + 60, 22 * 60) : 9 * 60; onChange([...value, [a, Math.min(a + 180, 24 * 60 - 15)]]) }
  return (
    <div className="col" style={{ gap: 8 }}>
      {value.map((w, i) => (
        <div key={i} className="row hours-row">
          <TimeInput value={w[0]} onChange={(v) => set(i, 0, v)} label="From" /><span className="muted">to</span><TimeInput value={w[1]} onChange={(v) => set(i, 1, v)} label="To" />
          <button type="button" className="iconbtn" aria-label="Remove these hours" onClick={() => onChange(value.filter((_, k) => k !== i))}><Icon n="x" size={16} /></button>
          {w[1] <= w[0] && <span className="xs" style={{ color: 'var(--bad)' }}>Ends before it starts</span>}
        </div>
      ))}
      <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={add}><Icon n="plus" size={16} />{value.length ? 'Add a second set of hours' : 'Add hours'}</button>
    </div>
  )
}
const valid = (wins) => wins.every(([a, b]) => b > a)

// ════════════ Change the hours for ONE date (the thing you do every day) ════════════
export function DayHoursDrawer({ staffId, date, onClose, onSaved, onCover }) {
  const { staffById, notify, user } = useApp()
  const [av] = useApi(`/availability/${staffId}`, [staffId])
  const [wins, setWins] = useState(null), [off, setOff] = useState(false), [busy, setBusy] = useState(false)
  const mine = av?.overrides.filter((o) => o.date === date) || []
  const weekly = av?.weekly.filter((w) => w.dow === dow(date)).map((w) => [w.start_min, w.end_min]) || []
  useEffect(() => {
    if (!av) return
    if (mine.length) { setOff(mine.some((o) => o.closed)); setWins(mine.filter((o) => !o.closed).map((o) => [o.start_min, o.end_min])) } else { setOff(!weekly.length); setWins(weekly) }
  }, [av, date]) // eslint-disable-line
  const who = staffId === user.staffId ? 'your' : `${first(staffById[staffId]?.name || '')}'s`
  const save = async (body, msg) => {
    setBusy(true)
    try {
      const r = await api(`/availability/${staffId}/date`, { method: 'PUT', body: { date, by: user.name, ...body } })
      notify(r.outside?.length ? `${msg}. Heads up: ${r.outside.length} booking${r.outside.length > 1 ? 's' : ''} that day now sit${r.outside.length > 1 ? '' : 's'} outside these hours (still booked).` : msg)
      onSaved?.(); onClose()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  return (
    <Drawer title={`Hours · ${fmtDay(date)}`} onClose={onClose}
      footer={<button className="btn block" disabled={busy || !wins || (!off && (!wins.length || !valid(wins)))} onClick={() => save(off ? { closed: true } : { windows: wins }, off ? `${fmtDay(date)} marked off` : `Hours for ${fmtDay(date)} saved`)}>Save for this day only</button>}>
      {!wins ? <Empty>Loading…</Empty> : (
        <div className="col gap16">
          <div className="note">This changes {who} hours for <b>{fmtDayLong(date)}</b> only. Your usual {dayLong(date)} hours ({hoursText(weekly)}) stay the same.</div>
          <div className="card pad row between"><div><div className="b">Take the day off</div><div className="sm muted">Nobody can book {who === 'your' ? 'you' : first(staffById[staffId].name)} this day</div></div><Switch on={off} onChange={(v) => { setOff(v); if (!v && !wins.length) setWins(weekly.length ? weekly : [[9 * 60, 17 * 60]]) }} label="Day off" /></div>
          {!off && <div className="card pad col"><div className="b">Open for booking</div><HoursEditor value={wins} onChange={setWins} /></div>}
          {mine.length > 0 && <button className="btn secondary" disabled={busy} onClick={() => save({ reset: true }, `Back to the usual ${dayLong(date)} hours`)}><Icon n="repeat" size={16} />Go back to usual {dayLong(date)} hours</button>}
          {onCover && <button className="btn secondary" onClick={onCover}><Icon n="users" size={16} />Out sick? Move this day to someone else</button>}
        </div>
      )}
    </Drawer>
  )
}

// ════════════ Blocked time (a personal appointment, lunch, travel…) ════════════
export function BlockDrawer({ preset, edit, onClose, onDone }) {
  const { boot, user, notify } = useApp()
  const isMgr = user.role === 'manager'
  const k = edit || {}
  const [title, setTitle] = useState(k.title || '')
  const [staffId, setStaff] = useState(k.staff_id || preset?.staffId || user.staffId || boot.staff[0].id)
  const [date, setDate] = useState(k.date || preset?.date || boot.today)
  const [start, setStart] = useState(k.start_min ?? preset?.start ?? 12 * 60)
  const [end, setEnd] = useState(k.end_min ?? preset?.end ?? (preset?.start ?? 12 * 60) + 60)
  const [allDay, setAllDay] = useState(false)
  const [repeat, setRepeat] = useState('none'), [until, setUntil] = useState('')
  const [notes, setNotes] = useState(k.notes || '')
  const [conflict, setConflict] = useState(null), [busy, setBusy] = useState(false)
  const save = async (force) => {
    setBusy(true)
    try {
      const body = { staffId, date, start: allDay ? 0 : start, end: allDay ? 1440 : end, title, notes, force, by: user.name }
      const r = edit ? await api(`/blocks/${edit.id}`, { method: 'PATCH', body }) : await api('/blocks', { body: { ...body, repeat: repeat === 'none' ? undefined : repeat, until: until || undefined } })
      if (r.conflict) return setConflict(r.conflict)
      notify(edit ? 'Blocked time updated' : `Blocked ${allDay ? 'all day' : `${fmtTime(start)}–${fmtTime(end)}`}${r.ids?.length > 1 ? ` · ${r.ids.length} days` : ''}`); onDone()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  const remove = async (scope) => { await api(`/blocks/${edit.id}${scope ? '?scope=following' : ''}`, { method: 'DELETE' }); notify('Blocked time removed'); onDone() }
  return (
    <Drawer title={edit ? 'Blocked time' : 'Block time'} onClose={onClose}
      footer={conflict
        ? <><button className="btn secondary grow" onClick={() => setConflict(null)}>Go back</button><button className="btn grow" disabled={busy} onClick={() => save(true)}>Block anyway</button></>
        : <button className="btn block" disabled={busy || (!allDay && end <= start)} onClick={() => save(false)}>{edit ? 'Save' : 'Block this time'}</button>}>
      {conflict ? (
        <div className="col gap16">
          <div className="note warn"><b>{conflict.length} booking{conflict.length > 1 ? 's are' : ' is'} already in this time.</b> Blocking won't cancel {conflict.length > 1 ? 'them' : 'it'}; it just stops new bookings. Move or cancel {conflict.length > 1 ? 'them' : 'it'} from the calendar.</div>
          <div className="card list">{conflict.slice(0, 12).map((c) => <div key={c.id + c.date} className="item"><div className="grow"><div className="b sm">{c.who}</div><div className="xs muted">{fmtDay(c.date)} · {fmtTime(c.start_min)}</div></div></div>)}</div>
        </div>
      ) : (
        <div className="col gap16">
          <div className="field"><label htmlFor="bt">What is it?</label><input id="bt" className="input" placeholder="Personal appointment" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="row wrap gap4">{['Personal appointment', 'Lunch', 'Meeting', 'Travel', 'Out of office'].map((x) => <button key={x} type="button" className={`pill sm ${title === x ? 'on' : ''}`} onClick={() => setTitle(x)}>{x}</button>)}</div>
          </div>
          {isMgr && boot.staff.length > 1 && <div className="field"><label htmlFor="bs">Whose calendar</label><select id="bs" className="input" value={staffId} onChange={(e) => setStaff(e.target.value)}>{boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
          <div className="field"><label htmlFor="bd">Date</label><input id="bd" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
          <div className="row between"><span className="b">All day</span><Switch on={allDay} onChange={setAllDay} label="All day" /></div>
          {!allDay && <div className="row hours-row"><TimeInput value={start} onChange={(v) => { setEnd(Math.min(1440, v + Math.max(15, end - start))); setStart(v) }} label="From" /><span className="muted">to</span><TimeInput value={end} onChange={setEnd} label="To" />{end <= start && <span className="xs" style={{ color: 'var(--bad)' }}>Ends before it starts</span>}</div>}
          {!edit && (
            <div className="field"><label>Repeat</label>
              <div className="seg">{[['none', 'Just once'], ['daily', 'Every day'], ['weekly', `Every ${dayShort(date)}`]].map(([v, l]) => <button key={v} type="button" className={repeat === v ? 'on' : ''} onClick={() => setRepeat(v)}>{l}</button>)}</div>
              {repeat !== 'none' && <div className="row"><span className="sm muted">until</span><input type="date" className="input" style={{ width: 'auto' }} min={addDays(date, 1)} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Repeat until" />{!until && <span className="xs muted">{repeat === 'weekly' ? '12 weeks if left empty' : 'pick an end date'}</span>}</div>}
            </div>
          )}
          <div className="field"><label htmlFor="bn">Note <span className="faint">(only staff see this)</span></label><textarea id="bn" className="input" rows={2} style={{ minHeight: 64 }} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {edit && <div className="row wrap"><button className="btn danger grow" onClick={() => remove(false)}><Icon n="trash" size={16} />Remove{edit.series_id ? ' this one' : ''}</button>{edit.series_id && <button className="btn danger grow" onClick={() => remove(true)}>Remove this and following</button>}</div>}
        </div>
      )}
    </Drawer>
  )
}

// ════════════ Hours page: this week at a glance, usual weekly hours, blocked time, calendar sync ════════════
export function AvailabilityPage() {
  const { boot, user, notify, t } = useApp()
  const isMgr = user.role === 'manager'
  const [staffId, setStaff] = useState(user.staffId || boot.staff[0].id)
  const [av, reload] = useApi(`/availability/${staffId}`, [staffId])
  const [blocks, reloadBlocks] = useApi(`/blocks?staff=${staffId}&from=${boot.today}&to=${addDays(boot.today, 60)}`, [staffId])
  const [week, setWeek] = useState(null), [dirty, setDirty] = useState(false)
  const [day, setDay] = useState(null), [block, setBlock] = useState(null)
  useEffect(() => { if (!av) return; const w = {}; for (let d = 0; d < 7; d++) w[d] = av.weekly.filter((x) => x.dow === d).map((x) => [x.start_min, x.end_min]); setWeek(w); setDirty(false) }, [av])
  const setDayWins = (d, wins) => { setWeek({ ...week, [d]: wins }); setDirty(true) }
  const copyTo = (d, days) => { const w = { ...week }; for (const x of days) w[x] = week[d].map((p) => [...p]); setWeek(w); setDirty(true) }
  const ok = week && Object.values(week).every(valid)
  const save = async () => { try { await api(`/availability/${staffId}/weekly`, { method: 'PUT', body: { days: week, by: user.name } }); notify('Weekly hours saved'); reload() } catch (e) { notify(e.message, 'err') } }
  const effective = (d) => { const o = av.overrides.filter((x) => x.date === d); if (o.length) return { changed: true, wins: o.filter((x) => !x.closed).map((x) => [x.start_min, x.end_min]) }; return { changed: false, wins: av.weekly.filter((x) => x.dow === dow(d)).map((x) => [x.start_min, x.end_min]) } }
  const me = staffId === user.staffId
  return (
    <>
      <div className="s-head"><h2 className="grow">Hours</h2>
        {isMgr && boot.staff.length > 1 && <select className="input" style={{ width: 'auto', height: 40 }} value={staffId} onChange={(e) => setStaff(e.target.value)} aria-label="Team member">{boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <button className="btn sm" onClick={() => setBlock({ staffId, date: boot.today })}><Icon n="block" size={16} />Block time</button>
      </div>
      <div className="s-page"><div className="s-page-in col gap24">
        {!av || !week ? <Empty>Loading…</Empty> : <>
          <section className="col">
            <div><h3>The next two weeks</h3><p className="sm muted" style={{ margin: '2px 0 0' }}>Tap a day to change just that day: shorter hours, extra hours, or off.</p></div>
            <div className="daygrid">
              {Array.from({ length: 14 }, (_, i) => addDays(boot.today, i)).map((d) => {
                const e = effective(d), n = (blocks || []).filter((b) => b.date === d).length
                return (
                  <button key={d} className={`daycard ${e.wins.length ? '' : 'off'} ${e.changed ? 'changed' : ''}`} onClick={() => setDay(d)}>
                    <span className="d1">{d === boot.today ? 'Today' : dayShort(d)} <b>{toDate(d).getDate()}</b></span>
                    <span className="d2">{hoursText(e.wins)}</span>
                    {(e.changed || n > 0) && <span className="d3">{[e.changed && 'changed', n > 0 && `${n} blocked`].filter(Boolean).join(' · ')}</span>}
                  </button>
                )
              })}
            </div>
          </section>

          <section className="col">
            <div className="row between wrap"><div><h3>Usual weekly hours</h3><p className="sm muted" style={{ margin: '2px 0 0' }}>When {me ? 'you\'re' : 'they\'re'} normally open for booking. {cap1(t.clients)} only see open times inside these hours.</p></div>
              <button className="btn sm" disabled={!dirty || !ok} onClick={save}>Save weekly hours</button></div>
            <div className="card list">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <div key={d} className="item week-row">
                  <div className="week-day"><Switch on={week[d].length > 0} onChange={(v) => setDayWins(d, v ? [[9 * 60, 17 * 60]] : [])} label={`${DAYS[d]} open`} /><span className="b">{DAYS[d]}</span></div>
                  <div className="grow">{week[d].length ? <HoursEditor value={week[d]} onChange={(w) => setDayWins(d, w)} /> : <span className="muted sm">Off</span>}</div>
                  {week[d].length > 0 && <button className="btn ghost sm" title="Copy these hours to Monday–Friday" onClick={() => copyTo(d, [1, 2, 3, 4, 5])}>Copy to weekdays</button>}
                </div>
              ))}
            </div>
            {dirty && <div className="row"><button className="btn" disabled={!ok} onClick={save}>Save weekly hours</button><button className="btn ghost" onClick={reload}>Undo changes</button></div>}
          </section>

          <section className="col">
            <div className="row between"><h3>Blocked time</h3><button className="btn secondary sm" onClick={() => setBlock({ staffId, date: boot.today })}><Icon n="plus" size={16} />Block time</button></div>
            {blocks?.length ? (
              <div className="card list">{blocks.slice(0, 30).map((b) => (
                <button key={b.id} className="item" onClick={() => setBlock({ edit: b })}>
                  <Icon n="block" /><div className="grow"><div className="b">{b.title}</div><div className="sm muted">{fmtDay(b.date)} · {b.start_min === 0 && b.end_min === 1440 ? 'All day' : `${fmtTime(b.start_min)} – ${fmtTime(b.end_min)}`}{b.series_id ? ' · repeats' : ''}</div></div><Icon n="chev" size={16} />
                </button>
              ))}</div>
            ) : <Empty>Nothing blocked. Use this for personal appointments, lunch, or travel: anything that should stop bookings.</Empty>}
          </section>

          <CalendarSync staffId={staffId} />
        </>}
      </div></div>
      {day && <DayHoursDrawer staffId={staffId} date={day} onClose={() => setDay(null)} onSaved={reload} />}
      {block && <BlockDrawer preset={block} edit={block.edit} onClose={() => setBlock(null)} onDone={() => { setBlock(null); reloadBlocks() }} />}
    </>
  )
}
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// Put this schedule on your own calendar
export function CalendarSync({ staffId }) {
  const { notify, demo, origin } = useApp()
  const [cs, reload] = useApi(`/calendar-sync?staff=${staffId}`, [staffId])
  const [busy, setBusy] = useState(false)
  if (!cs) return null
  const url = origin + cs.feedPath
  const act = async (path, msg) => { setBusy(true); try { const r = await api(path, { body: { staff: staffId } }); if (r.url) { location.href = r.url; return } if (r.error) notify(r.error, 'err'); else if (msg) notify(msg); reload() } catch (e) { notify(e.message, 'err') } finally { setBusy(false) } }
  return (
    <section className="col">
      <div><h3>Your calendar</h3><p className="sm muted" style={{ margin: '2px 0 0' }}>See everything here on the calendar you already use.</p></div>
      <div className="card pad col gap16">
        <div className="col" style={{ gap: 6 }}>
          <div className="row"><Icon n="cal" /><div className="grow"><div className="b">Google Calendar, two-way</div><div className="sm muted">Bookings and blocked time appear on your Google Calendar. Your personal Google events block booking here.</div></div></div>
          {cs.connected ? (
            <>
              <div className={`note ${cs.error ? 'bad' : 'good'}`}>{cs.error ? <>Connected to {cs.email}, but the last sync had a problem: {cs.error}</> : <>Connected to <b>{cs.email || 'Google'}</b>{cs.syncedAt ? ` · last synced ${fmtStamp(cs.syncedAt)}` : ''}</>}</div>
              <div className="row"><button className="btn secondary sm" disabled={busy} onClick={() => act('/calendar-sync/google/now', 'Synced')}>Sync now</button><button className="btn ghost sm" disabled={busy} onClick={() => act('/calendar-sync/google/disconnect', 'Google Calendar disconnected')}>Disconnect</button></div>
            </>
          ) : cs.googleAvailable ? <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => act('/calendar-sync/google/start')}>Connect Google Calendar</button>
            : <div className="note">{demo ? 'Google sign-in is turned off in the demo.' : 'Not switched on yet. Google sign-in needs a one-time setup on the server (a Google client ID and secret). Steps are in DEPLOY.md. Until then, use the calendar link below.'}</div>}
        </div>
        <div className="col" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
          <div className="row"><Icon n="link" /><div className="grow"><div className="b">Calendar link, one-way</div><div className="sm muted">Works today with Google, Apple and Outlook. Your calendar app checks this link and shows your schedule (it refreshes on the calendar app's own timing, often every few hours).</div></div></div>
          <div className="row"><input className="input" readOnly value={url} aria-label="Calendar link" onFocus={(e) => e.target.select()} /><button className="btn secondary" onClick={async () => notify((await copyText(url)) ? 'Link copied' : 'Select the link and copy it')}><Icon n="copy" size={16} />Copy</button></div>
          <div className="xs muted">Google Calendar: Other calendars → + → From URL → paste. iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar. Keep this link private: anyone with it can see this schedule.</div>
          <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => act('/calendar-sync/new-link', 'New link made. The old one no longer works.')}>Make a new link</button>
        </div>
      </div>
    </section>
  )
}

// ════════════ Move one person's whole day to someone else (manager only) ════════════
export function CoverDayDrawer({ staffId, date, onClose, onDone }) {
  const { boot, staffById, notify, user, t, sent, canNotify } = useApp()
  const others = boot.staff.filter((s) => s.id !== staffId && s.bookable !== 0)
  const [to, setTo] = useState(others[0]?.id || null)
  const [override, setOverride] = useState(false), [dayOff, setDayOff] = useState(true)
  const [prev, setPrev] = useState(null), [busy, setBusy] = useState(false)
  const from = staffById[staffId]
  useEffect(() => { if (!to) return; setPrev(null); api('/lessons/reassign', { body: { from: staffId, to, date, override, preview: true } }).then(setPrev).catch((e) => notify(e.message, 'err')) }, [to, override]) // eslint-disable-line
  const go = async () => {
    setBusy(true)
    try {
      const r = await api('/lessons/reassign', { body: { from: staffId, to, date, override, dayOff, by: user.name } })
      notify(`Moved ${r.moved} of ${r.total} to ${first(staffById[to].name)}${r.moved ? sent : ''}${r.moved && !canNotify ? '. Text the families from each lesson if you want them to know.' : ''}`); onDone()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  const label = { ok: 'Fits', busy: 'Already booked then', outside: 'Outside their hours' }
  const n = prev?.items.filter((x) => x.moves).length || 0
  return (
    <Drawer title={`Cover ${first(from.name)}'s day`} onClose={onClose}
      footer={<button className="btn block" disabled={busy || !prev || !n} onClick={go}>{prev ? (n ? `Move ${n} to ${first(staffById[to].name)}` : 'Nothing can move with these settings') : 'Checking…'}</button>}>
      <div className="col gap16">
        <div className="note">{fmtDayLong(date)}. Everything on {first(from.name)}'s schedule moves to the person you pick. Prices switch to their rate if it's different.</div>
        <div className="field"><label>Who's covering?</label>
          <div className="pills">{others.map((s) => <button key={s.id} className={`pill ${to === s.id ? 'on' : ''}`} onClick={() => setTo(s.id)}>{s.name}</button>)}</div>
        </div>
        {!prev ? <Empty>Checking their schedule…</Empty> : prev.items.length ? (
          <div className="card list">{prev.items.map((x) => (
            <div key={x.kind + x.id} className="item">
              <div className="grow"><div className="b sm">{fmtTime(x.start)} · {x.who || cap1(t.lesson)}</div><div className="xs muted">{x.duration} min</div></div>
              <span className={`badge ${x.moves ? 'good' : x.status === 'busy' ? 'bad' : 'warn'}`}>{x.moves ? (x.status === 'outside' ? 'Moves (outside hours)' : 'Moves') : label[x.status]}</span>
            </div>
          ))}</div>
        ) : <Empty>{first(from.name)} has nothing booked this day.</Empty>}
        <div className="row between"><div><div className="b">Book over their hours</div><div className="sm muted">Moves lessons even if they're outside {first(staffById[to]?.name || '')}'s set hours</div></div><Switch on={override} onChange={setOverride} label="Book over their hours" /></div>
        <div className="row between"><div><div className="b">Mark {first(from.name)} off this day</div><div className="sm muted">So nobody can book them</div></div><Switch on={dayOff} onChange={setDayOff} label="Mark off" /></div>
        {prev?.items.some((x) => !x.moves) && <div className="note warn">Anything that doesn't fit stays with {first(from.name)}. Move those one at a time from the calendar, or cancel them.</div>}
      </div>
    </Drawer>
  )
}
