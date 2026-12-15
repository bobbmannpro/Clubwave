import { useEffect, useMemo, useState } from 'react'
import { useApp, useApi, api, Icon, Avatar, Drawer, Modal, Empty, Switch, fmtDay, fmtTime, money, first } from '../ui/kit.jsx'
import { LessonDrawer, CreateLesson, SessionDrawer } from './Drawers.jsx'

const Head = ({ title, children }) => <div className="s-head"><h2 className="grow">{title}</h2>{children}</div>

// ════════════ Programs (classes + programs are one type) ════════════
export function ProgramsPage({ onCompose }) {
  const { boot, reload: reloadBoot } = useApp()
  const [pid, setPid] = useState(null)
  const [sid, setSid] = useState(null)
  const cats = [...new Set(boot.programs.map((p) => p.category))]
  return (
    <>
      <Head title="Programs & events" />
      <div className="s-page"><div className="s-page-in col">
        {!boot.programs.length && <Empty>No programs yet. Add camps, clinics, teams or events under Settings → Programs.</Empty>}
        {cats.map((c) => (
          <div key={c}><div className="section-title">{c}</div>
            <div className="card list">{boot.programs.filter((p) => p.category === c).map((p) => (
              <button key={p.id} className="item" onClick={() => setPid(p.id)}><div className="grow"><div className="b">{p.name}</div><div className="sm muted">Ages {p.ages_label} · {p.price ? money(p.price) : p.price_note || 'Free'}</div></div><Icon n="chev" /></button>
            ))}</div>
          </div>
        ))}
      </div></div>
      {pid && !sid && <ProgramDrawer id={pid} onClose={() => { setPid(null); reloadBoot() }} onSession={setSid} />}
      {sid && <SessionDrawer id={sid} onClose={() => setSid(null)} onCompose={onCompose} />}
    </>
  )
}

function ProgramDrawer({ id, onClose, onSession }) {
  const { notify } = useApp()
  const [p, reload] = useApi(`/programs/${id}`, [id])
  const [form, setForm] = useState(null)
  useEffect(() => { if (p) setForm({ name: p.name, category: p.category, price: p.price, description: p.description }) }, [p])
  if (!p || !form) return <Drawer title="Program" onClose={onClose}><Empty>Loading…</Empty></Drawer>
  const save = async () => { await api(`/programs/${id}`, { method: 'PATCH', body: { ...form, price: Number(form.price) || 0 } }); notify('Program saved'); reload() }
  return (
    <Drawer title={p.name} onClose={onClose} footer={<button className="btn block" onClick={save}>Save program</button>}>
      <div className="col gap16">
        <div className="field"><label htmlFor="pn">Name</label><input id="pn" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="row">
          <div className="field grow"><label htmlFor="pc">Shows under</label><select id="pc" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['Triathlon', 'Clinics', 'Swim Team', 'Masters', 'Camps'].map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field" style={{ width: 120 }}><label htmlFor="pp">Price</label><input id="pp" className="input" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="pd">Description</label><textarea id="pd" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div className="section-title" style={{ margin: 0 }}>Upcoming dates</div>
        {p.sessions.length ? <div className="card list">{p.sessions.map((s) => (
          <button key={s.id} className="item" onClick={() => onSession(s.id)}><div className="grow"><div className="b sm">{s.label} · {fmtDay(s.date)}</div><div className="xs muted">{fmtTime(s.start_min)} · {s.roster.length}/{s.capacity} registered</div></div><Icon n="chev" size={16} /></button>
        ))}</div> : <Empty>No upcoming dates.</Empty>}
      </div>
    </Drawer>
  )
}

