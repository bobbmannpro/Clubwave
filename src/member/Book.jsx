import { useEffect, useMemo, useRef, useState } from 'react'
import { cap, useApp, useApi, api, Icon, Avatar, Switch, DateStrip, Weather, wxAt, youngOk, addDays, fmtDay, fmtDayLong, fmtTime, money, dayLong, first, Empty, UntilPicker, weeksUntil } from '../ui/kit.jsx'

// Pricing rule (same for every lesson length):
//   1 swimmer  → private price
//   2–6 swimmers together → shared price PER swimmer
//   back to back → each swimmer gets their own private lesson, one after another
export const isShareable = (svc) => (svc.max_swimmers ?? Math.max(...Object.keys(svc.prices).map(Number))) > 1
export const perSwimmer = (svc, n) => (n > 1 && svc.prices[2] != null ? svc.prices[2] : svc.prices[1])
const hrs = (m) => (m % 60 === 0 ? `${m / 60} hr` : m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`)

// Booking: 1 Who → 2 Length (together / back to back) → 3 Time (ALL coaches' openings on one schedule)
//          → 4 Coach (who's open then, with their price) → 5 Review.
// Members never have to know Swim Pro vs Instructor pricing up front: they pick a time, then see each coach's price.
export default function Book({ preset, onDone }) {
  const { boot, user, notify, t, biz, sentLong, actingStaff } = useApp()
  const bookedBy = actingStaff ? `${actingStaff.name} for ${user.name}` : user.name
  const [fam] = useApi(`/families/${user.familyId}`)
  const [step, setStep] = useState(1)
  const levelName = (id) => biz.levels?.find((l) => l.id === id)?.name || ''
  // What can be booked: one option per group (or per length when each level has its own price for it).
  // An option holds the service each price level would use, so the price can follow the coach.
  const options = useMemo(() => {
    const m = new Map()
    for (const sv of boot.services.filter((x) => x.active !== 0)) {
      const key = sv.group_name || (sv.tier === 'any' ? `svc:${sv.id}` : `dur:${sv.duration}`)
      if (!m.has(key)) m.set(key, { key, services: [] })
      m.get(key).services.push(sv)
    }
    return [...m.values()].map((o) => {
      const names = new Set(o.services.map((x) => x.name)), one = o.services[0]
      return { ...o, duration: one.duration, label: one.group_name || (names.size === 1 ? one.name : `${one.duration} min`), special: o.services.some((x) => x.id === 'new'), sub: names.size === 1 ? one.description : '' }
    }).sort((a, b) => a.special - b.special || a.duration - b.duration)
  }, [boot.services])
  const [who, setWho] = useState([])
  const [lenKey, setLenKey] = useState(() => (preset?.svcId ? (boot.services.find((x) => x.id === preset.svcId)?.group_name || `svc:${preset.svcId}`) : null))
  const len = options.find((o) => o.key === lenKey) || options.find((o) => o.services.some((x) => `svc:${x.id}` === lenKey)) || null
  const setLen = (o) => setLenKey(o.key)
  const [mode, setMode] = useState('together')
  const [onlyStaff, setOnlyStaff] = useState(preset?.staffId || null)
  const [staffId, setStaff] = useState(null)
  const [date, setDate] = useState(boot.today)
  const [open, setOpen] = useState(null) // { [minute]: [staffId, ...] }
  const [start, setStart] = useState(null)
  const [repeat, setRepeat] = useState(false)
  const [untilRaw, setUntil] = useState(null)
  const until = untilRaw && untilRaw > date ? untilRaw : addDays(date, 35) // default: about 6 weeks
  const weeks = weeksUntil(date, until)
  const [series, setSeries] = useState(null)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [assign, setAssign] = useState({}) // split mode: { swimmerId: staffId }

  const swimmers = fam?.swimmers || []
  const picked = who.map((id) => swimmers.find((s) => s.id === id)).filter(Boolean)
  const n = picked.length
  const youngest = n ? Math.min(...picked.map((s) => s.age ?? 99)) : null
  const oldest = n ? Math.max(...picked.map((s) => s.age ?? 0)) : null
  const b2b = n > 1 && mode === 'b2b'
  const split = n > 1 && mode === 'split' // same time, each swimmer with their own coach
  const solo = b2b || split // each swimmer pays the private rate
  const ageOk = (s) => youngest == null || (split ? picked.some((k) => (k.age ?? 30) >= s.min_age && (k.age ?? 30) <= s.max_age) : youngest >= s.min_age && oldest <= s.max_age)
  const sizeOk = (s) => (s.max_swimmers ?? 6) >= (solo ? 1 : n)

  // Which lesson a given coach would teach for the chosen length
  const svcFor = (st) => {
    if (!len || !st) return null
    if (st.bookable === 0) return null
    return len.services.find((x) => x.tier === st.tier) || len.services.find((x) => x.tier === 'any') || null
  }
  const priceAt = (svc) => (solo ? svc.prices[1] : perSwimmer(svc, n))
  const kidOk = (st, k) => { const s = svcFor(st); return s && (k.age ?? 30) >= s.min_age && (k.age ?? 30) <= s.max_age }
  // Split mode: find a coach for every swimmer from the coaches open at a time (each coach used once)
  const match = (ids, pref = {}) => {
    const out = {}, used = new Set()
    const go = (i) => {
      if (i === picked.length) return true
      const k = picked[i]
      const opts = ids.filter((id) => !used.has(id) && kidOk(boot.staff.find((x) => x.id === id), k))
      opts.sort((a, b) => (b === pref[k.id]) - (a === pref[k.id]))
      for (const id of opts) { used.add(id); out[k.id] = id; if (go(i + 1)) return true; used.delete(id) }
      return false
    }
    return go(0) ? out : null
  }
  const dur = len?.duration ?? 0
  const block = b2b ? dur * n : dur
  const eligible = boot.staff.filter((st) => { const s = svcFor(st); return s && ageOk(s) && sizeOk(s) && (!onlyStaff || st.id === onlyStaff) })
  const staff = boot.staff.find((s) => s.id === staffId)
  const svc = split ? null : svcFor(staff)
  const each = svc ? priceAt(svc) : 0
  const splitRows = split ? picked.map((k) => { const st = boot.staff.find((x) => x.id === assign[k.id]); const sv = svcFor(st); return { k, st, sv, price: sv ? sv.prices[1] : 0 } }) : []
  const splitReady = split && splitRows.every((r) => r.sv) && new Set(splitRows.map((r) => r.st?.id)).size === n
  const lessonTotal = split ? splitRows.reduce((t, r) => t + r.price, 0) : each * n

  // One combined schedule: ask every eligible coach for open times, then merge by start time
  const eligKey = eligible.map((s) => s.id).join(',')
  useEffect(() => {
    if (step < 3 || !block) return
    setOpen(null)
    Promise.all(eligible.map((st) => api(`/open-times?staff=${st.id}&date=${date}&duration=${block}`).then((r) => [st.id, r.times])))
      .then((rows) => { const m = {}; for (const [id, ts] of rows) for (const t of ts) (m[t] ||= []).push(id); setOpen(m) })
  }, [date, block, eligKey, step >= 3]) // eslint-disable-line
  useEffect(() => {
    if (!split) return
    if (!repeat || start == null || !splitReady) return setSeries(null)
    Promise.all(splitRows.map((r) => api('/series/check', { body: { staffId: r.st.id, date, start, duration: dur, weeks } }).then((x) => x.occurrences)))
      .then((all) => setSeries(all[0].map((o, i) => { const ok = all.every((a) => a[i].status === 'ok'); return { date: o.date, status: ok ? 'ok' : 'busy', alts: [], choice: ok ? start : null, skip: !ok } })))
  }, [split, repeat, start, weeks, date, JSON.stringify(assign), dur]) // eslint-disable-line
  useEffect(() => {
    if (split) return
    if (!repeat || start == null || !staffId) return setSeries(null)
    api('/series/check', { body: { staffId, date, start, duration: block, weeks } })
      .then((r) => setSeries(r.occurrences.map((o) => ({ ...o, choice: o.status === 'ok' ? start : o.alts[0] ?? null, skip: o.status !== 'ok' && !o.alts.length }))))
  }, [repeat, start, weeks, date, staffId, block]) // eslint-disable-line

  // Land on the first day that actually has an opening, instead of making people hunt for one
  const hunting = useRef(14)
  useEffect(() => {
    if (step !== 3 || !open || hunting.current <= 0) return
    if (Object.keys(open).length) { hunting.current = 0; return }
    hunting.current--; setDate((d) => addDays(d, 1))
  }, [open, step]) // eslint-disable-line

  const occ = series ? series.filter((o) => !o.skip && o.choice != null).map((o) => ({ date: o.date, start: o.choice })) : start != null ? [{ date, start }] : []
  const total = lessonTotal * occ.length
  const times = open ? Object.keys(open).map(Number).filter((m) => !split || match(open[m])).sort((a, b) => a - b) : null
  const openNow = start != null && open ? (open[start] || []).map((id) => boot.staff.find((s) => s.id === id)) : []
  const prices = (o) => { // price range across coaches for an option, for step 2
    const ps = boot.staff.filter((st) => st.bookable !== 0 && (!onlyStaff || st.id === onlyStaff)).map((st) => o.services.find((x) => x.tier === st.tier) || o.services.find((x) => x.tier === 'any')).filter((s) => s && ageOk(s) && sizeOk(s)).map(priceAt)
    return ps.length ? [Math.min(...ps), Math.max(...ps)] : null
  }
  const range = (r, mult = 1) => (r[0] === r[1] ? money(r[0] * mult) : `${money(r[0] * mult)}–${money(r[1] * mult)}`)

  const confirmBooking = async () => {
    setBusy(true)
    try {
      if (split) {
        await api('/lessons', { body: { mode: 'split', assignments: splitRows.map((r) => ({ swimmerId: r.k.id, staffId: r.st.id, serviceId: r.sv.id })), occurrences: occ, bookedBy } })
        notify(`Booked ${splitRows.map((r) => `${first(r.k.name)} with ${first(r.st.name)}`).join(' and ')} at ${fmtTime(start)}. ${sentLong}`)
      } else {
        await api('/lessons', { body: { serviceId: svc.id, staffId, swimmerIds: who, mode: b2b ? 'b2b' : 'together', occurrences: occ, bookedBy } })
        notify(`Booked ${occ.length} ${occ.length > 1 ? 'weeks' : 'lesson'}${b2b ? ' back to back' : ''} with ${first(staff.name)}.${sentLong}`)
      }
      onDone()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }

  const titles = { 1: "Who's it for?", 2: `Choose a ${t.lesson}`, 3: 'Pick a time', 4: `Choose a ${t.staff}`, 5: 'Review and book' }
  // The free New Member lesson only shows for new families, and only for people who haven't used it yet
  const shown = options.filter((o) => !o.special || (fam?.isNew && n === 1 && picked.every((k) => k.newMemberOk)))
  const oneTime = !!len?.special
  const canNext = { 1: n > 0, 2: !!len && eligible.length > 0, 3: start != null, 4: (split ? splitReady : !!svc) && occ.length > 0, 5: agree }[step]
  const goBack = () => { if (step === 4) { setStaff(null); setRepeat(false); setAssign({}) } setStep(step - 1) }
  const next = () => { if (step === 3 && split) setAssign(match(open[start]) || {}); setStep(step + 1) }

  return (
    <div>
      <div className="steps" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      <div className="row" style={{ marginBottom: 16 }}>
        {step > 1 && <button className="iconbtn" onClick={goBack} aria-label="Back"><Icon n="back" /></button>}
        <h1>{titles[step]}</h1>
      </div>

      {/* 1 · WHO */}
      {step === 1 && (
        <div className="col gap16">
          <div className="card list">
            {swimmers.map((s) => {
              const on = who.includes(s.id)
              return (
                <button key={s.id} className="item" onClick={() => setWho((w) => (on ? w.filter((x) => x !== s.id) : w.length < 6 ? [...w, s.id] : w))}>
                  <Avatar name={s.name} size="sm" />
                  <div className="grow"><div className="b">{s.name}</div><div className="sm muted">{s.age != null ? `Age ${s.age}` : ''}{s.level ? ` · ${s.level}` : ''}</div></div>
                  <span className={`att-box ${on ? 'here' : ''}`} style={{ width: 22, height: 22 }}>{on && <Icon n="check" size={14} stroke={3} />}</span>
                </button>
              )
            })}
          </div>
          {swimmers.length > 1 && options.some((o) => o.services.some(isShareable)) && <div className="sm muted">Pick everyone this is for. Two or more can share one {t.lesson}, go back to back, or each have their own {t.staff} at the same time.</div>}
        </div>
      )}

      {/* 2 · LENGTH + together / back to back */}
      {step === 2 && (
        <div className="col gap16">
          {n > 1 && (
            <div className="col">
              <div className="b">How should we book {picked.map((s) => first(s.name)).join(' & ')}?</div>
              <div className="choice2 three">
                <button className={mode === 'together' ? 'on' : ''} onClick={() => setMode('together')} aria-pressed={mode === 'together'}>
                  <span className="b">Together</span><span className="sm muted">One shared {t.lesson}. Lower price each.</span>
                </button>
                <button className={mode === 'b2b' ? 'on' : ''} onClick={() => setMode('b2b')} aria-pressed={mode === 'b2b'}>
                  <span className="b">Back to back</span><span className="sm muted">Each gets their own private lesson, one after another.</span>
                </button>
                <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')} aria-pressed={mode === 'split'}>
                  <span className="b">Same time, own {t.staff}</span><span className="sm muted">Same start time, each with their own {t.staff}.</span>
                </button>
              </div>
            </div>
          )}
          <div className="card list">
            {shown.map((o) => {
              const r = prices(o), on = len?.key === o.key, d = o.duration
              return (
                <button key={o.key} className={`svc ${on ? 'svc-on' : ''}`} disabled={!r} style={{ opacity: r ? 1 : 0.45 }} onClick={() => setLen(o)} aria-pressed={on}>
                  <span className={`att-box ${on ? 'here' : ''}`} style={{ width: 22, height: 22, borderRadius: '50%' }}>{on && <Icon n="check" size={13} stroke={3} />}</span>
                  <div className="grow">
                    <div className="b">{o.label}{solo && n > 1 ? ' each' : ''}</div>
                    <div className="sm muted">{!r ? (n > 1 && !solo ? `One at a time only. Choose "Back to back" above.` : 'Not available for this age') : n === 1 ? `${d} min${o.sub ? ` · ${o.sub}` : ''}` : b2b ? `${n} in a row · ${hrs(d * n)} total` : split ? `${n} at the same time · ${n} ${t.staffs}` : `${d} min · ${n} together · shared rate`}</div>
                  </div>
                  {r && <div style={{ textAlign: 'right' }}><div className="b">{range(r, n)}</div>{n > 1 && <div className="xs muted">{range(r)} each</div>}</div>}
                </button>
              )
            })}
          </div>
          {!shown.length && <div className="note">Nothing is open for online booking yet. Please check back soon.</div>}
          {boot.staff.filter((x) => x.bookable !== 0).length > 1 && <div className="note blue">Next you'll see <b>every {t.staff}'s open times on one schedule</b>. Pick a time, then choose from whoever is free.{(biz.levels?.length || 1) > 1 ? ` Each ${t.staff}'s price shows before you book.` : ''}</div>}
        </div>
      )}

      {/* 3 · TIME — everyone's availability together */}
      {step === 3 && (
        <div className="col gap16">
          {onlyStaff && !split ? (
            <div className="note row between"><span>Showing {first(boot.staff.find((s) => s.id === onlyStaff).name)}'s times only.</span><button className="btn ghost sm" onClick={() => { setOnlyStaff(null); setStart(null) }}>Show all coaches</button></div>
          ) : (
            <div className="note">{split ? <>Times when <b>{n} {t.staffs} are free at once</b>, one for each of {picked.map((s) => first(s.name)).join(' and ')}.</> : <>Open times{eligible.length > 1 ? ` across all ${eligible.length} ${t.staffs}` : ''}{b2b ? `, with ${hrs(block)} free in a row for ${picked.map((s) => first(s.name)).join(' and ')}` : ''}.</>}</div>
          )}
          <DateStrip from={boot.today} value={date} onChange={(d) => { hunting.current = 0; setDate(d); setStart(null) }} showWeather />
          <div className="b">{fmtDayLong(date)}</div>
          {times == null ? <div className="faint">Loading times…</div> : times.length === 0 ? <div className="note">No open times this day. Try another date.</div> : (
            <div className="slots">{times.map((m) => <Slot key={m} date={date} m={m} on={start === m} young={youngest != null && youngest <= 6} coaches={onlyStaff || eligible.length < 2 ? null : open[m].length} onClick={() => setStart(m)} />)}</div>
          )}
          {start != null && <Weather date={date} start={start} youngest={youngest} />}
        </div>
      )}

      {/* 4 · COACHES (split) — one coach per swimmer, all at the same time */}
      {step === 4 && split && (
        <div className="col gap16">
          <div className="sm muted">{fmtDayLong(date)} at {fmtTime(start)} · everyone at the same time</div>
          {picked.map((k) => (
            <div key={k.id} className="col">
              <div className="row gap4"><Avatar name={k.name} size="sm" /><span className="b">{k.name}'s {t.staff}</span></div>
              <div className="card list">
                {(open[start] || []).map((id) => boot.staff.find((x) => x.id === id)).filter((st) => kidOk(st, k)).map((st) => {
                  const on = assign[k.id] === st.id, other = picked.find((o) => o.id !== k.id && assign[o.id] === st.id)
                  return (
                    <button key={st.id} className={`item ${on ? 'svc-on' : ''}`} aria-pressed={on} onClick={() => setAssign((a) => {
                      const nx = { ...a, [k.id]: st.id }
                      if (other) { const freed = a[k.id]; nx[other.id] = freed && kidOk(boot.staff.find((x) => x.id === freed), other) ? freed : undefined }
                      return nx
                    })}>
                      <Avatar name={st.name} color={st.color} size="sm" />
                      <div className="grow"><div className="b">{st.name}</div><div className="sm muted">{st.title || levelName(st.tier)}{other ? ` · with ${first(other.name)} now (tap to swap)` : ''}</div></div>
                      <div className="b">{money(svcFor(st).prices[1])}</div>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {!splitReady && <div className="note warn">Pick a different {t.staff} for each person.</div>}
          {splitReady && (
            <div className="card pad col">
              <div className="row between"><div><div className="b">Repeat every {dayLong(date)}</div><div className="sm muted">{fmtTime(start)} · same {t.staffs}</div></div><Switch on={repeat} onChange={setRepeat} label="Repeat weekly" /></div>
              {repeat && <UntilPicker from={date} value={until} onChange={setUntil} />}
            </div>
          )}
          {series && <SeriesList series={series} setSeries={setSeries} start={start} coach={`the ${t.staffs}`} />}
        </div>
      )}

      {/* 4 · COACH — only who's open at that time, each with their price */}
      {step === 4 && !split && (
        <div className="col gap16">
          <div className="sm muted">Open {fmtDayLong(date)} at {fmtTime(start)}{b2b ? ` for ${hrs(block)}` : ''}</div>
          <div className="card list">
            {openNow.map((st) => {
              const s = svcFor(st), e = priceAt(s), on = staffId === st.id
              return (
                <button key={st.id} className={`item ${on ? 'svc-on' : ''}`} onClick={() => { setStaff(st.id); setRepeat(false) }} aria-pressed={on}>
                  <Avatar name={st.name} color={st.color} />
                  <div className="grow"><div className="b">{st.name}</div><div className="sm muted">{st.title || levelName(st.tier)}</div><div className="xs faint ellip">{st.bio}</div></div>
                  <div style={{ textAlign: 'right' }}><div className="b">{money(e * n)}</div>{n > 1 && <div className="xs muted">{money(e)} each</div>}</div>
                </button>
              )
            })}
          </div>
          {svc && b2b && (
            <div className="card list">{picked.map((s, i) => <div key={s.id} className="item"><span className="b" style={{ width: 80 }}>{fmtTime(start + i * dur)}</span><span className="grow">{s.name}</span><span className="muted sm">{dur} min private</span></div>)}</div>
          )}
          {svc && oneTime && <div className="note">This one is a one-time {t.lesson}.</div>}
          {svc && !oneTime && (
            <div className="card pad col">
              <div className="row between"><div><div className="b">Repeat every {dayLong(date)}</div><div className="sm muted">{fmtTime(start)} with {first(staff.name)}</div></div><Switch on={repeat} onChange={setRepeat} label="Repeat weekly" /></div>
              {repeat && <UntilPicker from={date} value={until} onChange={setUntil} />}
            </div>
          )}
          {series && <SeriesList series={series} setSeries={setSeries} start={start} coach={first(staff.name)} />}
        </div>
      )}

      {/* 5 · REVIEW */}
      {step === 5 && split && (
        <div className="col gap16">
          <div className="card list">
            <Row k="Format" v={`Same time · ${n} ${t.staffs}`} />
            {splitRows.map((r) => <Row key={r.k.id} k={r.k.name} v={`${r.st.name} · ${r.sv.duration} min · ${money(r.price)}`} />)}
            <Row k={occ.length > 1 ? `${occ.length} weeks` : 'When'} v={occ.length > 1 ? `${fmtDay(occ[0].date)} – ${fmtDay(occ[occ.length - 1].date)} · ${fmtTime(start)}` : `${fmtDayLong(date)} · ${fmtTime(start)}`} />
            <div className="item between"><span className="b">Total</span><span className="b" style={{ fontSize: 20 }}>{money(total)}</span></div>
          </div>
          <div className="card pad row"><Icon n="card" /><div className="grow"><div className="b">Pay at your {t.lesson}</div><div className="sm muted">Nothing is charged online. {biz.name} will take payment in person.</div></div></div>
          <div className="note">You can cancel online up to {biz.policy?.cancelHours ?? 24} hours before the start time.</div>
          <label className="row sm" style={{ cursor: 'pointer' }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--ink)' }} />I agree to the cancellation policy</label>
        </div>
      )}
      {step === 5 && !split && (
        <div className="col gap16">
          <div className="card list">
            <Row k={cap(t.lesson)} v={svc.name} />
            <Row k="Format" v={n === 1 ? 'Private' : b2b ? `Back to back · ${n} in a row` : `Together · ${n} people`} />
            <Row k={cap(t.staff)} v={staff.name} />
            {b2b
              ? picked.map((s, i) => <Row key={s.id} k={s.name} v={`${fmtTime(start + i * dur)} · ${money(svc.prices[1])}`} />)
              : <Row k="For" v={picked.map((s) => s.name).join(', ')} />}
            <Row k={occ.length > 1 ? `${occ.length} weeks` : 'When'} v={occ.length > 1 ? `${fmtDay(occ[0].date)} – ${fmtDay(occ[occ.length - 1].date)}` : `${fmtDayLong(date)} · ${fmtTime(start)}`} />
            <Row k="Price" v={`${money(each)} × ${n}${occ.length > 1 ? ` × ${occ.length} weeks` : ''}`} />
            <div className="item between"><span className="b">Total</span><span className="b" style={{ fontSize: 20 }}>{money(total)}</span></div>
          </div>
          <div className="card pad row"><Icon n="card" /><div className="grow"><div className="b">Pay at your {t.lesson}</div><div className="sm muted">Nothing is charged online. {biz.name} will take payment in person.</div></div></div>
          <div className="note">You can cancel online up to {biz.policy?.cancelHours ?? 24} hours before the start time.</div>
          <label className="row sm" style={{ cursor: 'pointer' }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--ink)' }} />I agree to the cancellation policy</label>
        </div>
      )}

      <div className="m-cta"><div>
        <div className="grow sm">
          {n === 0 ? <span className="muted">Pick who it's for</span>
            : split && splitReady ? <><span className="b">{money(total || lessonTotal)}</span> <span className="muted">· {n} {t.staffs}, same time{occ.length > 1 ? ` · ${occ.length} weeks` : ''}</span></>
            : svc ? <><span className="b">{money(each * n * Math.max(occ.length, 1))}</span> <span className="muted">· {first(staff.name)}{n > 1 ? (b2b ? ` · ${n} back to back` : ` · ${money(each)} each`) : ''}{occ.length > 1 ? ` · ${occ.length} weeks` : ''}</span></>
            : len && prices(len) ? <><span className="b">{range(prices(len), n)}</span>{prices(len)[0] !== prices(len)[1] && <span className="muted"> · depends on {t.staff}</span>}</>
            : <span className="muted">{n} selected</span>}
        </div>
        {step < 5
          ? <button className="btn" disabled={!canNext} onClick={next}>Continue</button>
          : <button className="btn" disabled={!canNext || busy} onClick={confirmBooking}>{busy ? 'Booking…' : 'Book'}</button>}
      </div></div>
    </div>
  )
}

const Row = ({ k, v }) => <div className="item between"><span className="muted">{k}</span><span className="b" style={{ textAlign: 'right' }}>{v}</span></div>

function Slot({ date, m, on, young, coaches, onClick }) {
  const { weather } = useApp()
  const w = wxAt(weather, date, m)
  const flag = young && w && !youngOk(w)
  return <button className={`slot ${on ? 'on' : ''} ${flag ? 'flag' : ''}`} onClick={onClick}>{fmtTime(m)}{coaches > 1 && <small>{coaches} open</small>}{w && <small>{w.temp}° · {w.wind} mph</small>}</button>
}

export function SeriesList({ series, setSeries, start, coach }) {
  const bad = series.filter((o) => o.status !== 'ok').length
  const upd = (i, patch) => setSeries((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <div className="col">
      <div className={`note ${bad ? 'warn' : 'good'}`}><b>{series.length - bad} of {series.length} weeks work at {fmtTime(start)}.</b> {bad ? `For the ${bad} that don't, pick one of ${coach}'s open times that day or skip that week.` : 'No conflicts.'}</div>
      <div className="card list">
        {series.map((o, i) => (
          <div key={o.date} className="occ">
            <span className={`occ-dot ${o.skip ? 'skip' : o.status === 'ok' ? 'ok' : 'x'}`}>{o.skip ? '–' : o.status === 'ok' ? '✓' : '!'}</span>
            <div className="grow">
              <div className="row between"><span className="b sm">{fmtDay(o.date)}</span><Weather date={o.date} start={o.choice ?? start} compact /></div>
              {o.status === 'ok' ? <div className="xs muted">{fmtTime(start)} · open</div> : (
                <>
                  <div className="xs" style={{ color: 'var(--warn)' }}>{fmtTime(start)} isn't available{o.status === 'outside' ? ' (outside hours)' : ''}. {o.alts.length ? `${coach} is open at:` : 'No other times that day.'}</div>
                  <div className="row wrap gap4" style={{ marginTop: 6 }}>
                    {o.alts.map((m) => <button key={m} className={`pill ${!o.skip && o.choice === m ? 'on' : ''}`} style={{ height: 32 }} onClick={() => upd(i, { choice: m, skip: false })}>{fmtTime(m)}</button>)}
                    <button className={`pill ${o.skip ? 'on' : ''}`} style={{ height: 32 }} onClick={() => upd(i, { skip: !o.skip })}>Skip week</button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
