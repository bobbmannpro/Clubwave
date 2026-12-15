import { seedClub } from './club.js'
// Fake demo data. Every family, swimmer, email and phone number here is made up.
// Lessons are generated around the day the database is first created, so the calendar is always "live".
import { today, addDays, dow, t } from './dates.js'

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 } }

const STAFF = [
  ['bm', 'Alex Carter', 'Swim Pro · Head Coach', 'pro', '#1f6feb', 1, '10+ years coaching all ages, 6 months to adults, including swimmers with special needs. Leads the Lakeside Waves and the triathlon program.'],
  ['mt', 'Maya Torres', 'Swim Instructor', 'instructor', '#0e9384', 0, 'Former collegiate swimmer and Water Safety Instructor. Great with beginners and nervous swimmers.'],
  ['jp', 'Jordan Pike', 'Swim Instructor', 'instructor', '#7a5af8', 0, 'Lifeguard and WSI with 3 years of lesson experience. Stroke development for ages 5–12.'],
  ['lo', 'Lena Ortiz', 'Program Coordinator & Coach', 'instructor', '#dc6803', 0, '15+ years with kids and 7 years teaching infants through adults. Runs the learn-to-swim program.'],
]
// dow: 0 Sun … 6 Sat
const AVAIL = {
  bm: { 1: [12, 19], 2: [12, 19], 3: [12, 19], 4: [12, 19], 5: [12, 18], 6: [8, 13] },
  mt: { 1: [13, 19], 2: [13, 19], 3: [13, 19], 4: [13, 19], 6: [9, 12] },
  jp: { 1: [11, 18], 3: [11, 18], 5: [11, 18], 6: [9, 13] },
  lo: { 2: [11, 17], 4: [11, 17], 5: [13, 18], 6: [9, 12] },
}

// prices: { 1: private price, 2: price PER SWIMMER when 2+ swim together }. max = most swimmers in one lesson.
export const SERVICES = [
  ['pro30', '30 min with a Swim Pro', 'pro', 30, 0, 99, 'All ages', { 1: 80, 2: 50 }, 'Private for one swimmer, or up to 6 swimmers together at the shared rate.', 1, 6],
  ['pro45', '45 min with a Swim Pro', 'pro', 45, 0, 99, 'All ages', { 1: 120, 2: 65 }, 'Longer session. Great for stroke work and triathletes.', 2, 6],
  ['pro60', '60 min with a Swim Pro', 'pro', 60, 0, 99, 'All ages', { 1: 160, 2: 85 }, 'Full-hour session with a Swim Pro.', 3, 6],
  ['ins15', '15 min Little Splashers', 'instructor', 15, 0, 5, 'Ages 6 mo – 5', { 1: 30 }, 'Short water-comfort lesson for the littlest swimmers.', 4, 1],
  ['ins30', '30 min with an Instructor', 'instructor', 30, 3, 99, 'Ages 3+', { 1: 60, 2: 40 }, 'Learn-to-swim lesson.', 5, 6],
  ['ins45', '45 min with an Instructor', 'instructor', 45, 3, 99, 'Ages 3+', { 1: 90, 2: 55 }, 'Longer learn-to-swim lesson.', 6, 6],
  ['ins60', '60 min with an Instructor', 'instructor', 60, 3, 99, 'Ages 3+', { 1: 120, 2: 70 }, 'Full-hour learn-to-swim lesson.', 7, 6],
  ['new', 'New Member Swim Lesson', 'any', 30, 0, 99, 'New members', { 1: 0 }, 'Free with a new club membership. One per new member.', 8, 1],
]

