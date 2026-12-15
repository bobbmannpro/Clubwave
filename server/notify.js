// Email and text messages. Nothing is sent unless a provider is connected with environment variables:
//   Email (Resend):  RESEND_API_KEY, EMAIL_FROM   (e.g. "Bookings <bookings@yourdomain.com>")
//   Text  (Twilio):  TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM
// Every message is recorded in the outbox table with what really happened (sent / failed / not_sent).
import { fmtTime, stamp } from './dates.js'

export const channels = () => ({
  email: !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
  sms: !!(process.env.TWILIO_SID && process.env.TWILIO_TOKEN && process.env.TWILIO_FROM),
})

async function sendEmail(to, subject, body) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text: body }) })
  if (!r.ok) throw new Error(`Email provider said ${r.status}`)
}
async function sendSms(to, body) {
  const digits = String(to).replace(/\D/g, ''); const num = digits.length === 10 ? `+1${digits}` : `+${digits}`
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_SID}/Messages.json`, { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: 'Basic ' + Buffer.from(`${process.env.TWILIO_SID}:${process.env.TWILIO_TOKEN}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: num, From: process.env.TWILIO_FROM, Body: body }) })
  if (!r.ok) throw new Error(`Text provider said ${r.status}`)
}

// Records the message, sends it if that channel is connected, and never throws.
export async function deliver(db, { channel, to, subject = '', body, familyId = null }) {
  if (!to) return 'skipped'
  const on = channels()[channel]
  const id = Number(db.prepare('INSERT INTO outbox (channel,to_addr,subject,body,status,family_id,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(channel, to, subject, body, on ? 'sending' : 'not_sent', familyId, stamp()).lastInsertRowid)
  if (!on) return 'not_sent'
  try {
    if (channel === 'email') await sendEmail(to, subject, body); else await sendSms(to, body)
    db.prepare("UPDATE outbox SET status='sent', sent_at=? WHERE id=?").run(stamp(), id); return 'sent'
  } catch (e) { db.prepare("UPDATE outbox SET status='failed', error=? WHERE id=?").run(String(e.message).slice(0, 200), id); return 'failed' }
}

const dayLabel = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

// Tell each family about a booked / moved / cancelled lesson (only on connected channels; demo never sends)
export function lessonNotice(tenant, lessonIds, kind) {
  if (tenant.demo) return
  const on = channels(); if (!on.email && !on.sms) return
  const db = tenant.db, biz = tenant.settings.name
  const fams = new Map()
  for (const id of lessonIds) {
    const l = db.prepare('SELECT l.*, s.name AS service, st.name AS staff, p.name AS place FROM lessons l LEFT JOIN services s ON s.id=l.service_id LEFT JOIN staff st ON st.id=l.staff_id LEFT JOIN pools p ON p.id=l.pool_id WHERE l.id=?').get(id)
    if (!l) continue
    for (const w of db.prepare('SELECT s.name, f.id, f.parent, f.email, f.phone FROM lesson_swimmers ls JOIN swimmers s ON s.id=ls.swimmer_id JOIN families f ON f.id=s.family_id WHERE ls.lesson_id=?').all(id)) {
      const f = fams.get(w.id) || { ...w, lines: [] }
      f.lines.push(`${w.name}: ${l.service || 'Appointment'} with ${l.staff}, ${dayLabel(l.date)} at ${fmtTime(l.start_min)}${l.place ? ` (${l.place})` : ''}`)
      fams.set(w.id, f)
    }
  }
  const head = { booked: 'Booked', moved: 'New time', cancelled: 'Cancelled' }[kind] || 'Update'
  for (const f of fams.values()) {
    const lines = [...new Set(f.lines)], more = lines.length > 3 ? `\n…and ${lines.length - 3} more` : ''
    const text = `${head}:\n${lines.slice(0, 3).join('\n')}${more}\n\n${biz}`
    if (on.email && f.email) deliver(db, { channel: 'email', to: f.email, subject: `${head}: ${biz}`, body: text, familyId: f.id })
    if (on.sms && f.phone) deliver(db, { channel: 'sms', to: f.phone, body: text, familyId: f.id })
  }
}
