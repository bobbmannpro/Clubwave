import { useRef, useState } from 'react'
import { useApp, useApi, api, Icon, Drawer, Empty, first, fmtDay, fmtTime, addDays } from '../ui/kit.jsx'

// Internal maintenance requests (staff → maintenance) and the landscaping schedule.
export const DEPARTMENTS = ['Aquatics', 'Fitness', 'Group Exercise', 'Tennis & Pickleball', 'Mind/Body', 'Kids & Camp', 'Martial Arts', 'Spa', 'Front Desk & Membership', 'Hotel', 'Events', 'Café', 'Administration']
export const LOCATIONS = ['Fitness Center', 'Fitness Center Pool', 'Hotel Pool', 'Pool deck', 'Locker rooms & showers', 'Aerobics Center', 'Tennis & pickleball courts', 'Outdoor class turf space', 'Track', 'Lawn & grounds', 'Trails', 'Parking lot', 'Hotel', 'Spa', 'Café', 'Offices', 'Other']
export const CATEGORIES = ['Plumbing', 'Electrical & lights', 'HVAC & water temperature', 'Pool & aquatic equipment', 'Fitness equipment', 'Doors & locks', 'Cleaning & spills', 'Event setup', 'Landscaping & grounds', 'Safety hazard', 'Other']
const IMPORTANCE = { low: 'Low', medium: 'Medium', high: 'High', immediate: 'Immediate' }
const IMPORTANCE_HINT = { low: 'Whenever there’s time', medium: 'Within a few days', high: 'Today or tomorrow', immediate: 'Right now: safety risk or an area can’t be used' }
const STATUS = { open: 'Open', in_progress: 'In progress', done: 'Done' }
const ASSIGNEES = ['Maintenance', 'Housekeeping', 'Landscaping', 'IT', 'Pool service vendor']
const IMPACTS = ['Area closed', 'Loud equipment', 'Stay off the grass', 'Path detour', 'Chemicals', 'Parking affected', 'Trucks on paths']
const TIMES = Array.from({ length: 64 }, (_, i) => 5 * 60 + i * 15) // 5:00 AM – 8:45 PM

export const ago = (iso) => {
  if (!iso) return ''
  const m = Math.max(0, (Date.now() - new Date(iso + 'Z').getTime()) / 60000)
  return m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}
const dayLabel = (d, today) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : fmtDay(d))
// "Today 1:30 PM" + how urgent the deadline is
const needed = (nb, today, done) => {
  if (!nb) return null
  const [d, t] = nb.split('T'), mins = t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null
  const left = (new Date(t ? nb : d + 'T23:59').getTime() - Date.now()) / 36e5
  return { text: `${dayLabel(d, today)}${mins != null ? ` ${fmtTime(mins)}` : ''}`, late: !done && left < 0, soon: !done && left >= 0 && left < 3 }
}
const timeRange = (s, e) => (s == null ? 'All day' : `${fmtTime(s)}${e != null ? ` – ${fmtTime(e)}` : ''}`)

const shrink = (file) => new Promise((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(file)
  img.onload = () => {
    const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url)
    ok(c.toDataURL('image/jpeg', 0.8))
  }
  img.onerror = () => no(new Error("Couldn't read that photo"))
  img.src = url
})

export const ImportanceBadge = ({ p }) => <span className={`badge imp-${p}`}>{IMPORTANCE[p] || p}</span>
export const StatusBadge = ({ s }) => <span className={`badge ${s === 'done' ? 'good' : s === 'in_progress' ? 'blue' : ''}`}>{STATUS[s]}</span>
const NeededBadge = ({ n }) => n && <span className={`badge ${n.late ? 'bad' : n.soon ? 'warn' : ''}`}><Icon n="clock" size={12} /> {n.late ? 'Overdue · ' : 'By '}{n.text}</span>

