import { useEffect, useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Drawer, Switch, Empty, TimeInput, Contact, fmtTime, money, cap, copyText, smsHref, BRAND_PRESETS, brandColors, applyTheme, BizMark } from '../ui/kit.jsx'
import { HoursEditor } from './Schedule.jsx'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const COLORS = ['#0e9384', '#1f6feb', '#7a5af8', '#dc6803', '#c2410c', '#be185d', '#0f766e', '#475467']

// ---------- one form field, described by [key, label, type, extra] ----------
function Field({ def, value, onChange }) {
  const [k, label, type = 'text', x = {}] = def
  const id = `f-${k}`
  if (type === 'bool') return <div className="row between"><div><div className="b">{label}</div>{x.hint && <div className="sm muted">{x.hint}</div>}</div><Switch on={!!value} onChange={(v) => onChange(v ? 1 : 0)} label={label} /></div>
  let input
  if (type === 'select') input = <select id={id} className="input" value={value ?? ''} onChange={(e) => onChange(x.number ? Number(e.target.value) : e.target.value || null)}>{x.blank && <option value="">{x.blank}</option>}{x.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  else if (type === 'textarea') input = <textarea id={id} className="input" rows={3} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
  else if (type === 'time') input = <TimeInput id={id} value={value} onChange={onChange} label={label} />
  else if (type === 'color') input = <div className="row wrap gap4">{COLORS.map((c) => <button key={c} type="button" aria-label={`Color ${c}`} className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} />)}</div>
  else if (type === 'number' || type === 'money') input = <div className="row" style={{ gap: 6 }}>{type === 'money' && <span className="muted">$</span>}<input id={id} className="input" inputMode="decimal" style={{ maxWidth: 140 }} value={value ?? ''} placeholder={x.placeholder} onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value.replace(/[^\d.]/g, ''))} />{x.unit && <span className="muted sm">{x.unit}</span>}</div>
  else input = <input id={id} className="input" type={type} value={value ?? ''} placeholder={x.placeholder} onChange={(e) => onChange(e.target.value)} />
  return <div className="field"><label htmlFor={id}>{label}</label>{input}{x.hint && <span className="xs muted">{x.hint}</span>}</div>
}
const numeric = (defs, row) => { const o = { ...row }; for (const [k, , type] of defs) if ((type === 'number' || type === 'money') && o[k] !== '' && o[k] != null) o[k] = Number(o[k]); else if ((type === 'number' || type === 'money') && o[k] === '') o[k] = null; return o }

