// Clubwave club-wide features: memberships & billing, spa booking, front desk check-in + POS, owner dashboard.
// Kept separate from the swim code. Made-up data only.

export const CLUB_SCHEMA = `
CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, name TEXT, monthly REAL, includes TEXT, member INTEGER DEFAULT 1, sort INTEGER);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, family_id INTEGER, date TEXT, dept TEXT, description TEXT, amount REAL,
  status TEXT DEFAULT 'paid', created_by TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS spa_services (id TEXT PRIMARY KEY, name TEXT, category TEXT, duration INTEGER, price REAL, description TEXT, sort INTEGER);
CREATE TABLE IF NOT EXISTS spa_staff (id TEXT PRIMARY KEY, name TEXT, title TEXT, color TEXT, skills TEXT);
CREATE TABLE IF NOT EXISTS spa_rooms (id TEXT PRIMARY KEY, name TEXT, kind TEXT);
CREATE TABLE IF NOT EXISTS spa_bookings (
  id INTEGER PRIMARY KEY, date TEXT, start_min INTEGER, duration INTEGER, service_id TEXT, therapist_id TEXT, room_id TEXT,
  family_id INTEGER, person TEXT, price REAL, status TEXT DEFAULT 'booked', created_at TEXT
);
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT, category TEXT, price REAL, sort INTEGER);
CREATE TABLE IF NOT EXISTS checkins (id INTEGER PRIMARY KEY, family_id INTEGER, person TEXT, date TEXT, at_min INTEGER, by TEXT);
`

const PLANS = [
  ['individual', 'Individual', 189, 'Fitness center, group exercise, pools & lap lanes, swim programs', 1, 1],
  ['couple', 'Couple', 299, 'Everything in Individual for two adults', 1, 2],
  ['family', 'Family', 369, 'Everything for the whole household, kids included', 1, 3],
  ['lessons', 'Lessons only', 0, 'Non-member: swim and tennis lessons only', 0, 4],
]
const SPA = [
  ['m60', 'Signature Massage', 'Massage', 60, 140, 'Swedish or deep tissue, pressure to your liking.', 1],
  ['m90', 'Signature Massage', 'Massage', 90, 195, 'Extra time on the areas that need it most.', 2],
  ['sport', 'Sports Recovery Massage', 'Massage', 60, 155, 'Targeted work for training and race recovery.', 3],
  ['facial', 'Classic Facial', 'Skin', 50, 125, 'Cleanse, exfoliate, mask and hydrate.', 4],
  ['stretch', 'Assisted Stretch', 'Recovery', 30, 65, 'One-on-one assisted stretching with a therapist.', 5],
  ['mani', 'Manicure', 'Nails', 30, 45, 'Shape, cuticle care and polish.', 6],
]
const SPA_STAFF = [
  ['ah', 'Alana Hughes', 'Licensed massage therapist', '#b45309', 'Massage,Recovery'],
  ['rv', 'Rafael Vega', 'Licensed massage therapist', '#0f766e', 'Massage,Recovery'],
  ['jw', 'Jess Whitfield', 'Esthetician', '#be185d', 'Skin,Nails'],
]
const ROOMS = [['r1', 'Treatment Room 1', 'treatment'], ['r2', 'Treatment Room 2', 'treatment'], ['r3', 'Treatment Room 3', 'treatment'], ['n1', 'Nail Station', 'nails']]
const PRODUCTS = [
  ['smoothie', 'Recovery Smoothie', 'cafe', 9, 1], ['coffee', 'Cold Brew', 'cafe', 5, 2], ['bar', 'Protein Bar', 'cafe', 4, 3], ['water', 'Bottled Water', 'cafe', 2.5, 4],
  ['bowl', 'Açaí Bowl', 'cafe', 12, 5], ['goggles', 'Swim Goggles', 'retail', 24, 6], ['cap', 'Silicone Swim Cap', 'retail', 15, 7], ['towel', 'Club Towel', 'retail', 30, 8],
  ['tee', 'Club T-Shirt', 'retail', 28, 9], ['bottle', 'Water Bottle', 'retail', 22, 10],
]
const SPA_OPEN = 9 * 60, SPA_CLOSE = 19 * 60