// ════════════ New request form ════════════
function RequestForm({ onDone, onCancel }) {
  const { user, boot, notify } = useApp()
  const [f, setF] = useState({ title: '', details: '', department: 'Aquatics', location: 'Fitness Center Pool', spot: '', category: 'Pool & aquatic equipment', priority: 'medium' })
  const [hasDue, setHasDue] = useState(false)
  const [due, setDue] = useState({ date: boot.today, time: '' })
  const [photo, setPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const pickPhoto = async (e) => { const file = e.target.files?.[0]; if (!file) return; try { setPhoto(await shrink(file)) } catch (x) { notify(x.message, 'err') } e.target.value = '' }
  const neededBy = hasDue && due.date ? (due.time !== '' ? `${due.date}T${String(Math.floor(due.time / 60)).padStart(2, '0')}:${String(due.time % 60).padStart(2, '0')}` : due.date) : null
  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const r = await api('/maintenance', { body: { ...f, neededBy, photo, by: user.name } })
      notify(`Request #${r.id} sent to maintenance${r.priority === 'immediate' ? ' as IMMEDIATE' : ''}`)
      onDone?.(r)
    } catch (x) { notify(x.message, 'err') } finally { setBusy(false) }
  }
  return (
    <form className="col gap16" onSubmit={submit}>
      <div className="field"><label htmlFor="mr-t">What needs to be done?</label><input id="mr-t" className="input" placeholder="e.g. Replace frayed lane line in lane 3" value={f.title} onChange={set('title')} maxLength={120} /></div>
      <div className="field"><label>Importance</label>
        <div className="imp-pick">{Object.entries(IMPORTANCE).map(([k, v]) => <button type="button" key={k} className={`imp-${k} ${f.priority === k ? 'on' : ''}`} onClick={() => setF({ ...f, priority: k })} aria-pressed={f.priority === k}>{v}</button>)}</div>
        <span className={`xs ${f.priority === 'immediate' ? '' : 'muted'}`} style={f.priority === 'immediate' ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>{IMPORTANCE_HINT[f.priority]}{f.priority === 'immediate' ? '. Also call the maintenance line; keep the area blocked off until it’s fixed.' : ''}</span>
      </div>
      <div className="row wrap gap16">
        <div className="field grow" style={{ minWidth: 180 }}><label htmlFor="mr-dp">Your department</label><select id="mr-dp" className="input" value={f.department} onChange={set('department')}>{DEPARTMENTS.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="field grow" style={{ minWidth: 180 }}><label htmlFor="mr-c">Type of work</label><select id="mr-c" className="input" value={f.category} onChange={set('category')}>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select></div>
      </div>
      <div className="row wrap gap16">
        <div className="field grow" style={{ minWidth: 180 }}><label htmlFor="mr-l">Location</label><select id="mr-l" className="input" value={f.location} onChange={set('location')}>{LOCATIONS.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="field grow" style={{ minWidth: 180 }}><label htmlFor="mr-s">Exact spot <span className="muted">(optional)</span></label><input id="mr-s" className="input" placeholder="Lane 3, deep end" value={f.spot} onChange={set('spot')} /></div>
      </div>
      <div className="card pad col" style={{ gap: 10 }}>
        <label className="row sm b" style={{ cursor: 'pointer' }}><input type="checkbox" checked={hasDue} onChange={(e) => setHasDue(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />Needed by a specific time</label>
        {hasDue && (
          <div className="row wrap gap16">
            <div className="field"><label htmlFor="mr-dd">Date</label><input id="mr-dd" type="date" className="input" min={boot.today} value={due.date} onChange={(e) => setDue({ ...due, date: e.target.value })} /></div>
            <div className="field"><label htmlFor="mr-dt">Time</label><select id="mr-dt" className="input" value={due.time} onChange={(e) => setDue({ ...due, time: e.target.value === '' ? '' : Number(e.target.value) })}><option value="">Any time that day</option>{TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
          </div>
        )}
      </div>
      <div className="field"><label htmlFor="mr-d">Details <span className="muted">(optional)</span></label><textarea id="mr-d" className="input" rows={3} placeholder="What's wrong or what you need, anything already done (coned off, sign up)" value={f.details} onChange={set('details')} /></div>
      <div className="field"><label>Photo <span className="muted">(optional)</span></label>
        {photo ? <div className="mt-photo"><img src={photo} alt="Attached" /><button type="button" className="btn secondary sm" onClick={() => setPhoto(null)}>Remove photo</button></div>
          : <button type="button" className="btn secondary" style={{ alignSelf: 'flex-start' }} onClick={() => fileRef.current.click()}><Icon n="camera" size={18} />Take or add a photo</button>}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} />
      </div>
      <div className="row">
        {onCancel && <button type="button" className="btn secondary grow" onClick={onCancel}>Cancel</button>}
        <button className="btn grow" type="submit" disabled={busy || f.title.trim().length < 4}>{busy ? 'Sending…' : 'Send request'}</button>
      </div>
    </form>
  )
}

// ════════════ Maintenance section: Requests | Landscaping ════════════
export function MaintenancePage({ initialTab = 'requests' }) {
  const [view, setView] = useState(initialTab)
  return (
    <>
      <div className="s-head">
        <h2 className="grow">Maintenance</h2>
        <div className="seg"><button className={view === 'requests' ? 'on' : ''} onClick={() => setView('requests')}>Requests</button><button className={view === 'landscaping' ? 'on' : ''} onClick={() => setView('landscaping')}>Landscaping</button></div>
      </div>
      {view === 'requests' ? <Requests /> : <Landscaping />}
    </>
  )
}

function Requests() {
  const { boot } = useApp()
  const [tab, setTab] = useState('active')
  const [data, reload] = useApi('/maintenance?status=all')
  const [open, setOpen] = useState(null)
  const [creating, setCreating] = useState(false)
  const rows = (data?.rows || []).filter((r) => tab === 'all' || (tab === 'active' ? r.status !== 'done' : r.status === tab))
  const c = data?.counts || {}
  return (
    <div className="s-page"><div className="s-page-in col gap16">
      <div className="row between wrap">
        <div className="pills">
          {[['active', `Active · ${(c.open || 0) + (c.in_progress || 0)}`], ['open', `Open · ${c.open || 0}`], ['in_progress', `In progress · ${c.in_progress || 0}`], ['done', `Done · ${c.done || 0}`], ['all', 'All']].map(([k, v]) => <button key={k} className={`pill ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{v}</button>)}
        </div>
        <button className="btn sm" onClick={() => setCreating(true)}><Icon n="plus" size={16} />New request</button>
      </div>
      {c.immediate > 0 && <div className="note bad row"><Icon n="alert" size={18} /><span><b>{c.immediate} immediate</b> {c.immediate === 1 ? 'request is' : 'requests are'} still open.</span></div>}
      {!data ? <Empty>Loading…</Empty> : rows.length === 0 ? <Empty>Nothing here.</Empty> : (
        <div className="card list">
          {rows.map((r) => {
            const n = needed(r.needed_by, boot.today, r.status === 'done')
            return (
              <button key={r.id} className={`item mt-row edge-${r.status === 'done' ? 'done' : r.priority}`} onClick={() => setOpen(r.id)}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row gap4 wrap"><span className="b">{r.title}</span>{r.has_photo ? <Icon n="camera" size={15} /> : null}</div>
                  <div className="sm muted ellip">{r.location}{r.spot ? ` · ${r.spot}` : ''} · {r.department || '—'} · {first(r.reported_by)} · {ago(r.created_at)}</div>
                  <div className="row gap4 wrap" style={{ marginTop: 6 }}><ImportanceBadge p={r.priority} /><StatusBadge s={r.status} /><NeededBadge n={n} />{r.assigned_to && <span className="badge">→ {r.assigned_to}</span>}</div>
                </div>
                <Icon n="chev" />
              </button>
            )
          })}
        </div>
      )}
      {open && <RequestDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {creating && <Drawer title="New maintenance request" onClose={() => setCreating(false)}><RequestForm onCancel={() => setCreating(false)} onDone={() => { setCreating(false); reload() }} /></Drawer>}
    </div></div>
  )
}

function RequestDrawer({ id, onClose, onChanged }) {
  const { user, boot, notify } = useApp()
  const [m, reload] = useApi(`/maintenance/${id}`, [id])
  const [note, setNote] = useState('')
  const [big, setBig] = useState(false)
  if (!m) return <Drawer title="Request" onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const patch = async (body, msg) => { try { await api(`/maintenance/${id}`, { method: 'PATCH', body: { ...body, by: user.name } }); setNote(''); notify(msg); reload(); onChanged() } catch (e) { notify(e.message, 'err') } }
  const n = needed(m.needed_by, boot.today, m.status === 'done')
  const [dd, dt] = (m.needed_by || '').split('T')
  return (
    <Drawer title={`Request #${m.id}`} onClose={onClose}
      footer={m.status === 'done'
        ? <button className="btn secondary block" onClick={() => patch({ status: 'open' }, 'Reopened')}>Reopen</button>
        : <>{m.status === 'open' && <button className="btn secondary grow" onClick={() => patch({ status: 'in_progress' }, 'Marked in progress')}>Start work</button>}<button className="btn grow" onClick={() => patch({ status: 'done', note: note.trim() || undefined }, 'Marked done')}><Icon n="check" size={18} />Mark done</button></>}>
      <div className="col gap16">
        <div>
          <h3 style={{ margin: '0 0 6px' }}>{m.title}</h3>
          <div className="row gap4 wrap"><ImportanceBadge p={m.priority} /><StatusBadge s={m.status} /><NeededBadge n={n} /><span className="badge">{m.category}</span></div>
        </div>
        <div className="card list">
          <div className="item"><Icon n="pin" /><div className="grow"><div className="b">{m.location}</div>{m.spot && <div className="sm muted">{m.spot}</div>}</div></div>
          <div className="item"><Icon n="user" /><div className="grow"><div className="b">{m.reported_by}</div><div className="sm muted">{m.department || 'No department'} · {ago(m.created_at)}</div></div></div>
        </div>
        {m.details && <p style={{ margin: 0 }}>{m.details}</p>}
        {m.photo && <button className="mt-photo" onClick={() => setBig(!big)} aria-label="Enlarge photo"><img src={m.photo} alt="Attached to request" style={big ? { maxHeight: 'none' } : undefined} /></button>}
        <div className="field"><label>Importance</label>
          <div className="imp-pick">{Object.entries(IMPORTANCE).map(([k, v]) => <button key={k} className={`imp-${k} ${m.priority === k ? 'on' : ''}`} onClick={() => patch({ priority: k }, `Importance: ${v}`)}>{v}</button>)}</div></div>
        <div className="row wrap gap16">
          <div className="field grow" style={{ minWidth: 160 }}><label htmlFor="md-a">Assigned to</label>
            <select id="md-a" className="input" value={m.assigned_to || ''} onChange={(e) => patch({ assignedTo: e.target.value }, e.target.value ? `Assigned to ${e.target.value}` : 'Unassigned')}>
              <option value="">Unassigned</option>{[...ASSIGNEES, ...boot.staff.map((s) => s.name)].map((a) => <option key={a}>{a}</option>)}
            </select></div>
          <div className="field"><label htmlFor="md-d">Needed by</label>
            <div className="row" style={{ gap: 6 }}>
              <input id="md-d" type="date" className="input" style={{ width: 'auto' }} value={dd || ''} onChange={(e) => patch({ neededBy: e.target.value ? (dt ? `${e.target.value}T${dt}` : e.target.value) : '' }, 'Needed-by date updated')} />
              {dd && <select className="input" style={{ width: 'auto' }} aria-label="Needed by time" value={dt ? +dt.slice(0, 2) * 60 + +dt.slice(3, 5) : ''} onChange={(e) => { const v = e.target.value; patch({ neededBy: v === '' ? dd : `${dd}T${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}` }, 'Needed-by time updated') }}><option value="">Any time</option>{TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</select>}
            </div></div>
        </div>
        <div className="field"><label htmlFor="md-n">Add a note</label>
          <textarea id="md-n" className="input" rows={2} placeholder={m.status === 'done' ? 'Anything else?' : "What's been done, parts ordered, when it'll be finished…"} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn secondary sm" style={{ alignSelf: 'flex-start' }} disabled={!note.trim()} onClick={() => patch({ note: note.trim() }, 'Note added')}>Add note</button>
        </div>
        <div className="section-title" style={{ margin: 0 }}>History</div>
        <div className="mt-hist">{[...m.history].reverse().map((h, i) => <div key={i}><span className="b sm">{h.text}</span><span className="xs muted">{first(h.by || '')} · {ago(h.at)}</span></div>)}</div>
      </div>
    </Drawer>
  )
}

// ════════════ Landscaping: out-of-the-ordinary work on the property ════════════
function Landscaping() {
  const { boot, user, notify } = useApp()
  const [list, reload] = useApi('/landscaping')
  const [adding, setAdding] = useState(false)
  const today = boot.today, weekEnd = addDays(today, 7)
  const active = (x, d) => x.date <= d && (x.end_date || x.date) >= d
  const groups = [
    ['Today', (list || []).filter((x) => active(x, today))],
    ['This week', (list || []).filter((x) => !active(x, today) && x.date > today && x.date <= weekEnd)],
    ['Later', (list || []).filter((x) => x.date > weekEnd)],
  ]
  const remove = async (x) => { await api(`/landscaping/${x.id}`, { method: 'DELETE' }); notify('Removed from the schedule'); reload() }
  return (
    <div className="s-page"><div className="s-page-in col gap16">
      <div className="row between wrap">
        <p className="muted sm" style={{ margin: 0, maxWidth: 520 }}>Work on the property that's different from a normal day (tree removal, aeration, trenching, spraying) so everyone can plan around it. Routine mowing doesn't need to go here.</p>
        <button className="btn sm" onClick={() => setAdding(true)}><Icon n="plus" size={16} />Post landscaping work</button>
      </div>
      {!list ? <Empty>Loading…</Empty> : groups.map(([label, items]) => (
        <div key={label} className="col" style={{ gap: 8 }}>
          <div className="section-title" style={{ margin: 0 }}>{label}</div>
          {items.length === 0 ? <div className="sm faint">{label === 'Today' ? 'Nothing unusual on the property today.' : 'Nothing scheduled.'}</div> : (
            <div className="card list">{items.map((x) => (
              <div key={x.id} className={`item ls-row ${label === 'Today' ? 'today' : ''}`} style={{ alignItems: 'flex-start' }}>
                <div className="ls-when"><div className="b sm">{x.end_date && x.end_date !== x.date ? `${dayLabel(x.date, today)} – ${fmtDay(x.end_date)}` : dayLabel(x.date, today)}</div><div className="xs muted">{timeRange(x.start_min, x.end_min)}</div></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="b">{x.title}</div>
                  <div className="sm muted"><Icon n="pin" size={13} /> {x.location}</div>
                  {x.impact && <div className="row gap4 wrap" style={{ marginTop: 6 }}>{x.impact.split(' · ').map((i) => <span key={i} className="badge warn">{i}</span>)}</div>}
                  {x.details && <div className="sm" style={{ marginTop: 6 }}>{x.details}</div>}
                  <div className="xs faint" style={{ marginTop: 4 }}>Posted by {x.posted_by}</div>
                </div>
                {(user.role === 'manager' || x.posted_by === user.name) && <button className="btn ghost sm" onClick={() => remove(x)}>Remove</button>}
              </div>
            ))}</div>
          )}
        </div>
      ))}
      {adding && <Drawer title="Post landscaping work" onClose={() => setAdding(false)}><LandscapeForm onCancel={() => setAdding(false)} onDone={() => { setAdding(false); reload() }} /></Drawer>}
    </div></div>
  )
}

function LandscapeForm({ onDone, onCancel }) {
  const { boot, user, notify } = useApp()
  const [f, setF] = useState({ title: '', location: 'Lawn & grounds', date: boot.today, endDate: '', startMin: 8 * 60, endMin: 12 * 60, allDay: false, details: '' })
  const [impact, setImpact] = useState([])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    try {
      await api('/landscaping', { body: { ...f, startMin: f.allDay ? null : Number(f.startMin), endMin: f.allDay ? null : Number(f.endMin), endDate: f.endDate || null, impact, by: user.name } })
      notify('Posted to the landscaping schedule'); onDone()
    } catch (x) { notify(x.message, 'err') }
  }
  return (
    <form className="col gap16" onSubmit={submit}>
      <div className="field"><label htmlFor="ls-t">What's happening?</label><input id="ls-t" className="input" placeholder="e.g. Tree removal next to the track" value={f.title} onChange={set('title')} /></div>
      <div className="field"><label htmlFor="ls-l">Where</label><select id="ls-l" className="input" value={f.location} onChange={set('location')}>{LOCATIONS.map((x) => <option key={x}>{x}</option>)}</select></div>
      <div className="row wrap gap16">
        <div className="field"><label htmlFor="ls-d">Date</label><input id="ls-d" type="date" className="input" min={boot.today} value={f.date} onChange={set('date')} /></div>
        <div className="field"><label htmlFor="ls-e">Through <span className="muted">(multi-day, optional)</span></label><input id="ls-e" type="date" className="input" min={f.date} value={f.endDate} onChange={set('endDate')} /></div>
      </div>
      <label className="row sm" style={{ cursor: 'pointer' }}><input type="checkbox" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />All day</label>
      {!f.allDay && (
        <div className="row wrap gap16">
          <div className="field"><label htmlFor="ls-s">From</label><select id="ls-s" className="input" value={f.startMin} onChange={set('startMin')}>{TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
          <div className="field"><label htmlFor="ls-u">Until</label><select id="ls-u" className="input" value={f.endMin} onChange={set('endMin')}>{TIMES.filter((m) => m > f.startMin).map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></div>
        </div>
      )}
      <div className="field"><label>What people should know</label>
        <div className="pills" style={{ flexWrap: 'wrap' }}>{IMPACTS.map((i) => { const on = impact.includes(i); return <button type="button" key={i} className={`pill ${on ? 'on' : ''}`} onClick={() => setImpact(on ? impact.filter((x) => x !== i) : [...impact, i])}>{i}</button> })}</div></div>
      <div className="field"><label htmlFor="ls-x">Details <span className="muted">(optional)</span></label><textarea id="ls-x" className="input" rows={3} placeholder="Equipment, crew, detours, anything classes or events should plan around" value={f.details} onChange={set('details')} /></div>
      <div className="row"><button type="button" className="btn secondary grow" onClick={onCancel}>Cancel</button><button className="btn grow" type="submit" disabled={f.title.trim().length < 4}>Post</button></div>
    </form>
  )
}

// Small banner for the staff calendar: landscaping work on the day you're looking at
export function LandscapingBanner({ date, onOpen }) {
  const [list] = useApi('/landscaping')
  const items = (list || []).filter((x) => x.date <= date && (x.end_date || x.date) >= date)
  if (!items.length) return null
  return (
    <button className="ls-banner" onClick={onOpen}>
      <Icon n="alert" size={16} />
      <span className="grow" style={{ textAlign: 'left' }}><b>Landscaping {items.length > 1 ? `(${items.length})` : ''}:</b> {items.map((x) => `${x.title} · ${x.location} · ${timeRange(x.start_min, x.end_min)}`).join('  |  ')}</span>
      <Icon n="chev" size={16} />
    </button>
  )
}