// ════════════ Messages: campaigns from anywhere, easy recipients ════════════
const EMAIL_RE = /[^\s,;<>"'()]+@[^\s,;<>"'()]+\.[a-z]{2,}/gi
export function Messages({ preset, clearPreset }) {
  const [sent, reload] = useApi('/messages')
  const [composing, setComposing] = useState(!!preset)
  useEffect(() => { if (preset) setComposing(true) }, [preset])
  if (composing) return <Compose preset={preset} onClose={() => { setComposing(false); clearPreset(); reload() }} />
  return (
    <>
      <Head title="Messages"><button className="btn sm" onClick={() => setComposing(true)}><Icon n="plus" size={16} />New campaign</button></Head>
      <div className="s-page"><div className="s-page-in">
        {!sent ? <Empty>Loading…</Empty> : sent.length ? (
          <div className="card list">{sent.map((m) => (
            <div key={m.id} className="item"><Icon n={m.kind === 'window' ? 'storm' : 'mail'} /><div className="grow"><div className="b ellip">{m.subject}</div><div className="xs muted">{m.created_at?.slice(0, 16).replace('T', ' ')} · {m.recipient_count} recipients · {m.channels} · {m.sent_by}</div></div></div>
          ))}</div>
        ) : <Empty>No messages yet.</Empty>}
      </div></div>
    </>
  )
}

function Compose({ preset, onClose }) {
  const { boot, user, notify } = useApp()
  const [to, setTo] = useState(preset?.emails || [])
  const [draft, setDraft] = useState('')
  const [subject, setSubject] = useState(preset?.subject || '')
  const [body, setBody] = useState('')
  const [tagName, setTagName] = useState('')
  const [saveTag, setSaveTag] = useState(false)
  const [paste, setPaste] = useState(null)
  const [rosters] = useApi('/rosters')
  const add = (list) => setTo((cur) => [...new Set([...cur, ...list.map((e) => e.toLowerCase())])])
  const commit = () => { const m = draft.match(EMAIL_RE); if (m) { add(m); setDraft('') } }
  const addTag = async (t) => { const r = await api(`/tags/${t.id}`); add(r.emails) }
  const send = async () => {
    try { const r = await api('/messages', { body: { to, subject, body, by: user.name, saveAsTag: saveTag && tagName ? tagName : undefined } }); notify(`Sent to ${r.sent} recipients`); onClose() } catch (e) { notify(e.message, 'err') }
  }
  return (
    <>
      <Head title="New campaign"><button className="btn ghost sm" onClick={onClose}>Cancel</button><button className="btn sm" disabled={!to.length} onClick={send}><Icon n="send" size={16} />Send to {to.length}</button></Head>
      <div className="s-page"><div className="s-page-in col gap16" style={{ maxWidth: 720 }}>
        <div className="field"><label>To · {to.length} recipient{to.length === 1 ? '' : 's'}</label>
          <div className="emails" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
            {to.map((e) => <span key={e} className="echip">{e}<button onClick={() => setTo(to.filter((x) => x !== e))} aria-label={`Remove ${e}`}><Icon n="x" size={12} stroke={2.5} /></button></span>)}
            <input value={draft} placeholder={to.length ? 'Add more…' : 'Type or paste emails'} aria-label="Add email"
              onChange={(e) => { const v = e.target.value; if (/[\s,;]$/.test(v)) { const m = v.match(EMAIL_RE); if (m) { add(m); setDraft(''); return } } setDraft(v) }}
              onPaste={(e) => { const m = e.clipboardData.getData('text').match(EMAIL_RE); if (m && m.length > 1) { e.preventDefault(); add(m) } }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Backspace' && !draft && to.length) setTo(to.slice(0, -1)) }} onBlur={commit} />
          </div>
          <div className="row wrap"><button className="btn secondary sm" onClick={() => setPaste('')}><Icon n="paste" size={16} />Paste a list or Excel column</button>{to.length > 0 && <button className="btn ghost sm" onClick={() => setTo([])}>Clear all</button>}</div>
        </div>
        <div className="field"><label>Add a group in one tap</label>
          <div className="row wrap gap4">
            {(rosters || []).map((r) => <button key={r.id} className="pill" onClick={() => add(r.emails)}><Icon n="users" size={14} />&nbsp;{r.name} · {r.emails.length}</button>)}
            {boot.tags.map((t) => <button key={t.id} className="pill" onClick={() => addTag(t)}><Icon n="tag" size={14} />&nbsp;{t.name} · {t.count}</button>)}
          </div>
        </div>
        <div className="field"><label htmlFor="cs">Subject</label><input id="cs" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Cyclones meet this Saturday" /></div>
        <div className="field"><label htmlFor="cb">Message</label><textarea id="cb" className="input" rows={10} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message…" /></div>
        <div className="card pad col">
          <div className="row between"><span className="b">Save these recipients as a tag</span><Switch on={saveTag} onChange={setSaveTag} label="Save as tag" /></div>
          {saveTag && <input className="input" placeholder="Tag name, e.g. Fall clinic parents" value={tagName} onChange={(e) => setTagName(e.target.value)} aria-label="Tag name" />}
        </div>
      </div></div>
      {paste != null && (
        <Modal onClose={() => setPaste(null)}>
          <div className="col gap16" style={{ padding: 20 }}>
            <h2>Paste emails</h2>
            <p className="sm muted" style={{ margin: 0 }}>Paste anything: a column from Excel, a comma-separated list, or a block of text. The email addresses are picked out for you.</p>
            <textarea className="input" rows={8} autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'jane@example.com\nmike@example.com'} aria-label="Pasted emails" />
            <div className="row"><span className="grow sm muted">{(paste.match(EMAIL_RE) || []).length} emails found</span><button className="btn secondary" onClick={() => setPaste(null)}>Cancel</button><button className="btn" onClick={() => { add(paste.match(EMAIL_RE) || []); setPaste(null) }}>Add</button></div>
          </div>
        </Modal>
      )}
    </>
  )
}

// Membership & billing inside the member drawer: plan, freeze/unfreeze, collect balance, recent charges
export function MembershipPanel({ familyId }) {
  const { boot, user, notify } = useApp()
  const [b, reload] = useApi(`/families/${familyId}/billing`, [familyId])
  const [plans] = useApi('/plans')
  const [freezing, setFreezing] = useState(false)
  const [until, setUntil] = useState('')
  if (!b || !plans) return null
  const act = async (path, body, msg) => { try { await api(path, { body: { ...body, by: user.name } }); notify(msg); setFreezing(false); reload() } catch (e) { notify(e.message, 'err') } }
  const due = b.rows.filter((r) => r.status === 'due')
  return (
    <>
      <div className="section-title" style={{ margin: 0 }}>Membership & billing</div>
      <div className="card pad col gap16">
        <div className="row wrap gap16">
          <div className="field grow" style={{ minWidth: 160 }}><label htmlFor="mp">Plan</label>
            <select id="mp" className="input" value={b.plan?.id || ''} onChange={(e) => act(`/members/${familyId}/plan`, { planId: e.target.value }, 'Plan updated')}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}{p.monthly ? ` · $${p.monthly}/mo` : ''}</option>)}</select></div>
          <div className="field"><label>Status</label><span className={`badge ${b.status === 'active' ? 'good' : 'warn'}`} style={{ alignSelf: 'flex-start', marginTop: 10 }}>{b.status}{b.freeze_until ? ` until ${b.freeze_until}` : ''}</span></div>
        </div>
        {b.plan?.monthly > 0 && <div className="row wrap gap4">
          {b.status === 'frozen' ? <button className="btn secondary sm" onClick={() => act(`/members/${familyId}/unfreeze`, {}, 'Membership unfrozen')}>Unfreeze</button>
            : !freezing && <button className="btn secondary sm" onClick={() => setFreezing(true)}>Freeze membership</button>}
          {b.status !== 'cancelled' && <button className="btn ghost sm" onClick={() => act(`/members/${familyId}/cancel`, {}, 'Membership cancelled')}>Cancel membership</button>}
        </div>}
        {freezing && <div className="row wrap gap4"><input type="date" className="input" style={{ width: 'auto' }} min={boot.today} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Freeze until" /><button className="btn sm" disabled={!until} onClick={() => act(`/members/${familyId}/freeze`, { until }, `Frozen until ${until} · $15/mo hold fee`)}>Freeze</button><button className="btn ghost sm" onClick={() => setFreezing(false)}>Never mind</button></div>}
        {due.map((r) => <div key={r.id} className="note bad row between"><span><b>Due ${r.amount}</b> · {r.description}</span><button className="btn sm" onClick={() => act(`/invoices/${r.id}/pay`, {}, `Marked $${r.amount} as collected`)}>Mark collected</button></div>)}
        <div className="col" style={{ gap: 4 }}>
          <span className="xs muted">Recent charges</span>
          {b.rows.filter((r) => r.status !== 'scheduled').slice(0, 6).map((r) => <div key={r.kind + r.id} className="row between sm"><span className="ellip" style={{ minWidth: 0 }}>{r.date.slice(5)} · {r.description}</span><span className="b">${Number(r.amount).toFixed(2).replace(/\.00$/, '')}</span></div>)}
        </div>
      </div>
    </>
  )
}