export function seedClub(db, { today, addDays, dow }) {
  const ins = (sql) => db.prepare(sql)
  const p = ins('INSERT INTO plans (id,name,monthly,includes,member,sort) VALUES (?,?,?,?,?,?)'); for (const r of PLANS) p.run(...r)
  const s = ins('INSERT INTO spa_services (id,name,category,duration,price,description,sort) VALUES (?,?,?,?,?,?,?)'); for (const r of SPA) s.run(...r)
  const st = ins('INSERT INTO spa_staff (id,name,title,color,skills) VALUES (?,?,?,?,?)'); for (const r of SPA_STAFF) st.run(...r)
  const rm = ins('INSERT INTO spa_rooms (id,name,kind) VALUES (?,?,?)'); for (const r of ROOMS) rm.run(...r)
  const pr = ins('INSERT INTO products (id,name,category,price,sort) VALUES (?,?,?,?,?)'); for (const r of PRODUCTS) pr.run(...r)

  // Plans: non-members → lessons only; families with kids → Family; one adult → Individual; a few couples
  const fams = db.prepare('SELECT f.*, (SELECT count(*) FROM swimmers s WHERE s.family_id=f.id) n FROM families f').all()
  const T = today(), rnd = mulberry(7)
  const setPlan = db.prepare('UPDATE families SET plan_id=?, status=?, renews_on=? WHERE id=?')
  fams.forEach((f, i) => {
    const plan = f.member_type === 'nonmember' ? 'lessons' : f.n >= 2 ? 'family' : i % 4 === 0 ? 'couple' : f.n === 1 ? 'individual' : 'family'
    setPlan.run(plan, plan !== 'lessons' && i % 11 === 3 ? 'frozen' : 'active', firstOfNextMonth(T), f.id)
  })
  const inv = ins('INSERT INTO invoices (family_id,date,dept,description,amount,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)')
  // Monthly dues for the last two months; one family still owes this month
  const plans = Object.fromEntries(PLANS.map((r) => [r[0], r]))
  for (const f of db.prepare('SELECT * FROM families').all()) {
    const pl = plans[f.plan_id]; if (!pl || !pl[2]) continue
    for (const m of [firstOfMonth(addDays(T, -32)), firstOfMonth(T)]) {
      if (m > T) continue
      inv.run(f.id, m, 'dues', `${pl[1]} membership · ${monthName(m)}`, f.status === 'frozen' ? 15 : pl[2], f.id % 9 === 2 && m === firstOfMonth(T) ? 'due' : 'paid', 'Auto billing', m + 'T06:00')
    }
  }
  // Spa bookings: past 30 days + next 7 days
  const sb = ins('INSERT INTO spa_bookings (date,start_min,duration,service_id,therapist_id,room_id,family_id,person,price,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  const members = db.prepare("SELECT * FROM families WHERE member_type='member'").all()
  for (let off = -30; off <= 7; off++) {
    const d = addDays(T, off); if (dow(d) === 0) continue
    const busy = {}
    for (let k = 0; k < 3 + Math.floor(rnd() * 4); k++) {
      const svc = SPA[Math.floor(rnd() * SPA.length)], th = SPA_STAFF.find((x) => x[4].includes(svc[2])) && SPA_STAFF.filter((x) => x[4].includes(svc[2]))[Math.floor(rnd() * 2) % SPA_STAFF.filter((x) => x[4].includes(svc[2])).length]
      const start = SPA_OPEN + Math.floor(rnd() * 16) * 30
      if (start + svc[3] > SPA_CLOSE || busy[th[0] + start]) continue
      busy[th[0] + start] = 1
      const f = members[Math.floor(rnd() * members.length)]
      const room = svc[2] === 'Nails' ? 'n1' : ['r1', 'r2', 'r3'][k % 3]
      sb.run(d, start, svc[3], svc[0], th[0], room, f.id, f.parent, svc[4], 'booked', T + 'T08:00')
    }
  }
  // Café / retail sales over the last 30 days
  for (let off = -30; off <= 0; off++) {
    const d = addDays(T, off)
    for (let k = 0; k < 4 + Math.floor(rnd() * 6); k++) {
      const pd = PRODUCTS[Math.floor(rnd() * PRODUCTS.length)], f = members[Math.floor(rnd() * members.length)], q = 1 + Math.floor(rnd() * 2)
      inv.run(f.id, d, pd[2], `${q} × ${pd[1]}`, pd[3] * q, 'paid', 'Front desk', d + 'T12:00')
    }
  }
  // Check-ins over the last 14 days (and a few this morning)
  // A few active members haven't been in for weeks, so the dashboard's "at risk" list has something to show
  const ci = ins('INSERT INTO checkins (family_id,person,date,at_min,by) VALUES (?,?,?,?,?)')
  const regulars = members.filter((_, i) => i % 6 !== 1)
  for (const f of members.filter((_, i) => i % 6 === 1)) ci.run(f.id, f.parent, addDays(T, -18 - (f.id % 9)), 7 * 60, 'Front desk')
  for (let off = -14; off <= 0; off++) {
    const d = addDays(T, off)
    for (let k = 0; k < (off === 0 ? 9 : 18 + Math.floor(rnd() * 14)); k++) { const f = regulars[Math.floor(rnd() * regulars.length)]; ci.run(f.id, f.parent, d, 6 * 60 + Math.floor(rnd() * 14 * 60), 'Front desk') }
  }
}

export function clubRoutes({ route, all, get, run, tx, bad, log, today, addDays, nowMin, fmtTime, dow }) {
  const stamp = () => new Date().toISOString().slice(0, 16)
  const money2 = (n) => Math.round(n * 100) / 100
  const fam = (id) => get('SELECT * FROM families WHERE id=?', id) || bad('Account not found')

  // ---------- Memberships & billing ----------
  route('GET', '/api/plans', () => all('SELECT * FROM plans ORDER BY sort'))
  // Statement = invoices + swim lessons + programs + spa, newest first
  const statement = (fid, from) => {
    const rows = [
      ...all('SELECT id, date, dept, description, amount, status FROM invoices WHERE family_id=? AND date>=?', fid, from).map((r) => ({ ...r, kind: 'invoice' })),
      ...all(`SELECT l.id, l.date, 'swim' AS dept, s.name || ' · ' || (SELECT group_concat(w.name, ', ') FROM lesson_swimmers x JOIN swimmers w ON w.id=x.swimmer_id WHERE x.lesson_id=l.id) AS description,
        l.price_each * (SELECT count(*) FROM lesson_swimmers x WHERE x.lesson_id=l.id) AS amount, CASE WHEN l.date<? THEN 'paid' ELSE 'scheduled' END AS status
        FROM lessons l JOIN services s ON s.id=l.service_id WHERE l.status!='cancelled' AND l.date>=? AND l.id IN (SELECT lesson_id FROM lesson_swimmers x JOIN swimmers w ON w.id=x.swimmer_id WHERE w.family_id=?)`, today(), from, fid).map((r) => ({ ...r, kind: 'lesson' })),
      ...all(`SELECT b.id, b.date, 'spa' AS dept, s.name || ' (' || s.duration || ' min)' AS description, b.price AS amount, CASE WHEN b.date<? THEN 'paid' ELSE 'scheduled' END AS status
        FROM spa_bookings b JOIN spa_services s ON s.id=b.service_id WHERE b.family_id=? AND b.status='booked' AND b.date>=?`, today(), fid, from).map((r) => ({ ...r, kind: 'spa' })),
    ].filter((r) => r.amount > 0)
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  }
  route('GET', '/api/families/:id/billing', (q, p) => {
    const f = fam(p.id), plan = get('SELECT * FROM plans WHERE id=?', f.plan_id)
    const rows = statement(f.id, addDays(today(), -60))
    const due = get("SELECT coalesce(sum(amount),0) s FROM invoices WHERE family_id=? AND status='due'", f.id).s
    return { plan, status: f.status, renews_on: f.renews_on, freeze_until: f.freeze_until, card: null, balance: money2(due), rows }
  })
  route('GET', '/api/members', () => all(`SELECT f.id, f.parent, f.email, f.phone, f.plan_id, f.status, f.renews_on, f.member_type, f.member_since, p.name AS plan, p.monthly,
      (SELECT group_concat(name, ', ') FROM swimmers w WHERE w.family_id=f.id) AS swimmers,
      (SELECT coalesce(sum(amount),0) FROM invoices i WHERE i.family_id=f.id AND i.status='due') AS balance,
      (SELECT max(date) FROM checkins c WHERE c.family_id=f.id) AS last_visit,
      (SELECT count(*) FROM checkins c WHERE c.family_id=f.id AND c.date>=?) AS visits_30
    FROM families f LEFT JOIN plans p ON p.id=f.plan_id ORDER BY f.parent`, addDays(today(), -30)))
  route('POST', '/api/members/:id/plan', (q, p, b) => {
    const f = fam(p.id), pl = get('SELECT * FROM plans WHERE id=?', b.planId) || bad('Unknown plan')
    run('UPDATE families SET plan_id=?, member_type=?, status=? WHERE id=?', pl.id, pl.member ? 'member' : 'nonmember', 'active', f.id)
    log(b.by, `${f.parent}: plan changed to ${pl.name}`); return { ok: true }
  })
  route('POST', '/api/members/:id/freeze', (q, p, b) => {
    const f = fam(p.id); if (f.plan_id === 'lessons') bad('Lessons-only accounts have no membership to freeze')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.until || '') || b.until <= today()) bad('Pick a date to unfreeze on')
    run("UPDATE families SET status='frozen', freeze_until=? WHERE id=?", b.until, f.id)
    log(b.by, `${f.parent}: membership frozen until ${b.until} ($15/mo hold fee)`); return { ok: true }
  })
  route('POST', '/api/members/:id/unfreeze', (q, p, b) => { const f = fam(p.id); run("UPDATE families SET status='active', freeze_until=NULL WHERE id=?", f.id); log(b.by, `${f.parent}: membership unfrozen`); return { ok: true } })
  route('POST', '/api/members/:id/cancel', (q, p, b) => { const f = fam(p.id); run("UPDATE families SET status='cancelled' WHERE id=?", f.id); log(b.by, `${f.parent}: membership cancelled`); return { ok: true } })
  route('POST', '/api/invoices/:id/pay', (q, p, b) => {
    const i = get('SELECT * FROM invoices WHERE id=?', p.id) || bad('Invoice not found'); const f = fam(i.family_id)
    run("UPDATE invoices SET status='paid' WHERE id=?", i.id); log(b.by, `Collected $${i.amount} from ${f.parent}`); return { ok: true }
  })

  // ---------- Spa ----------
  const svcOf = (id) => get('SELECT * FROM spa_services WHERE id=?', id) || bad('Unknown service')
  const therapistsFor = (svc) => all('SELECT * FROM spa_staff').filter((t) => t.skills.split(',').includes(svc.category))
  const roomsFor = (svc) => all('SELECT * FROM spa_rooms WHERE kind=?', svc.category === 'Nails' ? 'nails' : 'treatment')
  const busy = (col, id, date, start, dur, ignore) => !!get(`SELECT 1 FROM spa_bookings WHERE ${col}=? AND date=? AND status='booked' AND id!=? AND start_min<? AND start_min+duration+10>?`, id, date, ignore || 0, start + dur + 10, start)
  // Open start times for a service on a date, with which therapists are free (10 min turnover between guests)
  const spaOpen = (svc, date, therapistId) => {
    const out = []
    for (let m = SPA_OPEN; m + svc.duration <= SPA_CLOSE; m += 15) {
      if (date === today() && m <= nowMin() + 30) continue
      const room = roomsFor(svc).find((r) => !busy('room_id', r.id, date, m, svc.duration))
      if (!room) continue
      const free = therapistsFor(svc).filter((t) => (!therapistId || t.id === therapistId) && !busy('therapist_id', t.id, date, m, svc.duration)).map((t) => t.id)
      if (free.length) out.push({ start: m, therapists: free })
    }
    return out
  }
  route('GET', '/api/spa', () => ({ services: all('SELECT * FROM spa_services ORDER BY sort'), staff: all('SELECT * FROM spa_staff'), rooms: all('SELECT * FROM spa_rooms') }))
  route('GET', '/api/spa/open', (q) => (dow(q.date) === 0 ? [] : spaOpen(svcOf(q.serviceId), q.date, q.therapistId)))
  route('POST', '/api/spa/book', (q, p, b) => {
    const svc = svcOf(b.serviceId), f = fam(b.familyId)
    if (f.member_type === 'nonmember') bad('The spa is for club members. Schedule a tour to learn about membership.')
    if (f.status === 'frozen' || f.status === 'cancelled') bad(`This membership is ${f.status}. Talk to the front desk.`)
    if (dow(b.date) === 0) bad('The spa is closed on Sundays')
    const slot = spaOpen(svc, b.date, b.therapistId).find((s) => s.start === +b.start) || bad('That time was just taken. Pick another.')
    const th = b.therapistId || slot.therapists[0]
    const room = roomsFor(svc).find((r) => !busy('room_id', r.id, b.date, +b.start, svc.duration))
    const id = Number(run('INSERT INTO spa_bookings (date,start_min,duration,service_id,therapist_id,room_id,family_id,person,price,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      b.date, +b.start, svc.duration, svc.id, th, room.id, f.id, b.person || f.parent, svc.price, 'booked', stamp()).lastInsertRowid)
    log(b.by || f.parent, `Spa booked: ${svc.name} ${b.date} ${fmtTime(+b.start)}`)
    return get('SELECT * FROM spa_bookings WHERE id=?', id)
  })
  route('POST', '/api/spa/:id/cancel', (q, p, b) => { run("UPDATE spa_bookings SET status='cancelled' WHERE id=?", p.id); log(b.by, `Spa booking ${p.id} cancelled`); return { ok: true } })
  route('GET', '/api/spa/day', (q) => all(`SELECT b.*, s.name AS service, s.category, f.phone, f.member_type FROM spa_bookings b JOIN spa_services s ON s.id=b.service_id JOIN families f ON f.id=b.family_id
    WHERE b.date=? AND b.status='booked' ORDER BY b.start_min`, q.date || today()))
  route('GET', '/api/families/:id/spa', (q, p) => all(`SELECT b.*, s.name AS service FROM spa_bookings b JOIN spa_services s ON s.id=b.service_id WHERE b.family_id=? AND b.date>=? AND b.status='booked' ORDER BY b.date, b.start_min`, p.id, today()))

  // ---------- Front desk: check-in + POS ----------
  const alertsFor = (f) => {
    const a = []
    if (f.status === 'frozen') a.push({ level: 'bad', text: `Membership frozen${f.freeze_until ? ` until ${f.freeze_until}` : ''}` })
    if (f.status === 'cancelled') a.push({ level: 'bad', text: 'Membership cancelled' })
    if (f.member_type === 'nonmember') a.push({ level: 'warn', text: 'Lessons only: swim/tennis lessons today, no club access' })
    const due = get("SELECT coalesce(sum(amount),0) s FROM invoices WHERE family_id=? AND status='due'", f.id).s
    if (due > 0) a.push({ level: 'bad', text: `Balance due $${money2(due)}` })
    return a
  }
  const todayFor = (fid) => {
    const T = today()
    return [
      ...all(`SELECT l.start_min, s.name AS what FROM lessons l JOIN services s ON s.id=l.service_id WHERE l.date=? AND l.status!='cancelled' AND l.id IN (SELECT lesson_id FROM lesson_swimmers x JOIN swimmers w ON w.id=x.swimmer_id WHERE w.family_id=?)`, T, fid),
      ...all(`SELECT c.start_min, c.name AS what FROM gx_bookings b JOIN gx_classes c ON c.id=b.class_id WHERE b.date=? AND b.family_id=? AND b.status='booked'`, T, fid),
      ...all(`SELECT b.start_min, s.name AS what FROM spa_bookings b JOIN spa_services s ON s.id=b.service_id WHERE b.date=? AND b.family_id=? AND b.status='booked'`, T, fid),
    ].sort((a, b) => a.start_min - b.start_min).map((x) => ({ ...x, time: fmtTime(x.start_min) }))
  }
  route('GET', '/api/frontdesk/search', (q) => {
    const s = String(q.q || '').trim().toLowerCase(); if (s.length < 2) return []
    const digits = s.replace(/\D/g, '')
    return all(`SELECT DISTINCT f.* FROM families f LEFT JOIN swimmers w ON w.family_id=f.id WHERE lower(f.parent) LIKE ? OR lower(f.email) LIKE ? OR lower(w.name) LIKE ?
      ${digits.length >= 3 ? "OR replace(replace(replace(replace(f.phone,'(',''),')',''),'-',''),' ','') LIKE ?" : ''} LIMIT 8`, `%${s}%`, `%${s}%`, `%${s}%`, ...(digits.length >= 3 ? [`%${digits}%`] : []))
      .map((f) => ({ id: f.id, parent: f.parent, phone: f.phone, email: f.email, plan: get('SELECT name FROM plans WHERE id=?', f.plan_id)?.name, status: f.status, member_type: f.member_type,
        people: all('SELECT name, birth_year FROM swimmers WHERE family_id=?', f.id), alerts: alertsFor(f), today: todayFor(f.id),
        checkedIn: !!get('SELECT 1 FROM checkins WHERE family_id=? AND date=?', f.id, today()) }))
  })
  route('POST', '/api/checkin', (q, p, b) => {
    const f = fam(b.familyId)
    run('INSERT INTO checkins (family_id,person,date,at_min,by) VALUES (?,?,?,?,?)', f.id, b.person || f.parent, today(), nowMin(), b.by || 'Front desk')
    return { ok: true, alerts: alertsFor(f) }
  })
  route('GET', '/api/checkins', (q) => all(`SELECT c.*, f.member_type, f.status, p.name AS plan FROM checkins c JOIN families f ON f.id=c.family_id LEFT JOIN plans p ON p.id=f.plan_id WHERE c.date=? ORDER BY c.at_min DESC LIMIT 60`, q.date || today()))
  route('GET', '/api/products', () => all('SELECT * FROM products ORDER BY sort'))
  route('POST', '/api/pos/sale', (q, p, b) => {
    const items = (b.items || []).filter((i) => i.qty > 0)
    if (!items.length) bad('Add something to the sale')
    const f = b.familyId ? fam(b.familyId) : null
    if (b.pay === 'account' && !f) bad('Pick a member to charge to their account')
    let total = 0
    tx(() => { for (const it of items) {
      const pd = get('SELECT * FROM products WHERE id=?', it.id) || bad('Unknown item')
      total += pd.price * it.qty
      run('INSERT INTO invoices (family_id,date,dept,description,amount,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)', f?.id ?? null, today(), pd.category, `${it.qty} × ${pd.name}`, pd.price * it.qty, 'paid', b.by || 'Front desk', stamp())
    } })
    log(b.by, `Sale $${money2(total)}${f ? ` · ${f.parent}` : ' · walk-in'} (${b.pay})`)
    return { total: money2(total) }
  })

  // ---------- Owner dashboard ----------
  route('GET', '/api/dashboard', (q) => {
    const days = Math.min(+q.days || 30, 90), T = today(), from = addDays(T, -(days - 1))
    const series = Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), swim: 0, spa: 0, dues: 0, cafe: 0, retail: 0, programs: 0 }))
    const at = (d) => series.find((x) => x.date === d)
    for (const r of all('SELECT date, dept, sum(amount) s FROM invoices WHERE date BETWEEN ? AND ? GROUP BY date, dept', from, T)) { const x = at(r.date); if (x && x[r.dept] != null) x[r.dept] += r.s }
    for (const r of all(`SELECT l.date, sum(l.price_each * (SELECT count(*) FROM lesson_swimmers x WHERE x.lesson_id=l.id)) s FROM lessons l WHERE l.status!='cancelled' AND l.date BETWEEN ? AND ? GROUP BY l.date`, from, T)) { const x = at(r.date); if (x) x.swim += r.s }
    for (const r of all("SELECT date, sum(price) s FROM spa_bookings WHERE status='booked' AND date BETWEEN ? AND ? GROUP BY date", from, T)) { const x = at(r.date); if (x) x.spa += r.s }
    for (const r of all('SELECT s.date, sum(p.price) s FROM session_roster r JOIN sessions s ON s.id=r.session_id JOIN programs p ON p.id=s.program_id WHERE s.date BETWEEN ? AND ? GROUP BY s.date', from, T)) { const x = at(r.date); if (x) x.programs += r.s }
    const depts = ['dues', 'swim', 'spa', 'programs', 'cafe', 'retail']
    const totals = Object.fromEntries(depts.map((d) => [d, money2(series.reduce((t, x) => t + x[d], 0))]))
    const gx = all(`SELECT c.capacity, (SELECT count(*) FROM gx_bookings b WHERE b.class_id=c.id AND b.date=d.date AND b.status='booked') n FROM gx_classes c,
      (SELECT DISTINCT date FROM gx_bookings WHERE date BETWEEN ? AND ?) d WHERE c.dow = CAST(strftime('%w', d.date) AS INTEGER)`, addDays(T, -13), T)
    const spaCap = 3 * ((SPA_CLOSE - SPA_OPEN) / 60) * 6 * 2 // therapist-hours over the last 2 weeks (Mon–Sat)
    const spaHours = get("SELECT coalesce(sum(duration),0)/60.0 h FROM spa_bookings WHERE status='booked' AND date BETWEEN ? AND ?", addDays(T, -13), T).h
    const counts = Object.fromEntries(all('SELECT status, count(*) c FROM families WHERE member_type=\'member\' GROUP BY status').map((r) => [r.status, r.c]))
    return {
      days, from, to: T, series: series.map((x) => ({ ...x, total: money2(depts.reduce((t, d) => t + x[d], 0)) })), totals, revenue: money2(Object.values(totals).reduce((a, b) => a + b, 0)),
      members: { active: counts.active || 0, frozen: counts.frozen || 0, cancelled: counts.cancelled || 0, nonmembers: get("SELECT count(*) c FROM families WHERE member_type='nonmember'").c,
        newThisMonth: get('SELECT count(*) c FROM families WHERE member_since>=?', T.slice(0, 8) + '01').c, mrr: get("SELECT coalesce(sum(p.monthly),0) s FROM families f JOIN plans p ON p.id=f.plan_id WHERE f.status='active'").s },
      checkins: { today: get('SELECT count(*) c FROM checkins WHERE date=?', T).c, week: get('SELECT count(*) c FROM checkins WHERE date>=?', addDays(T, -6)).c },
      upcoming: {
        lessons: get("SELECT count(*) c FROM lessons WHERE status!='cancelled' AND date BETWEEN ? AND ?", T, addDays(T, 6)).c,
        classes: get("SELECT count(*) c FROM gx_bookings WHERE status='booked' AND date BETWEEN ? AND ?", T, addDays(T, 6)).c,
        spa: get("SELECT count(*) c FROM spa_bookings WHERE status='booked' AND date BETWEEN ? AND ?", T, addDays(T, 6)).c,
      },
      classFill: gx.length ? Math.round((gx.reduce((t, r) => t + Math.min(r.n, r.capacity), 0) / gx.reduce((t, r) => t + r.capacity, 0)) * 100) : 0,
      spaUtil: Math.round((spaHours / spaCap) * 100),
      balanceDue: money2(get("SELECT coalesce(sum(amount),0) s FROM invoices WHERE status='due'").s),
      maintenanceOpen: get("SELECT count(*) c FROM maintenance WHERE status!='done'").c,
      atRisk: all(`SELECT f.id, f.parent, p.name plan, (SELECT max(date) FROM checkins c WHERE c.family_id=f.id) last FROM families f JOIN plans p ON p.id=f.plan_id
        WHERE f.status='active' AND f.member_type='member' AND coalesce((SELECT max(date) FROM checkins c WHERE c.family_id=f.id), '0') < ? ORDER BY last LIMIT 6`, addDays(T, -10)),
    }
  })
}

// ---------- small helpers ----------
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const firstOfMonth = (d) => d.slice(0, 8) + '01'
const firstOfNextMonth = (d) => { const [y, m] = d.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01` }
const monthName = (d) => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+d.slice(5, 7) - 1]