// ---------- a list you can add to, edit and remove from ----------
function EntityList({ entity, title, intro, fields, blank = {}, toForm = (r) => r, fromForm = (r) => r, label = (r) => r.name, sub = () => '', addLabel, extra, onChange }) {
  const { notify, reload: reboot } = useApp()
  const [rows, reload] = useApi(`/admin/${entity}`)
  const [edit, setEdit] = useState(null), [busy, setBusy] = useState(false)
  const defs = typeof fields === 'function' ? fields(edit || {}) : fields
  const done = async (msg) => { notify(msg); setEdit(null); await reload(); reboot(); onChange?.() }
  const save = async () => {
    setBusy(true)
    try {
      const body = fromForm(numeric(defs, edit))
      if (edit.id != null) await api(`/admin/${entity}/${edit.id}`, { method: 'PATCH', body }); else await api(`/admin/${entity}`, { body })
      await done('Saved')
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  const remove = async () => { try { const r = await api(`/admin/${entity}/${edit.id}`, { method: 'DELETE' }); await done(r.archived ? 'Archived (it has history, so it was hidden instead of deleted)' : 'Removed') } catch (e) { notify(e.message, 'err') } }
  return (
    <section className="col">
      <div className="row between wrap"><div><h3>{title}</h3>{intro && <p className="sm muted" style={{ margin: '2px 0 0', maxWidth: 560 }}>{intro}</p>}</div><button className="btn sm" onClick={() => setEdit({ ...blank })}><Icon n="plus" size={16} />{addLabel || 'Add'}</button></div>
      {!rows ? <Empty>Loading…</Empty> : rows.length ? (
        <div className="card list">{rows.map((r) => (
          <button key={r.id} className="item" style={{ opacity: r.active === 0 ? 0.5 : 1 }} onClick={() => setEdit(toForm({ ...r }))}>
            {r.color && <Avatar name={r.name} color={r.color} size="sm" />}
            <div className="grow"><div className="b">{label(r)}{r.active === 0 && <span className="badge" style={{ marginLeft: 6 }}>Archived</span>}</div><div className="sm muted">{sub(r)}</div></div><Icon n="chev" size={16} />
          </button>
        ))}</div>
      ) : <Empty>Nothing here yet.</Empty>}
      {edit && (
        <Drawer title={edit.id != null ? label(edit) || 'Edit' : addLabel || 'Add'} onClose={() => setEdit(null)} footer={<button className="btn block" disabled={busy} onClick={save}>Save</button>}>
          <div className="col gap16">
            {defs.map((d) => <Field key={d[0]} def={d} value={edit[d[0]]} onChange={(v) => setEdit((e) => ({ ...e, [d[0]]: v }))} />)}
            {edit.id != null && extra?.(edit, { reload })}
            {edit.id != null && <button className="btn danger" onClick={remove}><Icon n="trash" size={16} />Remove</button>}
          </div>
        </Drawer>
      )}
    </section>
  )
}

// A one-time sign-in link to hand to someone (copy it, or text it from your own phone)
export function InviteLink({ path, text, phone, email, onGet, label = 'Get sign-in link', hint }) {
  const { origin, notify } = useApp()
  const [inv, setInv] = useState(path ? { path, text, phone, email } : null), [busy, setBusy] = useState(false)
  const get = async () => { setBusy(true); try { setInv(await onGet()) } catch (e) { notify(e.message, 'err') } finally { setBusy(false) } }
  if (!inv) return <div className="col" style={{ gap: 6 }}><button className="btn secondary" disabled={busy} onClick={get}><Icon n="link" size={16} />{label}</button>{hint && <span className="xs muted">{hint}</span>}</div>
  const url = origin + inv.path, msg = inv.text + url
  return (
    <div className="card pad col" style={{ background: 'var(--bg-2)' }}>
      <div className="b sm">{inv.kind === 'reset' ? 'Password reset link' : 'Sign-in link'} <span className="faint" style={{ fontWeight: 400 }}>· works once, for 14 days</span></div>
      <input className="input" readOnly value={url} aria-label="Sign-in link" onFocus={(e) => e.target.select()} />
      <div className="row wrap">
        <button className="btn secondary sm grow" onClick={async () => notify((await copyText(url)) ? 'Link copied' : 'Select the link and copy it')}><Icon n="copy" size={16} />Copy</button>
        {inv.phone && <a className="btn sm grow" href={smsHref(inv.phone, msg)}><Icon n="msg" size={16} />Text it</a>}
        {inv.email && <a className="btn secondary sm grow" href={`mailto:${inv.email}?subject=${encodeURIComponent('Your sign-in link')}&body=${encodeURIComponent(msg)}`}><Icon n="mail" size={16} />Email it</a>}
      </div>
    </div>
  )
}

// ════════════ Settings ════════════
export function SettingsPage() {
  const { biz, feat, boot, t } = useApp()
  const tabs = [['business', 'Business'], ['services', cap(t.lessons)], ['team', 'Team'], ['locations', cap(t.location) + 's'],
    feat('classes') && ['classes', 'Classes'], feat('programs') && ['programs', 'Programs'], feat('memberships') && ['plans', 'Memberships'], feat('spa') && ['spa', 'Spa'], feat('frontdesk') && ['products', 'Register items'],
    ['features', 'Features'], ['connect', 'Connections']].filter(Boolean)
  const [tab, setTab] = useState('business')
  const levels = biz.levels || []
  const levelOpts = levels.map((l) => [l.id, l.name])
  const staffOpts = boot.staff.map((s) => [s.id, s.name]), locOpts = boot.pools.map((p) => [p.id, p.name])
  return (
    <>
      <div className="s-head"><h2 className="grow">Settings</h2></div>
      <div className="s-page"><div className="s-page-in col gap24">
        <div className="pills">{tabs.map(([k, l]) => <button key={k} className={`pill ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'business' && <BusinessTab />}
        {tab === 'services' && (
          <EntityList entity="services" title={`${cap(t.lessons)} you offer`} addLabel={`Add a ${t.lesson}`}
            intro={levels.length > 1 ? `Give each price level its own version of a ${t.lesson} (same length) and the price follows whoever is booked.` : `What ${t.clients} can book, how long it runs and what it costs.`}
            blank={{ name: '', duration: 30, tier: 'any', p1: '', p2: '', max_swimmers: 1, min_age: 0, max_age: 99, description: '', active: 1 }}
            toForm={(r) => ({ ...r, p1: r.prices?.[1] ?? 0, p2: r.prices?.[2] ?? '' })}
            fromForm={({ p1, p2, prices, ...r }) => ({ ...r, prices: { 1: p1 ?? 0, ...(p2 !== '' && p2 != null ? { 2: p2 } : {}) }, max_swimmers: p2 !== '' && p2 != null ? Math.max(2, r.max_swimmers || 2) : r.max_swimmers || 1, ages_label: r.min_age > 0 || r.max_age < 99 ? (r.max_age >= 99 ? `Ages ${r.min_age}+` : `Ages ${r.min_age} – ${r.max_age}`) : 'All ages' })}
            sub={(r) => `${r.duration} min · ${money(r.prices?.[1] ?? 0)}${r.prices?.[2] != null ? ` · ${money(r.prices[2])} each when shared` : ''}${levels.length > 1 ? ` · ${r.tier === 'any' ? 'any level' : levels.find((l) => l.id === r.tier)?.name || r.tier}` : ''}`}
            fields={[['name', 'Name', 'text', { placeholder: '30 minute private lesson' }], ['duration', 'Length', 'number', { unit: 'minutes' }],
              ...(levels.length > 1 ? [['tier', 'Who teaches it', 'select', { options: [['any', 'Anyone (same price)'], ...levelOpts], hint: 'Pick a level to give that level its own price.' }]] : []),
              ['p1', 'Price for one person', 'money'], ['p2', 'Price each when 2 or more share', 'money', { hint: 'Leave empty if this is always one-on-one.', placeholder: 'optional' }],
              ['max_swimmers', 'Most people in one booking', 'number'], ['min_age', 'Youngest age', 'number'], ['max_age', 'Oldest age', 'number', { hint: '99 = no upper limit' }],
              ['description', 'Description', 'textarea'], ['active', 'Bookable', 'bool', { hint: 'Turn off to hide it without losing history' }]]} />
        )}
        {tab === 'team' && <TeamTab levelOpts={levelOpts} />}
        {tab === 'locations' && (
          <EntityList entity="locations" title={`${cap(t.location)}s`} addLabel={`Add a ${t.location}`} intro={`Where ${t.lessons} happen.`} blank={{ name: '', lanes: 0, spot_label: cap(t.spot) }}
            sub={(r) => (r.lanes ? `${r.lanes} ${r.spot_label?.toLowerCase() || 'spot'}s` : 'No numbered spots')}
            fields={[['name', 'Name', 'text', { placeholder: 'Main pool' }], ['lanes', `Numbered spots (${t.spot}s)`, 'number', { hint: '0 if it doesn\'t have any' }], ['spot_label', 'What a spot is called', 'text', { placeholder: 'Lane, Court, Room…' }]]} />
        )}
        {tab === 'classes' && (
          <EntityList entity="classes" title="Weekly classes" addLabel="Add a class" intro="Group classes that repeat every week. Clients sign themselves up; a waitlist fills in automatically."
            blank={{ name: '', dow: 1, start_min: 9 * 60, duration: 45, capacity: 12, instructor_id: staffOpts[0]?.[0] || null, resource_id: locOpts[0]?.[0] || null, active: 1 }}
            sub={(r) => `${DAYS[r.dow]} ${fmtTime(r.start_min)} · ${r.duration} min · max ${r.capacity}`}
            fields={[['name', 'Class name'], ['kind', 'Type', 'text', { placeholder: 'HIIT, Yoga, Stroke clinic…' }], ['dow', 'Day', 'select', { number: true, options: DAYS.map((d, i) => [i, d]) }], ['start_min', 'Start time', 'time'], ['duration', 'Length', 'number', { unit: 'minutes' }],
              ['instructor_id', 'Taught by', 'select', { options: staffOpts }], ['resource_id', 'Where', 'select', { options: locOpts, blank: 'Not set' }], ['capacity', 'Spots', 'number'], ['description', 'Description', 'textarea'], ['bring', 'What to bring'], ['active', 'Running', 'bool']]} />
        )}
        {tab === 'programs' && <>
          <EntityList entity="programs" title="Programs & events" addLabel="Add a program" intro="Camps, clinics, teams, events: anything people register for by date." blank={{ name: '', category: 'Programs', ages_label: 'All ages', price: 0 }}
            sub={(r) => `${r.category || ''} · ${r.ages_label || ''} · ${money(r.price || 0)}`}
            fields={[['name', 'Name'], ['category', 'Shows under', 'text', { placeholder: 'Camps, Clinics, Team…' }], ['ages_label', 'Ages', 'text', { placeholder: '7 – 14 or 18+', hint: 'Written like "7 – 14" or "18+" so sign-ups are checked by age.' }], ['level', 'Level'], ['price', 'Price', 'money'], ['description', 'Description', 'textarea']]} />
          <ProgramDates staffOpts={staffOpts} locOpts={locOpts} />
        </>}
        {tab === 'plans' && <EntityList entity="plans" title="Membership plans" addLabel="Add a plan" blank={{ name: '', monthly: 0, member: 1 }} sub={(r) => `${money(r.monthly || 0)}/month`} fields={[['name', 'Plan name'], ['monthly', 'Monthly price', 'money'], ['includes', 'What\'s included', 'textarea'], ['member', 'Counts as a full member', 'bool']]} />}
        {tab === 'spa' && <>
          <EntityList entity="spa-services" title="Treatments" addLabel="Add a treatment" blank={{ name: '', duration: 60, price: 0 }} sub={(r) => `${r.category || ''} · ${r.duration} min · ${money(r.price || 0)}`} fields={[['name', 'Name'], ['category', 'Category', 'text', { placeholder: 'Massage, Facial…' }], ['duration', 'Length', 'number', { unit: 'minutes' }], ['price', 'Price', 'money'], ['description', 'Description', 'textarea']]} />
          <EntityList entity="spa-staff" title="Providers" addLabel="Add a provider" blank={{ name: '', color: COLORS[2] }} sub={(r) => r.title || ''} fields={[['name', 'Name'], ['title', 'Title'], ['skills', 'Does (categories, comma separated)', 'text', { placeholder: 'Massage, Stretch' }], ['color', 'Color', 'color']]} />
          <EntityList entity="spa-rooms" title="Rooms" addLabel="Add a room" blank={{ name: '' }} sub={(r) => r.kind || ''} fields={[['name', 'Name'], ['kind', 'Used for (category)', 'text', { placeholder: 'Massage' }]]} />
        </>}
        {tab === 'products' && <EntityList entity="products" title="Register items" addLabel="Add an item" blank={{ name: '', price: 0 }} sub={(r) => `${r.category || ''} · ${money(r.price || 0)}`} fields={[['name', 'Name'], ['category', 'Category', 'text', { placeholder: 'Café, Retail…' }], ['price', 'Price', 'money']]} />}
        {tab === 'features' && <FeaturesTab />}
        {tab === 'connect' && <ConnectTab />}
      </div></div>
    </>
  )
}

function ProgramDates({ staffOpts, locOpts }) {
  const { boot } = useApp()
  const progOpts = boot.programs.map((p) => [p.id, p.name])
  if (!progOpts.length) return null
  return <EntityList entity="sessions" title="Program dates" addLabel="Add a date" intro="Each date people can register for." blank={{ program_id: progOpts[0][0], label: '', date: boot.today, start_min: 9 * 60, duration: 60, capacity: 12, pool_id: locOpts[0]?.[0] || null }}
    label={(r) => `${boot.programs.find((p) => p.id === r.program_id)?.name || 'Program'}${r.label ? ` · ${r.label}` : ''}`} sub={(r) => `${r.date} · ${fmtTime(r.start_min)} · ${r.duration} min · ${r.capacity} spots`}
    fields={[['program_id', 'Program', 'select', { options: progOpts }], ['label', 'Label', 'text', { placeholder: 'Week 1, Race day…' }], ['date', 'Date', 'date'], ['start_min', 'Start time', 'time'], ['duration', 'Length', 'number', { unit: 'minutes' }], ['capacity', 'Spots', 'number'], ['pool_id', 'Where', 'select', { options: locOpts, blank: 'Not set' }], ['coach_id', 'Led by', 'select', { options: staffOpts, blank: 'Not set' }]]} />
}

function TeamTab({ levelOpts }) {
  const { user } = useApp()
  const [logins, reloadLogins] = useApi('/admin/logins/list')
  const has = (id) => logins?.find((l) => l.staff_id === id)
  return (
    <EntityList entity="staff" title="Team" addLabel="Add a team member" intro="Everyone who takes bookings or helps run things. Each person can have their own sign-in, hours and calendar."
      blank={{ name: '', title: '', tier: levelOpts[0]?.[0], color: COLORS[1], bookable: 1, is_manager: 0, active: 1 }}
      sub={(r) => [r.title, r.is_manager ? 'Manager' : null, has(r.id) ? `signs in as ${has(r.id).email}` : 'no sign-in yet'].filter(Boolean).join(' · ')}
      onChange={reloadLogins}
      fields={[['name', 'Name'], ['title', 'Title', 'text', { placeholder: 'Head coach' }], ...(levelOpts.length > 1 ? [['tier', 'Price level', 'select', { options: levelOpts }]] : []), ['phone', 'Mobile', 'tel'], ['email', 'Email', 'email'],
        ['bio', 'Short bio (clients see this)', 'textarea'], ['color', 'Calendar color', 'color'], ['bookable', 'Takes bookings', 'bool', { hint: 'Off for front desk or admin staff' }], ['is_manager', 'Manager', 'bool', { hint: 'Can change settings, prices and everyone\'s hours' }]]}
      extra={(row) => row.id === user.staffId ? null : (
        <InviteLink key={row.id} label={has(row.id) ? 'Get a password reset link' : 'Get their sign-in link'} hint={has(row.id) ? null : 'They open the link, set a password, and they\'re in.'}
          onGet={() => api(`/admin/staff/${row.id}/invite`, { body: {} })} />
      )} />
  )
}

const save = async (notify, reload, body, msg = 'Saved') => { try { await api('/settings', { method: 'PATCH', body }); notify(msg); await reload() } catch (e) { notify(e.message, 'err') } }

function CityPicker({ onPick }) {
  const { notify } = useApp()
  const [q, setQ] = useState(''), [res, setRes] = useState(null), [busy, setBusy] = useState(false)
  const look = async (e) => { e?.preventDefault(); setBusy(true); try { setRes(await api('/geocode', { body: { q } })) } catch (x) { notify(x.message, 'err') } finally { setBusy(false) } }
  return (
    <div className="col" style={{ gap: 8 }}>
      <form className="row" onSubmit={look}><input className="input" placeholder="City or ZIP code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="City or ZIP code" /><button className="btn secondary" disabled={busy || q.trim().length < 2}>{busy ? 'Looking…' : 'Find'}</button></form>
      {res && (res.length ? <div className="card list">{res.map((r) => <button key={r.label + r.lat} type="button" className="item" onClick={() => { onPick(r); setRes(null); setQ('') }}><Icon n="pin" /><div className="grow"><div className="b">{r.label}</div><div className="xs muted">{r.tz}</div></div></button>)}</div> : <div className="note">No match. Try the nearest larger city.</div>)}
    </div>
  )
}

// Shrink an uploaded logo to at most 400px wide / 160px tall so it loads fast everywhere
const shrinkImage = (file) => new Promise((res, rej) => {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return rej(new Error('Use a PNG or JPG file'))
  const img = new Image(), url = URL.createObjectURL(file)
  img.onload = () => {
    const k = Math.min(1, 400 / img.width, 160 / img.height), c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url)
    res(c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9))
  }
  img.onerror = () => rej(new Error('That image couldn\'t be opened'))
  img.src = url
})

// Brand color and logo: what clients see
function BrandSection() {
  const { biz, notify, reload } = useApp()
  const [color, setColor] = useState(biz.brand?.color || '#0A7A8A')
  const [logo, setLogo] = useState(biz.brand?.logo || null)
  const [appName, setAppName] = useState(biz.brand?.appName || '')
  const [tint, setTint] = useState(biz.brand?.tint || '') // optional second (lighter) color: turns on the two-tone look
  const b = brandColors(color)
  const pick = (c, t = tint) => { setColor(c); applyTheme(c, t || null) }
  const pickTint = (t) => { setTint(t); applyTheme(color, t || null) }
  const upload = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setLogo(await shrinkImage(f)) } catch (x) { notify(x.message, 'err') } }
  const dirty = color !== (biz.brand?.color || '#0A7A8A') || logo !== (biz.brand?.logo || null) || appName.trim() !== (biz.brand?.appName || '') || tint !== (biz.brand?.tint || '')
  return (
    <section className="card pad col gap16">
      <div><div className="b">Your look</div><div className="sm muted">Your color and logo show on your clients' app, buttons and booking screens.</div></div>
      <div className="field"><label htmlFor="appname">App name <span className="muted">(optional)</span></label>
        <input id="appname" className="input" style={{ maxWidth: 320 }} maxLength={30} placeholder={biz.name} value={appName} onChange={(e) => setAppName(e.target.value)} />
        <span className="xs muted">What your members see on the sign-in screen, the browser tab and their phone's home screen. Leave it blank to use {biz.name}.</span></div>
      <div className="row wrap" style={{ gap: 10 }}>
        {BRAND_PRESETS.map(([n, c]) => <button key={c} type="button" className={`brand-sw ${color.toLowerCase() === c.toLowerCase() ? 'on' : ''}`} onClick={() => pick(c)} aria-label={n} title={n}><i style={{ background: c }} /><span>{n}</span></button>)}
        <label className="brand-sw custom" title="Your own color"><input type="color" value={color} onChange={(e) => pick(e.target.value)} aria-label="Custom color" /><span>Custom</span></label>
      </div>
      <div className="row wrap"><input className="input" style={{ width: 130, fontFamily: 'ui-monospace, Menlo, monospace' }} value={color} onChange={(e) => { const v = e.target.value.trim(); setColor(v); if (/^#[0-9a-f]{6}$/i.test(v)) applyTheme(v) }} aria-label="Color code" />
        {b.adjusted && /^#[0-9a-f]{6}$/i.test(color) && <span className="xs muted">That color is light, so text and buttons use a darker shade ({b.accent}) to stay readable outside.</span>}</div>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <label className="brand-sw custom" title="Second color"><input type="color" value={tint || '#00ADEF'} onChange={(e) => pickTint(e.target.value)} aria-label="Second color" /><span>{tint ? 'Second color' : 'Add a 2nd color'}</span></label>
        {tint && <button className="btn ghost sm" onClick={() => pickTint('')}>Remove 2nd color</button>}
        <span className="xs muted" style={{ flex: '1 1 220px' }}>Optional. With a second color the whole app uses your two colors and white instead of grays.</span>
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        <div className="brand-logo-box">{logo ? <img src={logo} alt="Your logo" /> : <BizMark biz={{ name: biz.name }} size={44} />}</div>
        <div className="col" style={{ gap: 6 }}>
          <label className="btn secondary sm" style={{ alignSelf: 'flex-start' }}><Icon n="plus" size={16} />{logo ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} hidden /></label>
          {logo && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setLogo(null)}>Remove logo</button>}
          <span className="xs muted">PNG or JPG. A wide logo on a clear background looks best. Without one, your first letter is used.</span>
        </div>
      </div>
      <div className="brand-preview">
        <div className="row" style={{ gap: 8 }}>{logo ? <img src={logo} alt="" style={{ height: 24 }} /> : <BizMark biz={{ name: biz.name }} size={24} />}<b className="sm">{appName.trim() || biz.name}</b></div>
        <div className="bp-card"><small>NEXT UP</small><div>Tue at 4:30 PM</div></div>
        <div className="btn block sm">Book a {biz.terms.lesson}</div>
      </div>
      <div className="row"><button className="btn" disabled={!dirty || !/^#[0-9a-f]{6}$/i.test(color)} onClick={() => save(notify, reload, { brand: { color, logo, appName: appName.trim() || null, tint: tint || '' } }, 'Look saved')}>Save look</button>{dirty && <button className="btn ghost" onClick={() => { pick(biz.brand?.color || '#0A7A8A'); setLogo(biz.brand?.logo || null); setAppName(biz.brand?.appName || ''); pickTint(biz.brand?.tint || '') }}>Undo</button>}</div>
    </section>
  )
}

function BusinessTab() {
  const { biz, notify, reload, origin, slug, demo } = useApp()
  const [f, setF] = useState({ name: biz.name, terms: { ...biz.terms }, policy: { ...biz.policy }, weather: { ...biz.weather }, levels: biz.levels.map((l) => ({ ...l })) })
  const setT = (k) => (e) => setF({ ...f, terms: { ...f.terms, [k]: e.target.value.toLowerCase() } })
  const setP = (k) => (e) => setF({ ...f, policy: { ...f.policy, [k]: e.target.value === '' ? '' : Number(e.target.value.replace(/\D/g, '')) } })
  const setW = (k, v) => setF({ ...f, weather: { ...f.weather, [k]: v } })
  const link = `${origin}/b/${slug}`
  return (
    <div className="col gap24">
      {!demo && (
        <section className="card pad col">
          <div className="b">Your booking link</div>
          <div className="sm muted">Share this with clients. They create their family's account and book from here. Put it in your email signature and your texts.</div>
          <div className="row"><input className="input" readOnly value={link} aria-label="Booking link" onFocus={(e) => e.target.select()} /><button className="btn secondary" onClick={async () => notify((await copyText(link)) ? 'Link copied' : 'Select the link and copy it')}><Icon n="copy" size={16} />Copy</button></div>
        </section>
      )}
      <BrandSection />
      <section className="card pad col gap16">
        <div className="field"><label htmlFor="bz-n">Business name</label><input id="bz-n" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="field"><label>Words you use</label>
          <div className="term-grid">
            {[['client', 'One client'], ['clients', 'Several'], ['lesson', 'One booking'], ['lessons', 'Several'], ['staff', 'One team member'], ['staffs', 'Several'], ['location', 'A place'], ['spot', 'A spot in it']].map(([k, l]) => <label key={k} className="xs muted col" style={{ gap: 4 }}>{l}<input className="input" value={f.terms[k] || ''} onChange={setT(k)} /></label>)}
          </div>
          <span className="xs muted">For example: swimmer / lesson / coach / pool / lane, or athlete / session / trainer / studio / station.</span>
        </div>
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => save(notify, reload, { name: f.name, terms: f.terms })}>Save</button>
      </section>

      <section className="card pad col gap16">
        <div><div className="b">Location, time zone and weather</div><div className="sm muted">{biz.city ? <>Set to <b>{biz.city}</b> · {biz.tz}</> : <>Time zone {biz.tz}. Add your city to show the forecast on outdoor bookings.</>}</div></div>
        <CityPicker onPick={(r) => save(notify, reload, { city: r.label, lat: r.lat, lon: r.lon, tz: r.tz }, `Location set to ${r.label}`)} />
        <div className="row between"><div><div className="b">Show the forecast on bookings</div><div className="sm muted">For outdoor pools, courts and fields</div></div><Switch on={!!f.weather.show} onChange={(v) => setW('show', v)} label="Show weather" /></div>
        {f.weather.show && <>
          <div className="row between"><div><div className="b">Warn about cold or windy weather for young kids</div><div className="sm muted">Flags time slots that fall outside your guideline</div></div><Switch on={!!f.weather.youngRule} onChange={(v) => setW('youngRule', v)} label="Young child weather rule" /></div>
          {f.weather.youngRule && <div className="row wrap sm">Ages <input className="input mini" inputMode="numeric" value={f.weather.youngAge} onChange={(e) => setW('youngAge', Number(e.target.value.replace(/\D/g, '')))} aria-label="Age" /> and under need <input className="input mini" inputMode="numeric" value={f.weather.minTemp} onChange={(e) => setW('minTemp', Number(e.target.value.replace(/\D/g, '')))} aria-label="Minimum temperature" />°F or warmer and wind under <input className="input mini" inputMode="numeric" value={f.weather.maxWind} onChange={(e) => setW('maxWind', Number(e.target.value.replace(/\D/g, '')))} aria-label="Maximum wind" /> mph</div>}
        </>}
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => save(notify, reload, { weather: f.weather })}>Save</button>
      </section>

      <section className="card pad col gap16">
        <div><div className="b">Booking rules for clients</div><div className="sm muted">Staff can always book, move and cancel anything.</div></div>
        <div className="row wrap sm">Clients can book up to <input className="input mini" inputMode="numeric" value={f.policy.bookAheadDays} onChange={setP('bookAheadDays')} aria-label="Days ahead" /> days ahead, and no later than <input className="input mini" inputMode="numeric" value={f.policy.minNoticeMin} onChange={setP('minNoticeMin')} aria-label="Minutes notice" /> minutes before the start.</div>
        <div className="row wrap sm">They can cancel online until <input className="input mini" inputMode="numeric" value={f.policy.cancelHours} onChange={setP('cancelHours')} aria-label="Cancel hours" /> hours before. Classes open <input className="input mini" inputMode="numeric" value={f.policy.classBookAheadDays} onChange={setP('classBookAheadDays')} aria-label="Class days ahead" /> days ahead.</div>
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => save(notify, reload, { policy: Object.fromEntries(Object.entries(f.policy).map(([k, v]) => [k, Number(v) || 0])) })}>Save</button>
      </section>

      <section className="card pad col gap16">
        <div><div className="b">Price levels</div><div className="sm muted">Use more than one if some team members charge more (for example Head coach and Instructor). Each person gets a level, and each level can have its own price.</div></div>
        {f.levels.map((l, i) => <div key={i} className="row"><input className="input" value={l.name} aria-label={`Level ${i + 1}`} onChange={(e) => setF({ ...f, levels: f.levels.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />{f.levels.length > 1 && <button className="iconbtn" aria-label="Remove level" onClick={() => setF({ ...f, levels: f.levels.filter((_, j) => j !== i) })}><Icon n="x" size={16} /></button>}</div>)}
        <div className="row"><button className="btn secondary sm" onClick={() => setF({ ...f, levels: [...f.levels, { name: '' }] })}><Icon n="plus" size={16} />Add a level</button><button className="btn sm" onClick={() => save(notify, reload, { levels: f.levels.filter((l) => l.name.trim()) })}>Save levels</button></div>
      </section>
    </div>
  )
}

function FeaturesTab() {
  const { biz, notify, reload } = useApp()
  const [info] = useApi('/settings')
  if (!info) return <Empty>Loading…</Empty>
  return (
    <section className="col">
      <div><h3>Features</h3><p className="sm muted" style={{ margin: '2px 0 0' }}>Turn on only what you use. Everything stays simple for clients, and nothing is lost when you turn something off.</p></div>
      <div className="card list">
        <div className="item between"><div><div className="b">Private {biz.terms.lessons}, families, hours and blocked time</div><div className="sm muted">Always on</div></div><Icon n="check" /></div>
        {Object.entries(info.featureList).map(([k, label]) => <div key={k} className="item between"><div className="b" style={{ fontWeight: 500 }}>{label}</div><Switch on={!!biz.features[k]} onChange={(v) => save(notify, reload, { features: { [k]: v } }, v ? 'Turned on' : 'Turned off')} label={label} /></div>)}
      </div>
    </section>
  )
}

function ConnectTab() {
  const { boot, demo } = useApp()
  const [out] = useApi('/outbox')
  const Row = ({ on, title, yes, no }) => <div className="item"><span className={`cdot ${on ? 'on' : ''}`} /><div className="grow"><div className="b">{title}</div><div className="sm muted">{on ? yes : no}</div></div><span className={`badge ${on ? 'good' : ''}`}>{on ? 'Connected' : 'Not connected'}</span></div>
  return (
    <section className="col gap16">
      <div><h3>Connections</h3><p className="sm muted" style={{ margin: '2px 0 0' }}>What this app can send by itself. Until a channel is connected, nothing is sent automatically, and every parent still has a Text / Call / Email button that uses your own phone.</p></div>
      <div className="card list">
        <Row on={boot.notify.email} title="Email confirmations" yes="Booked, moved and cancelled notices go out by email." no={demo ? 'Off in the demo.' : 'Needs an email sending key on the server (Resend). See DEPLOY.md.'} />
        <Row on={boot.notify.sms} title="Text confirmations" yes="Booked, moved and cancelled notices go out by text." no={demo ? 'Off in the demo.' : 'Needs a texting account on the server (Twilio). See DEPLOY.md.'} />
        <Row on={boot.google} title="Google Calendar two-way sync" yes="Each team member connects their own calendar under Hours." no={demo ? 'Off in the demo.' : 'Needs a Google client ID and secret on the server. See DEPLOY.md. The one-way calendar link under Hours works now.'} />
        <div className="item"><span className="cdot" /><div className="grow"><div className="b">Card payments</div><div className="sm muted">Not built yet. For now you mark each booking paid (cash, card reader, other) and the app keeps the tally.</div></div><span className="badge">Later</span></div>
      </div>
      {out?.length > 0 && <>
        <h3>Recent messages</h3>
        <div className="card list">{out.slice(0, 20).map((m) => <div key={m.id} className="item"><Icon n={m.channel === 'sms' ? 'msg' : 'mail'} /><div className="grow"><div className="sm b ellip">{m.subject || m.body.slice(0, 60)}</div><div className="xs muted">{m.to_addr} · {m.created_at?.replace('T', ' ')}</div></div><span className={`badge ${m.status === 'sent' ? 'good' : m.status === 'failed' ? 'bad' : ''}`}>{m.status === 'not_sent' ? 'not sent' : m.status}</span></div>)}</div>
      </>}
    </section>
  )
}

// ════════════ First-time setup for a new business ════════════
const STARTERS = {
  swim: [['30 minute private lesson', 30, '', ''], ['45 minute private lesson', 45, '', '']],
  training: [['60 minute session', 60, '', ''], ['30 minute session', 30, '', '']],
  lab: [['Performance assessment', 60, '', ''], ['Training session', 45, '', '']],
  racquet: [['60 minute private lesson', 60, '', ''], ['30 minute private lesson', 30, '', '']],
  wellness: [['60 minute appointment', 60, '', '']],
}
export function Onboarding() {
  const { biz, user, notify, reload, signOut, t } = useApp()
  const [step, setStep] = useState(1)
  const [city, setCity] = useState(null)
  const [loc, setLoc] = useState({ name: '', lanes: '' })
  const [svcs, setSvcs] = useState(() => (STARTERS[biz.kind] || [['60 minute appointment', 60, '', '']]).map(([name, duration, p1, p2]) => ({ name, duration, p1, p2 })))
  const [week, setWeek] = useState({ 0: [], 1: [[9 * 60, 17 * 60]], 2: [[9 * 60, 17 * 60]], 3: [[9 * 60, 17 * 60]], 4: [[9 * 60, 17 * 60]], 5: [[9 * 60, 17 * 60]], 6: [] })
  const [busy, setBusy] = useState(false)
  const setSvc = (i, k, v) => setSvcs(svcs.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const svcOk = svcs.filter((s) => s.name.trim()).every((s) => Number(s.duration) >= 5 && s.p1 !== '')
  const finish = async (skip) => {
    setBusy(true)
    try {
      if (!skip) {
        if (city) await api('/settings', { method: 'PATCH', body: { city: city.label, lat: city.lat, lon: city.lon, tz: city.tz } })
        await api('/admin/locations', { body: { name: loc.name.trim() || `Main ${t.location}`, lanes: Number(loc.lanes) || 0, spot_label: cap(t.spot) } })
        for (const s of svcs.filter((x) => x.name.trim())) await api('/admin/services', { body: { name: s.name.trim(), duration: Number(s.duration), tier: 'any', prices: { 1: Number(s.p1) || 0, ...(s.p2 !== '' ? { 2: Number(s.p2) } : {}) }, max_swimmers: s.p2 !== '' ? 4 : 1 } })
        await api(`/availability/${user.staffId}/weekly`, { method: 'PUT', body: { days: week } })
      }
      await api('/settings', { method: 'PATCH', body: { onboarded: true } })
      notify(skip ? 'You can finish setting up under Settings' : 'You\'re set up. Add your first family, or share your booking link.')
      await reload()
    } catch (e) { notify(e.message, 'err') } finally { setBusy(false) }
  }
  return (
    <div className="auth onboard">
      <div className="auth-box wide">
        <div className="steps" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        <p className="land-eyebrow" style={{ marginBottom: 6 }}>{biz.name} · step {step} of 3</p>
        {step === 1 && <>
          <h1 className="display sm">Where do you work?</h1>
          <p className="muted" style={{ margin: '6px 0 20px' }}>Your city sets the time zone and the weather forecast shown on bookings.</p>
          <div className="col gap16">
            {city ? <div className="note good row between"><span><b>{city.label}</b> · {city.tz}</span><button className="btn ghost sm" onClick={() => setCity(null)}>Change</button></div> : <CityPicker onPick={setCity} />}
            <div className="row wrap" style={{ alignItems: 'flex-start' }}>
              <div className="field grow" style={{ minWidth: 200 }}><label htmlFor="ob-l">Name of your main {t.location}</label><input id="ob-l" className="input" placeholder={`Main ${t.location}`} value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} /></div>
              <div className="field" style={{ width: 150 }}><label htmlFor="ob-s">{cap(t.spot)}s <span className="faint">(optional)</span></label><input id="ob-s" className="input" inputMode="numeric" placeholder="0" value={loc.lanes} onChange={(e) => setLoc({ ...loc, lanes: e.target.value.replace(/\D/g, '') })} /></div>
            </div>
          </div>
        </>}
        {step === 2 && <>
          <h1 className="display sm">What can people book?</h1>
          <p className="muted" style={{ margin: '6px 0 20px' }}>Start with one or two. You can add more, and set different prices per team member, under Settings.</p>
          <div className="col gap16">
            {svcs.map((s, i) => (
              <div key={i} className="card pad col">
                <div className="row"><input className="input grow" placeholder={`Name of the ${t.lesson}`} aria-label="Name" value={s.name} onChange={(e) => setSvc(i, 'name', e.target.value)} />{svcs.length > 1 && <button className="iconbtn" aria-label="Remove" onClick={() => setSvcs(svcs.filter((_, j) => j !== i))}><Icon n="x" size={16} /></button>}</div>
                <div className="row wrap sm"><input className="input mini" inputMode="numeric" aria-label="Minutes" value={s.duration} onChange={(e) => setSvc(i, 'duration', e.target.value.replace(/\D/g, ''))} /> minutes · $ <input className="input mini" inputMode="decimal" aria-label="Price" placeholder="price" value={s.p1} onChange={(e) => setSvc(i, 'p1', e.target.value.replace(/[^\d.]/g, ''))} /> for one · $ <input className="input mini" inputMode="decimal" aria-label="Shared price each" placeholder="optional" value={s.p2} onChange={(e) => setSvc(i, 'p2', e.target.value.replace(/[^\d.]/g, ''))} /> each if shared</div>
              </div>
            ))}
            <button className="btn secondary sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSvcs([...svcs, { name: '', duration: 30, p1: '', p2: '' }])}><Icon n="plus" size={16} />Add another</button>
          </div>
        </>}
        {step === 3 && <>
          <h1 className="display sm">When are you usually open?</h1>
          <p className="muted" style={{ margin: '6px 0 20px' }}>Your normal week. Changing a single day later takes two taps.</p>
          <div className="card list">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <div key={d} className="item week-row">
                <div className="week-day"><Switch on={week[d].length > 0} onChange={(v) => setWeek({ ...week, [d]: v ? [[9 * 60, 17 * 60]] : [] })} label={`${DAYS[d]} open`} /><span className="b">{DAYS[d]}</span></div>
                <div className="grow">{week[d].length ? <HoursEditor value={week[d]} onChange={(w) => setWeek({ ...week, [d]: w })} /> : <span className="muted sm">Off</span>}</div>
              </div>
            ))}
          </div>
        </>}
        <div className="row" style={{ marginTop: 24 }}>
          {step > 1 && <button className="btn secondary" onClick={() => setStep(step - 1)}>Back</button>}
          <div className="grow" />
          {step < 3 ? <button className="btn" disabled={step === 2 && !svcOk} onClick={() => setStep(step + 1)}>Continue</button> : <button className="btn" disabled={busy || !Object.values(week).every((w) => w.every(([a, b]) => b > a))} onClick={() => finish(false)}>{busy ? 'Saving…' : 'Finish'}</button>}
        </div>
        <div className="row between" style={{ marginTop: 16 }}><button className="btn ghost sm" disabled={busy} onClick={() => finish(true)}>Skip for now</button><button className="btn ghost sm" onClick={signOut}>Sign out</button></div>
      </div>
    </div>
  )
}
