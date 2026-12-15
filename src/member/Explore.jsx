import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Drawer, DateStrip, Weather, Empty, fmtDay, fmtDayLong, fmtTime, fmtRange, money, first } from '../ui/kit.jsx'

// "7 – 14" → [7, 14], "18+" → [18, 120]
const ageRange = (label) => { const m = String(label || '').match(/(\d+)\s*(?:–|-|to)\s*(\d+)/); if (m) return [+m[1], +m[2]]; const p = String(label || '').match(/(\d+)\s*\+/); return p ? [+p[1], 120] : [0, 120] }
const Back = ({ back, title }) => <div className="row" style={{ marginBottom: 16 }}><button className="iconbtn" onClick={back} aria-label="Back"><Icon n="back" /></button><h1>{title}</h1></div>

// ---------- Programs & events (classes and programs are one list) ----------
export function Programs({ back }) {
  const { boot } = useApp()
  const cats = ['All', ...new Set(boot.programs.map((p) => p.category))]
  const [cat, setCat] = useState('All')
  const [open, setOpen] = useState(null)
  const list = boot.programs.filter((p) => cat === 'All' || p.category === cat)
  return (
    <div>
      <Back back={back} title="Programs & events" />
      <div className="pills" style={{ marginBottom: 16 }}>{cats.map((c) => <button key={c} className={`pill ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="card list">
        {list.map((p) => (
          <button key={p.id} className="svc" onClick={() => setOpen(p.id)}>
            <div className="grow"><div className="b">{p.name}</div><div className="sm muted">{p.category} · Ages {p.ages_label} · {p.level}</div></div>
            <div className="b">{p.price ? money(p.price) : p.price_note ? <span className="xs muted">{p.price_note}</span> : 'Free'}</div><Icon n="chev" />
          </button>
        ))}
      </div>
      {open && <ProgramDrawer id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function ProgramDrawer({ id, onClose }) {
  const { user, notify } = useApp()
  const [p, reload] = useApi(`/programs/${id}`)
  const [fam] = useApi(`/families/${user.familyId}`)
  const [sid, setSid] = useState(null)
  const [who, setWho] = useState([])
  useEffect(() => { if (p && !sid) setSid(p.sessions[0]?.id) }, [p]) // eslint-disable-line
  if (!p) return <Drawer title="Loading…" onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const s = p.sessions.find((x) => x.id === sid)
  const membersOnly = p.category === 'Swim Team' || p.category === 'Masters'
  const register = async () => {
    try { await api(`/sessions/${sid}/roster`, { body: { swimmerIds: who } }); notify(`Registered ${who.length} for ${p.name}`); setWho([]); reload() } catch (e) { notify(e.message, 'err') }
  }
  return (
    <Drawer title={p.name} onClose={onClose} footer={!membersOnly && <button className="btn block" disabled={!who.length || !s} onClick={register}>{who.length ? `Register ${who.length} · ${money(p.price * who.length)}` : 'Choose who is registering'}</button>}>
      <div className="col gap16">
        <div className="row wrap gap4"><span className="badge">{p.category}</span><span className="badge">Ages {p.ages_label}</span><span className="badge">{p.level}</span></div>
        <p style={{ margin: 0 }}>{p.description}</p>
        {p.equipment.length > 0 && <div><div className="b sm">What to bring</div><ul className="sm muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{p.equipment.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        {membersOnly ? <div className="note">This is part of a team membership. See Swim team & Masters to join.</div> : (
          <>
            <div className="section-title" style={{ margin: 0 }}>Choose a date</div>
            {p.sessions.length === 0 ? <Empty>No upcoming dates yet.</Empty> : (
              <div className="card list">
                {p.sessions.map((x) => (
                  <button key={x.id} className="item" onClick={() => setSid(x.id)}>
                    <span className="att-box" style={{ borderRadius: '50%', width: 20, height: 20, ...(sid === x.id ? { borderWidth: 6, borderColor: 'var(--ink)' } : {}) }} />
                    <div className="grow"><div className="b">{x.label}</div><div className="sm muted">{fmtDayLong(x.date)} · {fmtRange(x.start_min, x.duration)}</div></div>
                    <span className={`badge ${x.capacity - x.roster.length < 5 ? 'warn' : ''}`}>{x.capacity - x.roster.length} left</span>
                  </button>
                ))}
              </div>
            )}
            {s && <Weather date={s.date} start={s.start_min} />}
            <div className="section-title" style={{ margin: 0 }}>Who's coming?</div>
            <div className="card list">
              {(fam?.swimmers || []).map((sw) => {
                const inIt = s?.roster.some((r) => r.id === sw.id), on = who.includes(sw.id)
                const [lo, hi] = ageRange(p.ages_label), fits = sw.age != null && sw.age >= lo && sw.age <= hi
                return (
                  <button key={sw.id} className="item" disabled={inIt || !fits} style={{ opacity: fits || inIt ? 1 : 0.5 }} onClick={() => setWho((w) => on ? w.filter((x) => x !== sw.id) : [...w, sw.id])}>
                    <Avatar name={sw.name} size="sm" /><div className="grow"><div className="b">{sw.name}</div><div className="sm muted">{sw.age != null ? `Age ${sw.age}` : 'Add a birth year in Account'}{!fits && sw.age != null ? ` · this is for ages ${p.ages_label}` : ''}</div></div>
                    {inIt ? <span className="badge good">Registered</span> : !fits ? null : <span className={`att-box ${on ? 'here' : ''}`} style={{ width: 22, height: 22 }}>{on && <Icon n="check" size={14} stroke={3} />}</span>}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
    </Drawer>
  )
}

// ---------- Lap lanes: one swimmer per lane ----------
export function Lanes({ back }) {
  const { boot, user, notify } = useApp()
  const [fam, reloadFam] = useApi(`/families/${user.familyId}`)
  const lanePools = boot.pools.filter((p) => p.lanes > 0)
  const [pool, setPool] = useState(lanePools[0]?.id)
  const [date, setDate] = useState(boot.today)
  const [dur, setDur] = useState(30)
  // Lap lanes: 6:00 AM – 8:30 PM. Times already past today are hidden.
  const nowM = new Date().getHours() * 60 + new Date().getMinutes()
  const slotsFor = (d) => Array.from({ length: 30 }, (_, i) => 6 * 60 + i * 30).filter((m) => d !== boot.today || m > nowM)
  const [start, setStart] = useState(() => slotsFor(boot.today)[0] ?? 6 * 60)
  const [pick, setPick] = useState(null)
  const [sw, setSw] = useState(null)
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(null)
  const [data, reload] = useApi(pool ? `/lanes?pool=${pool}&date=${date}` : null, [pool, date])
  useEffect(() => { if (fam && !sw) setSw(fam.swimmers[0]?.id) }, [fam]) // eslint-disable-line
  if (!lanePools.length) return <div className="col gap16"><Back back={back} title="Reserve a lane" /><Empty>No pools with lap lanes are set up yet.</Empty></div>
  const slots = slotsFor(date)
  const P = boot.pools.find((p) => p.id === pool)
  const over = (x) => x.start_min < start + dur && x.start_min + x.duration > start
  const state = (lane) => (data?.blocked?.find((x) => x.lane === lane && over(x)) ? 'used' : data?.bookings.find((x) => x.lane === lane && over(x)) ? 'taken' : 'open')
  const mine = (b) => b.family_id === user.familyId
  const book = async () => {
    setBusy(true)
    try { await api('/lanes', { body: { poolId: pool, date, start, duration: dur, lane: pick, swimmerId: sw, by: user.name } }); notify(`Lane ${pick} reserved · ${P.name}, ${fmtDay(date)} at ${fmtTime(start)}`); setPick(null); reload(); reloadFam() } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  const cancel = async (b) => { try { await api(`/lanes/${b.id}`, { method: 'DELETE' }); notify('Lane reservation cancelled'); setSure(null); reload(); reloadFam() } catch (e) { notify(e.message, 'err') } }
  return (
    <div className="col gap16">
      <Back back={back} title="Reserve a lane" />
      <div className="row wrap">
        {lanePools.length > 1 && <div className="seg">{lanePools.map((p) => <button key={p.id} className={pool === p.id ? 'on' : ''} onClick={() => { setPool(p.id); setPick(null) }}>{p.name}</button>)}</div>}
        <div className="seg">{[30, 60].map((m) => <button key={m} className={dur === m ? 'on' : ''} onClick={() => { setDur(m); setPick(null) }}>{m} min</button>)}</div>
      </div>
      <DateStrip from={boot.today} days={7} value={date} onChange={(d) => { setDate(d); setPick(null); setStart(slotsFor(d)[0] ?? 6 * 60) }} />
      {fam && fam.swimmers.length > 1 && <div className="field"><label htmlFor="lsw">Who's swimming?</label><select id="lsw" className="input" value={sw || ''} onChange={(e) => setSw(Number(e.target.value))}>{fam.swimmers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
      {slots.length === 0 && <div className="note">Lap lanes are done for today. Pick another day.</div>}
      <div className="pills lane-times">{slots.map((m) => <button key={m} className={`pill ${start === m ? 'on' : ''}`} onClick={() => { setStart(m); setPick(null) }}>{fmtTime(m)}</button>)}</div>
      <div className="lane-head"><span className="b">{P.name}</span><span className="muted"> · {fmtDay(date)} · {fmtTime(start)}–{fmtTime(start + dur)}</span></div>
      <div className="lane-pick" role="group" aria-label="Lanes">
        {Array.from({ length: P.lanes }, (_, i) => String(i + 1)).map((l) => { const st = state(l); return (
          <button key={l} className={`lp ${st} ${pick === l ? 'mine' : ''}`} disabled={st !== 'open'} onClick={() => setPick(l)} aria-label={`Lane ${l}, ${st === 'open' ? 'open' : 'not available'}`}>
            <b>{l}</b><small>{pick === l ? 'You' : st === 'open' ? 'Open' : 'Taken'}</small>
          </button>) })}
      </div>

      <div className="section-title" style={{ margin: '8px 0 0' }}>{P.name} · {fmtDay(date)}</div>
      {data && data.bookings.length ? (
        <div className="card list">{data.bookings.map((b) => (
          <div key={b.id} className={`item lane-row ${mine(b) ? 'is-mine' : ''}`}>
            <div className="lr-time">{fmtTime(b.start_min)}<small>{b.duration} min</small></div>
            <span className="lane-chip">Lane {b.lane}</span>
            <div className="grow">{mine(b) ? <span className="b">{b.swimmer}</span> : <span className="muted">Reserved</span>}</div>
            {mine(b) && b.date >= boot.today && (sure === b.id
              ? <><button className="btn ghost sm" onClick={() => setSure(null)}>Keep</button><button className="btn danger sm" onClick={() => cancel(b)}>Cancel it</button></>
              : <button className="btn ghost sm" onClick={() => setSure(b.id)}>Cancel</button>)}
          </div>
        ))}</div>
      ) : <Empty>No lanes reserved yet this day.</Empty>}

      <div className="m-cta"><div><div className="grow sm muted">{pick ? `Lane ${pick} · ${fmtDay(date)} · ${fmtTime(start)}` : 'Pick an open lane'}</div><button className="btn" disabled={!pick || !sw || busy} onClick={book}>Reserve</button></div></div>
    </div>
  )
}

// ---------- Swim team & Masters ----------
export function Team({ back }) {
  const { boot, notify } = useApp()
  return (
    <div className="col gap16">
      <Back back={back} title="Swim team & Masters" />
      {boot.business?.brand?.teamLogo && <div className="card pad row" style={{ justifyContent: 'center' }}><img src={boot.business.brand.teamLogo} alt="Swim team logo" style={{ width: '60%', maxWidth: 240 }} /></div>}
      {boot.memberships.map((m) => (
        <div key={m.id} className="card pad col">
          <div className="row between"><h3>{m.name}</h3><span className="badge">Ages {m.ages_label}</span></div>
          <div><span className="b" style={{ fontSize: 24 }}>{money(m.price)}</span> <span className="muted">/ {m.per}</span></div>
          <p className="sm" style={{ margin: 0 }}>{m.description}</p>
          <div className="xs muted">{m.requirement}</div>
          {m.signup === 'tryout'
            ? <button className="btn secondary" onClick={() => notify('Tryout request sent to the coaching team')}>Request a tryout</button>
            : <button className="btn" onClick={() => notify(`${m.name} added to your account`)}>Join</button>}
        </div>
      ))}
    </div>
  )
}

// ---------- Coaches ----------
export function Coaches({ back, book }) {
  const { boot, t } = useApp()
  return (
    <div className="col gap16">
      <Back back={back} title={`Our ${t.staffs}`} />
      {boot.staff.filter((s) => s.bookable !== 0).map((s) => (
        <div key={s.id} className="card pad col">
          <div className="row"><Avatar name={s.name} color={s.color} size="lg" /><div className="grow"><h3>{s.name}</h3><div className="sm muted">{s.title}</div></div></div>
          <p className="sm" style={{ margin: 0 }}>{s.bio}</p>
          <button className="btn secondary" onClick={() => book({ staffId: s.id })}>Book with {first(s.name)}</button>
        </div>
      ))}
    </div>
  )
}