const PARENTS = [
  ['Rachel Brennan', ['Owen', 5], ['Lucy', 8]], ['Marcus Delgado', ['Mateo', 7]], ['Priya Raman', ['Anika', 4], ['Dev', 9]],
  ['Kate Holloway', ['Harper', 6]], ['Daniel Okafor', ['Zion', 11], ['Ada', 6]], ['Megan Castillo', ['Nora', 3]],
  ['Tom Whitaker', ['Tom', 42, true]], ['Sofia Nguyen', ['Ethan', 10], ['Mia', 7]], ['Grant Ellison', ['Grant', 38, true]],
  ['Jess Morrow', ['Wyatt', 12], ['Ella', 9]], ['Hannah Cole', ['Ruby', 6]], ['Luis Ortiz', ['Sam', 8]],
  ['Amy Patel', ['Ivy', 5], ['June', 7]], ['Chris Grant', ['Theo', 9]], ['Wendy Wu', ['Clara', 10]],
  ['Mark Reed', ['Max', 6]], ['Tara Shaw', ['Ben', 4]], ['Paul Moss', ['Eli', 7]], ['Lin Zhao', ['Zoe', 8]],
  ['Erin Ward', ['Finn', 6], ['Cole', 8]], ['Greg Hall', ['Gus', 5]], ['Ana Vega', ['Rosa', 9]],
  ['Jamie Dunn', ['Kai', 11]], ['Laura Ross', ['Nina', 7]], ['Mike Fox', ['Lily', 4]], ['Dana Price', ['Dana', 51, true]],
  ['Sarah Kim', ['Leah', 13]], ['Victor Hale', ['Miles', 14]],
]
const CARDS = ['Visa', 'Mastercard', 'Amex', 'Discover']

export function seed(db) {
  seedBase(db)
  seedMaintenance(db)
  applyMemberTypes(db)
  seedGroupX(db)
  seedClub(db, { today, addDays, dow })
}
function seedBase(db) {
  const R = rng(20261009)
  const pick = (a) => a[Math.floor(R() * a.length)]
  const T0 = today()
  const year = Number(T0.slice(0, 4))
  db.exec('BEGIN')
  try {
    const st = db.prepare('INSERT INTO staff (id,name,title,tier,color,is_manager,bio,email,phone) VALUES (?,?,?,?,?,?,?,?,?)')
    for (const [id, name, title, tier, color, mgr, bio] of STAFF) st.run(id, name, title, tier, color, mgr, bio, `${id}@lakeside-demo.test`, '(214) 555-01' + String(10 + STAFF.findIndex((s) => s[0] === id)))
    const av = db.prepare('INSERT INTO availability VALUES (?,?,?,?)')
    for (const [sid, days] of Object.entries(AVAIL)) for (const [d, [a, b]] of Object.entries(days)) av.run(sid, Number(d), t(a), t(b))

    const sv = db.prepare('INSERT INTO services (id,name,tier,duration,min_age,max_age,ages_label,prices,description,sort,max_swimmers) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    for (const s of SERVICES) sv.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], JSON.stringify(s[7]), s[8], s[9], s[10])

    db.prepare('INSERT INTO pools (id,name,lanes) VALUES (?,?,?)').run('fcp', 'Fitness Center Pool', 6)
    db.prepare('INSERT INTO pools (id,name,lanes) VALUES (?,?,?)').run('hotel', 'Hotel Pool', 6)

    const fam = db.prepare('INSERT INTO families (parent,email,phone,card_brand,card_last4,member_since) VALUES (?,?,?,?,?,?)')
    const sw = db.prepare('INSERT INTO swimmers (family_id,name,birth_year,level,birthdate) VALUES (?,?,?,?,?)')
    const swimmers = []
    PARENTS.forEach(([parent, ...kids], i) => {
      const email = parent.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com'
      const phone = `(${pick(['214', '972', '469'])}) 555-${String(100 + i * 7).padStart(4, '0')}`
      const hasCard = i !== 5 // one family has no card on file, to show the real "no card" case
      const fid = Number(fam.run(parent, email, phone, hasCard ? pick(CARDS) : null, hasCard ? String(1000 + Math.floor(R() * 8999)) : null, `${year - 1 - (i % 6)}-0${1 + (i % 9)}-15`).lastInsertRowid)
      for (const [first, age, adult] of kids) {
        const last = parent.split(' ').slice(-1)[0]
        const name = adult ? parent : `${first} ${last}`
        const level = adult ? 'Adult' : age <= 4 ? 'Starfish' : age <= 7 ? 'Seahorse' : age <= 10 ? 'Dolphin' : 'Shark'
        const bd = addDays(T0, -(age * 365 + Math.floor(age / 4) + 20 + Math.floor(R() * 300)))
        const id = Number(sw.run(fid, name, Number(bd.slice(0, 4)), level, bd).lastInsertRowid)
        swimmers.push({ id, age, adult: !!adult, fid })
      }
    })
    const kids = swimmers.filter((s) => !s.adult)

    // ---------- programs (one type for classes + programs) ----------
    const pg = db.prepare('INSERT INTO programs VALUES (?,?,?,?,?,?,?,?,?,?)')
    const ss = db.prepare('INSERT INTO sessions (program_id,label,date,start_min,duration,pool_id,lanes,coach_id,capacity) VALUES (?,?,?,?,?,?,?,?,?)')
    const ros = db.prepare('INSERT OR IGNORE INTO session_roster (session_id,swimmer_id,attendance,paid) VALUES (?,?,?,1)')
    const nextDow = (from, d) => { let x = from; while (dow(x) !== d) x = addDays(x, 1); return x }
    const sat1 = nextDow(addDays(T0, 1), 6), sat2 = addDays(sat1, 7)
    const progs = [
      ['cyclones', 'Lakeside Waves Practice', 'Swim Team', '6 – 17', 'Intermediate+', 0, 'Included with team membership', 'Team practice: stroke technique, distance and meet prep.', ['Swimsuit, cap, goggles', 'Water bottle'], 1],
      ['masters', 'Masters Swim', 'Masters', '18+', 'All levels', 0, 'Included with Masters membership', 'Coached adult practice for every level, including triathletes.', ['Swimsuit, goggles', 'Fins and paddles optional'], 2],
      ['rtri', 'Adult Reverse Triathlon', 'Triathlon', '18+', 'All levels', 60, null, 'Run, bike, then swim to the finish. A friendly first triathlon.', ['Bike + helmet', 'Running shoes', 'Swimsuit, goggles, towel'], 3],
      ['ytri', 'Youth Triathlon Clinic & Race', 'Triathlon', '7 – 14', 'All levels', 100, null, 'Clinic day for technique and race prep, then race day: 200 yd swim, 6 mi bike, 1 mi run. Must swim 50 yd unassisted. Medal and t-shirt for every finisher.', ['Bike + helmet', 'Swimsuit, goggles, towel', 'Running shoes', 'Water bottle'], 4],
      ['atri', 'Adult Triathlon', 'Triathlon', '18+', 'Intermediate', 90, null, 'Sprint or Olympic distance. Swim at the Hotel Pool, bike to White Rock Lake and back, run on the club track.', ['Bike + helmet', 'Running shoes', 'Swimsuit or tri suit', 'Water bottle'], 5],
      ['mclinic', 'Masters Swim Clinic', 'Clinics', '18+', 'All levels', 0, null, 'Fitness swimming fundamentals, lane etiquette, technique and breathing.', ['Swimsuit, goggles, towel'], 6],
    ]
    for (const p of progs) pg.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], JSON.stringify(p[8]), p[9])

    const team = kids.filter((k) => k.age >= 7).slice(0, 10).map((k) => k.id)
    for (let i = -7; i <= 28; i++) {
      const d = addDays(T0, i), w = dow(d)
      if (w === 2 || w === 4) {
        const sid = Number(ss.run('cyclones', 'Practice', d, t(17), 60, 'fcp', '1-3', 'bm', 20).lastInsertRowid)
        team.forEach((k) => ros.run(sid, k, i < 0 ? (R() < 0.9 ? 'here' : 'noshow') : null))
      }
      if (w === 6) {
        const sid = Number(ss.run('cyclones', 'Saturday Practice', d, t(11), 60, 'fcp', '1-3', 'bm', 20).lastInsertRowid)
        team.forEach((k) => ros.run(sid, k, i < 0 ? 'here' : null))
      }
    }
    const adults = swimmers.filter((s) => s.adult).map((s) => s.id)
    const one = (prog, label, d, start, dur, pool, coach, cap, roster) => { const sid = Number(ss.run(prog, label, d, start, dur, pool, null, coach, cap).lastInsertRowid); roster.forEach((r) => ros.run(sid, r, null)); return sid }
    one('ytri', 'Clinic Day', addDays(sat1, -2), t(17, 30), 90, 'hotel', 'bm', 25, team.slice(0, 6))
    one('ytri', 'Race Day', sat1, t(14), 90, 'hotel', 'bm', 25, team.slice(0, 9))
    one('atri', 'Sprint · 800 yd / 17 mi / 3 mi', sat2, t(6), 180, 'hotel', 'bm', 20, adults.slice(0, 1))
    one('atri', 'Olympic · 1600 yd / 27 mi / 6 mi', sat2, t(6), 240, 'hotel', 'bm', 20, [])
    one('rtri', 'Race Day', sat2, t(14), 90, 'fcp', 'bm', 30, adults.slice(1, 2))
    one('mclinic', 'Clinic', addDays(T0, 12), t(13), 60, 'fcp', 'lo', 10, adults.slice(0, 2))

    // ---------- lessons ----------
    const ls = db.prepare('INSERT INTO lessons (service_id,staff_id,date,start_min,duration,pool_id,lane,series_id,status,paid,price_each,booked_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    const lsw = db.prepare('INSERT INTO lesson_swimmers VALUES (?,?,?)')
    const svc = Object.fromEntries(SERVICES.map((s) => [s[0], s]))
    const LANE = { bm: '4', mt: '5', jp: '6', lo: '6' }
    const busy = {}
    const take = (sid, d, a, b) => { const k = sid + d; busy[k] = busy[k] || []; if (busy[k].some(([x, y]) => a < y && x < b)) return false; busy[k].push([a, b]); return true }
    for (const [sid, d] of [['bm', 2], ['bm', 4]]) for (let i = -7; i <= 28; i++) { const day = addDays(T0, i); if (dow(day) === d) take(sid, day, t(17), t(18)) }
    const add = (sid, sv, d, start, kidsIds, series, past) => {
      const s = svc[sv]
      if (!take(sid, d, start, start + s[3])) return
      const n = kidsIds.length, price = s[7][Math.min(n, 2)] ?? s[7][1]
      const id = Number(ls.run(sv, sid, d, start, s[3], 'fcp', LANE[sid], series, 'booked', past || R() < 0.85 ? 1 : 0, price, 'staff').lastInsertRowid)
      kidsIds.forEach((k) => lsw.run(id, k, past ? (R() < 0.92 ? 'here' : 'noshow') : null))
    }
    // weekly recurring series (start last week, run 6 weeks)
    let sn = 0
    for (const [sid, day, h, m, sv, who] of [
      ['bm', 1, 15, 30, 'pro30', [kids[3].id]], ['bm', 3, 15, 30, 'pro30', [kids[3].id]], ['mt', 1, 15, 0, 'ins30', [kids[2].id]],
      ['jp', 3, 16, 0, 'ins30', [kids[0].id, kids[1].id]], ['lo', 2, 15, 0, 'ins30', [kids[4].id]], ['bm', 2, 14, 0, 'pro45', [kids[12].id]],
      ['mt', 4, 16, 30, 'ins45', [kids[8].id, kids[9].id]], ['jp', 5, 15, 30, 'ins30', [kids[15].id]],
    ]) {
      const series = 'S' + ++sn
      let d = addDays(T0, -7); while (dow(d) !== day) d = addDays(d, 1)
      for (let w = 0; w < 6; w++) { const dd = addDays(d, w * 7); add(sid, sv, dd, t(h, m), who, series, dd < T0) }
    }
    // fill the rest of each instructor's day
    for (let i = -7; i <= 21; i++) {
      const d = addDays(T0, i), w = dow(d)
      for (const [sid] of STAFF) {
        const win = AVAIL[sid][w]; if (!win) continue
        for (let m = t(win[0]); m < t(win[1]); m += 30) {
          if (R() > (i <= 2 ? 0.72 : 0.45)) continue
          const tier = sid === 'bm' ? 'pro' : 'instructor'
          const sv = pick(SERVICES.filter((s) => s[2] === tier && s[0] !== 'ins15'))[0]
          if (m + svc[sv][3] > t(win[1])) continue
          const k = pick(swimmers.filter((s) => !s.adult || tier === 'pro'))
          const sib = swimmers.find((s) => s.fid === k.fid && s.id !== k.id && !s.adult)
          add(sid, sv, d, m, sib && R() < 0.25 ? [k.id, sib.id] : [k.id], null, d < T0)
        }
      }
    }

    // ---------- lanes, memberships, tags, messages ----------
    const lb = db.prepare('INSERT INTO lane_bookings (pool_id,date,start_min,duration,lane,half,swimmer_id) VALUES (?,?,?,?,?,?,?)')
    // A busy-looking week of lap swim in both pools: teens and adults from member families,
    // at the times lap swimmers really come (early morning, lunch, evening), one swimmer per lane.
    const lapSwimmers = db.prepare("SELECT s.id FROM swimmers s JOIN families f ON f.id=s.family_id WHERE coalesce(f.member_type,'member')!='nonmember' AND s.birthdate<=?").all(addDays(T0, -13 * 365)).map((r) => r.id)
    const lessonLane = db.prepare("SELECT 1 FROM lessons WHERE pool_id=? AND date=? AND lane=? AND status='booked' AND start_min<? AND start_min+duration>?")
    const laneTimes = { fcp: [t(6), t(6, 30), t(7), t(12), t(12, 30), t(19), t(19, 30)], hotel: [t(6), t(6, 30), t(7), t(7, 30), t(13), t(18, 30)] }
    for (let i = 0; i < 7 && lapSwimmers.length; i++) {
      const d = addDays(T0, i), swamToday = new Set() // one lap swim per person per day
      for (const pool of ['fcp', 'hotel']) for (const m of laneTimes[pool]) {
        const used = new Set(), n = 1 + Math.floor(R() * 5)
        for (let k = 0; k < n; k++) {
          const lane = String(1 + Math.floor(R() * 6)), half = 'A', who = lapSwimmers[Math.floor(R() * lapSwimmers.length)]
          if (used.has(lane) || swamToday.has(who)) continue
          if (lessonLane.get(pool, d, lane, m + 60, m)) continue // a lesson already holds this lane
          used.add(lane); swamToday.add(who)
          lb.run(pool, d, m, R() < 0.6 ? 30 : 60, lane, half, who)
        }
      }
    }
    const mb = db.prepare('INSERT INTO memberships VALUES (?,?,?,?,?,?,?,?)')
    mb.run('cyc-season', 'Lakeside Waves · Season', 3600, 'season (Mar – Nov)', '6 – 17', 'Stroke technique, distance work and meets. Tue & Thu 5–6 PM, Sat 11 AM.', 'Tryout first: swim 50 yd unassisted, comfortable with freestyle and backstroke.', 'tryout')
    mb.run('cyc-month', 'Lakeside Waves · Monthly', 480, 'month', '6 – 17', 'Same practices as the season plan, billed monthly.', 'Tryout first: swim 50 yd unassisted, comfortable with freestyle and backstroke.', 'tryout')
    mb.run('masters', 'Masters Swim', 50, 'month', '18+', 'Coached adult practice. Mon–Fri 11:30 AM at the Hotel Pool.', 'Club members.', 'join')
    const tg = db.prepare('INSERT INTO tags (name) VALUES (?)'), te = db.prepare('INSERT INTO tag_emails VALUES (?,?)')
    const tid = Number(tg.run('Waves Parents').lastInsertRowid)
    for (const k of team) { const f = db.prepare('SELECT email FROM families f JOIN swimmers s ON s.family_id=f.id WHERE s.id=?').get(k); db.prepare('INSERT OR IGNORE INTO tag_emails VALUES (?,?)').run(tid, f.email) }
    tg.run('Waitlist · Lessons')
    const msg = db.prepare('INSERT INTO messages (kind,subject,body,channels,recipients,recipient_count,sent_by,created_at) VALUES (?,?,?,?,?,?,?,?)')
    msg.run('campaign', 'Waves: meet warm-up times', 'Warm-ups start at 7:15 AM…', 'email', '[]', 10, 'Alex Carter', addDays(T0, -6) + ' 16:20:00')
    msg.run('campaign', 'Youth Triathlon: what to bring', 'Bike, helmet, swimsuit…', 'email', '[]', 9, 'Alex Carter', addDays(T0, -3) + ' 10:05:00')
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
}

// Made-up maintenance requests and landscaping work so the Maintenance section isn't empty. Times are relative to now.
const pad = (n) => String(n).padStart(2, '0')
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayOffset = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d) }
export function seedMaintenance(db) {
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString().slice(0, 16)
  // [title, details, dept, location, spot, category, priority, status, assigned, reporter, hoursAgo, neededBy]
  const rows = [
    ['Lane 3 lane line is fraying near the deep end', 'Wire is showing through the floats about 10 ft from the wall. Swimmers grab it on turns. Lane is coned off.', 'Aquatics', 'Fitness Center Pool', 'Lane 3, deep end', 'Pool & aquatic equipment', 'high', 'open', null, 'Alex Carter', 5, `${dayOffset(1)}T15:00`],
    ['Set up timing tables and pop-up tents by the track', 'Youth triathlon finish area: 2 tables, 2 tents, 1 trash can, power for the PA.', 'Aquatics', 'Track', 'Finish line, north end', 'Event setup', 'immediate', 'in_progress', 'Maintenance', 'Alex Carter', 20, `${dayOffset(0)}T13:30`],
    ['Pool water cold during 4 PM lessons', 'Wall thermometer read 78°F, target is 82–84°F.', 'Aquatics', 'Fitness Center Pool', '', 'HVAC & water temperature', 'medium', 'in_progress', 'Pool service vendor', 'Maya Torres', 26, null],
    ['Hot water out in women\'s pool shower #2', 'Runs cold only.', 'Aquatics', 'Locker rooms & showers', "Women's pool shower #2", 'Plumbing', 'medium', 'open', null, 'Lena Ortiz', 30, null],
    ['Two pace clocks have dead batteries', 'North wall and lane 6 clocks stopped.', 'Aquatics', 'Hotel Pool', 'North wall, lane 6', 'Pool & aquatic equipment', 'low', 'open', null, 'Jordan Pike', 52, null],
    ['Treadmill 14 belt slipping', 'Belt slips under load. Put an out-of-order sign on it.', 'Fitness', 'Fitness Center', 'Cardio row, treadmill 14', 'Fitness equipment', 'high', 'open', null, 'Jordan Pike', 9, `${dayOffset(2)}T12:00`],
    ['Court 3 net strap broken', 'Center strap snapped; net height is off.', 'Tennis & Pickleball', 'Tennis & pickleball courts', 'Court 3', 'Other', 'medium', 'open', null, 'Lena Ortiz', 14, null],
    ['Kickboard bin is broken', 'Bottom of the bin cracked.', 'Aquatics', 'Fitness Center Pool', 'Equipment wall', 'Pool & aquatic equipment', 'low', 'done', 'Maintenance', 'Alex Carter', 120, null],
  ]
  const ins = db.prepare('INSERT INTO maintenance (title,details,department,location,spot,category,priority,status,assigned_to,reported_by,reporter_kind,created_at,updated_at,resolved_at,history,needed_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  for (const [t, d, dept, loc, spot, cat, pr, st, as, by, h, need] of rows) {
    const hist = [{ at: ago(h), by, text: 'Requested' }]
    if (as) hist.push({ at: ago(h - 1), by: 'Alex Carter', text: `Assigned to ${as}` })
    if (st === 'in_progress') hist.push({ at: ago(Math.max(1, h - 2)), by: as, text: 'Marked in progress' })
    if (st === 'done') hist.push({ at: ago(h - 20), by: as, text: 'Marked done: replaced the bin' })
    ins.run(t, d, dept, loc, spot, cat, pr, st, as, by, 'staff', ago(h), ago(st === 'open' ? h : Math.max(1, h - 2)), st === 'done' ? ago(h - 20) : null, JSON.stringify(hist), need)
  }
  seedLandscaping(db)
}
export function seedLandscaping(db) {
  const now = new Date().toISOString().slice(0, 16)
  const rows = [
    ['Tree removal next to the track', 'Crew is taking down two dead oaks on the west side of the track with a bucket truck and chainsaws.', 'Track', 0, 0, 11 * 60, 16 * 60, 'Area closed · Loud equipment'],
    ['Aerating the lawn behind the Aerobics Center', 'Core aeration; plugs left on the grass.', 'Lawn & grounds', 1, 1, 7 * 60, 11 * 60, 'Stay off the grass'],
    ['Irrigation repair along the walking trail', 'Trench open across the trail near the bridge. Detour marked.', 'Trails', 2, 3, 8 * 60, 15 * 60, 'Path detour'],
    ['Fertilizer on the great lawn', 'Keep classes and kids off the grass for 24 hours after.', 'Lawn & grounds', 4, 4, 6 * 60, 9 * 60, 'Stay off the grass · Chemicals'],
  ]
  const ins = db.prepare('INSERT INTO landscaping (title,details,location,date,end_date,start_min,end_min,impact,posted_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
  for (const [t, d, loc, d0, d1, s, e, imp] of rows) ins.run(t, d, loc, dayOffset(d0), dayOffset(d1), s, e, imp, 'Grounds crew', now)
}

// Non-members only come for swim (or tennis) lessons. A few made-up families are non-members.
export const NON_MEMBERS = ['Megan Castillo', 'Luis Ortiz', 'Mark Reed', 'Greg Hall', 'Ana Vega']
export function applyMemberTypes(db) {
  const up = db.prepare("UPDATE families SET member_type='nonmember' WHERE parent=?")
  for (const p of NON_MEMBERS) up.run(p)
}

// Resources + Group X: Hit the Lawn (45 min, max 12) and Saturday Stretch on the outdoor turf.
export function seedGroupX(db) {
  const r = db.prepare('INSERT OR IGNORE INTO resources (id,name,kind,outdoor,notes,sort) VALUES (?,?,?,?,?,?)')
  r.run('fcp', 'Fitness Center Pool', 'pool', 0, '6 lanes', 1)
  r.run('hotel', 'Hotel Pool', 'pool', 0, '6 lanes', 2)
  r.run('turf', 'Outdoor class turf space', 'outdoor', 1, 'Hit the Lawn and Stretch', 3)
  const gi = db.prepare('INSERT OR IGNORE INTO gx_instructors (id,name,bio,color) VALUES (?,?,?,?)')
  gi.run('bm', 'Alex Carter', 'Head Swim Coach and Group X instructor. Hit the Lawn Mondays and Saturdays, Saturday Stretch.', '#1f6feb')
  gi.run('tr', 'Tasha Reed', 'Certified group fitness instructor. High energy, scales every move.', '#c2410c')
  gi.run('md', 'Marco Diaz', 'Strength and conditioning coach. Loves a good finisher.', '#0f766e')
  gi.run('kp', 'Kelsey Park', 'HIIT and mobility instructor.', '#7c3aed')
  const HIT = 'Outdoor high-intensity interval training on the turf: bodyweight, bands and sprints. All levels; every move has an easier option.'
  const BRING = 'Water, a towel and shoes you can run in. Mats provided.'
  const c = db.prepare('INSERT INTO gx_classes (name,kind,dow,start_min,duration,instructor_id,resource_id,capacity,description,bring) VALUES (?,?,?,?,?,?,?,?,?,?)')
  const classes = [
    ['Hit the Lawn', 'HIIT', 1, 7 * 60, 'bm'], ['Hit the Lawn', 'HIIT', 1, 8 * 60, 'bm'],
    ['Hit the Lawn', 'HIIT', 2, 7 * 60, 'tr'], ['Hit the Lawn', 'HIIT', 3, 7 * 60, 'md'],
    ['Hit the Lawn', 'HIIT', 4, 7 * 60, 'tr'], ['Hit the Lawn', 'HIIT', 5, 7 * 60, 'kp'],
    ['Hit the Lawn', 'HIIT', 6, 9 * 60, 'bm'],
  ]
  for (const [n, k, d, s, i] of classes) c.run(n, k, d, s, 45, i, 'turf', 12, HIT, BRING)
  c.run('Stretch', 'Mobility', 6, 8 * 60 + 30, 30, 'bm', 'turf', 12, 'Guided full-body stretch and mobility. Rolls right into the 9 AM Hit the Lawn.', 'Water and a towel. Mats provided.')
  // Some made-up bookings for the next week so classes aren't empty
  const fams = db.prepare("SELECT id, parent FROM families WHERE member_type='member' ORDER BY id").all()
  const cls = db.prepare('SELECT * FROM gx_classes').all()
  const b = db.prepare('INSERT OR IGNORE INTO gx_bookings (class_id,date,family_id,person,status,created_at) VALUES (?,?,?,?,?,?)')
  const now = new Date().toISOString().slice(0, 16)
  for (let off = -3; off <= 7; off++) {
    const d = new Date(); d.setDate(d.getDate() + off); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    for (const k of cls.filter((x) => x.dow === d.getDay())) {
      const n = k.start_min === 7 * 60 && k.dow === 1 ? 12 : (k.id * 3 + off * 5) % 9 + 3 // Monday 7 AM is full, to show the waitlist
      for (let i = 0; i < n; i++) { const f = fams[(k.id * 5 + i * 3 + off) % fams.length]; b.run(k.id, day, f.id, f.parent, 'booked', now) }
    }
  }
}
