// End-to-end check of the server. Start the app first (npm start), then: npm test
// It creates a throwaway business with made-up people and checks sign-in, permissions, hours, blocks and booking.
const B = 'http://localhost:5174'
let fails = 0
const call = async (method, path, body, token) => {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text(); let j; try { j = JSON.parse(text) } catch { j = text }
  return { s: r.status, j }
}
const ok = (name, cond, extra) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300)) }
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d) }
const tag = Date.now().toString(36)

let r = await call('POST', '/api/platform/businesses', { business: 'Test Swim ' + tag, kind: 'swim', name: 'Pat Owner', email: `owner${tag}@example.com`, password: 'password1', tz: 'America/Chicago' })
ok('create business', r.s === 200 && r.j.slug, r); const slug = r.j.slug, own = r.j.token, P = `/api/b/${slug}`
r = await call('POST', '/api/platform/businesses', { business: 'X', kind: 'swim', name: 'Pat', email: 'bad', password: 'short' }); ok('create validation', r.s === 400, r)
r = await call('GET', P + '/bootstrap'); ok('bootstrap needs sign-in', r.s === 401, r)
r = await call('GET', P + '/public'); ok('public info', r.s === 200 && r.j.name.startsWith('Test Swim'), r)
r = await call('GET', P + '/bootstrap', null, own); ok('owner bootstrap', r.s === 200 && r.j.me.role === 'owner' && r.j.staff.length === 1 && r.j.families.length === 0, r)
r = await call('PATCH', P + '/settings', { city: 'Dallas, Texas', lat: 32.78, lon: -96.8, onboarded: true, levels: [{ name: 'Head coach' }, { name: 'Instructor' }] }, own); ok('settings', r.s === 200 && r.j.levels.length === 2 && r.j.terms.client === 'swimmer', r)
const lv = r.j.levels
r = await call('PATCH', P + '/settings', { brand: { color: '#0A7A8A', appName: '  Pool Pals App  ' } }, own); ok('app name saved', r.s === 200 && r.j.brand.appName === 'Pool Pals App', r)
r = await call('GET', P + '/public'); ok('app name is public', r.j.brand.appName === 'Pool Pals App', r.j)
r = await fetch(`${B}/b/${slug}/manifest.webmanifest`).then((x) => x.json()); ok('home screen uses app name', r.name === 'Pool Pals App' && r.start_url === `/b/${slug}`, r)
r = await call('GET', '/api/b/cooper/public'); ok('Cooper pitch copy', r.j.name === 'Cooper Fitness Center' && r.j.brand.appName === 'Cooper Connect' && r.j.demo, r.j)
r = await call('GET', '/api/b/demo/public'); ok('public demo keeps its made-up name', r.j.name === 'Lakeside Athletic Club' && !r.j.brand.appName, r.j)
r = await call('PATCH', P + '/settings', { brand: { appName: '' } }, own); ok('app name can be cleared', r.j.brand.appName === null && r.j.brand.color === '#0A7A8A', r.j.brand)
r = await call('POST', P + '/admin/locations', { name: 'Main Pool', lanes: 6 }, own); ok('add location', r.s === 200 && r.j.id === 'main-pool', r)
r = await call('POST', P + '/admin/services', { name: '30 min private', duration: 30, tier: 'any', prices: { 1: 85, 2: 50 }, max_swimmers: 3 }, own); ok('add service', r.s === 200 && r.j.prices[1] === 85, r); const svc = r.j.id
r = await call('POST', P + '/admin/staff', { name: 'Sam Helper', title: 'Instructor', tier: lv[1].id, phone: '2145550100' }, own); ok('add staff', r.s === 200, r); const sam = r.j.id
const wk = {}; for (let d = 0; d < 7; d++) wk[d] = [[360, 600], [780, 1140]]
r = await call('PUT', P + '/availability/owner/weekly', { days: wk }, own); ok('weekly hours (split day)', r.s === 200, r)
r = await call('PUT', P + `/availability/${sam}/weekly`, { days: wk }, own); ok('weekly hours staff', r.s === 200, r)
const d2 = day(2), d3 = day(3)
r = await call('GET', P + `/open-times?staff=owner&date=${d2}&duration=30`, null, own); ok('open times across two windows', r.s === 200 && r.j.times.includes(360) && !r.j.times.includes(600) && r.j.times.includes(780), r.j.times)
r = await call('PUT', P + '/availability/owner/date', { date: d3, windows: [[480, 540]] }, own); ok('date override', r.s === 200 && r.j.windows.length === 1, r)
r = await call('GET', P + `/open-times?staff=owner&date=${d3}&duration=30`, null, own); ok('override applied', r.j.times[0] === 480 && r.j.times.at(-1) === 510, r.j.times)
r = await call('PUT', P + '/availability/owner/date', { date: d3, closed: true }, own); r = await call('GET', P + `/open-times?staff=owner&date=${d3}&duration=30`, null, own); ok('day off', r.j.times.length === 0, r.j)
r = await call('PUT', P + '/availability/owner/date', { date: d3, reset: true }, own); r = await call('GET', P + `/open-times?staff=owner&date=${d3}&duration=30`, null, own); ok('reset to weekly', r.j.times.includes(360), r.j)
// families
r = await call('POST', P + '/families', { parent: 'Rae Parent', phone: '214-555-0111', swimmers: [{ name: 'Kid', birthdate: '2019-05-02' }] }, own); ok('staff adds family', r.s === 200, r); const fam = r.j.id
r = await call('POST', P + '/families', { parent: 'Rae Parent', phone: '214-555-0111', swimmers: [{ name: 'Kid' }] }, own); ok('birthday required', r.s === 400 && /birthday/.test(r.j.error), r)
r = await call('POST', P + '/families', { parent: 'Rae', phone: '1', swimmers: [] }, own); ok('guardian info required', r.s === 400, r)
r = await call('GET', P + `/families/${fam}`, null, own); ok('family detail', r.s === 200 && r.j.swimmers[0].age >= 7 && r.j.swimmers[0].name === 'Kid Parent' && r.j.login === null, r); const kid = r.j.swimmers[0].id
r = await call('POST', P + `/families/${fam}/guardians`, { name: 'Lee Parent', relation: 'Dad', phone: '2145550112' }, own); ok('add guardian', r.s === 200, r)
// book
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: 'owner', swimmerIds: [kid], occurrences: [{ date: d2, start: 780 }], bookedBy: 'Pat Owner' }, own); ok('staff books', r.s === 200 && r.j.total === 85, r); const les = r.j.ids[0]
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: 'owner', swimmerIds: [kid], occurrences: [{ date: d2, start: 780 }] }, own); ok('double booking blocked', r.s === 400, r)
r = await call('POST', P + '/blocks', { staffId: 'owner', date: d2, start: 770, end: 800, title: 'Dentist' }, own); ok('block over lesson asks first', r.s === 200 && r.j.conflict?.length === 1, r)
r = await call('POST', P + '/blocks', { staffId: 'owner', date: d2, start: 840, end: 900, title: 'Dentist', repeat: 'weekly', until: day(16) }, own); ok('block weekly', r.s === 200 && r.j.ids.length === 3, r); const blk = r.j.ids[0]
r = await call('GET', P + `/open-times?staff=owner&date=${d2}&duration=30`, null, own); ok('block removes open times', !r.j.times.includes(840) && !r.j.times.includes(870) && r.j.times.includes(900) && !r.j.times.includes(780), r.j.times)
r = await call('PATCH', P + `/blocks/${blk}`, { start: 900, end: 960 }, own); ok('move block', r.s === 200 && r.j.start_min === 900, r)
r = await call('PATCH', P + `/lessons/${les}`, { start: 810, by: 'Pat' }, own); ok('move lesson', r.s === 200 && r.j.start_min === 810, r)
r = await call('PATCH', P + `/lessons/${les}`, { start: 900 }, own); ok('move onto block refused', r.s === 400, r)
r = await call('GET', P + `/calendar?date=${d2}`, null, own); ok('calendar has blocks + hours', r.s === 200 && r.j.blocks.length === 1 && r.j.hours[d2].owner.length === 2 && r.j.lessons[0].swimmers[0].phone, r.j.blocks)
r = await call('POST', P + `/lessons/${les}/pay`, { paid: true, method: 'cash' }, own); ok('mark paid', r.s === 200, r)
// invite + claim
r = await call('POST', P + `/families/${fam}/invite`, {}, own); ok('invite', r.s === 200 && r.j.path.includes('/join/'), r); const tok = r.j.path.split('/').pop()
r = await call('GET', P + `/invite/${tok}`); ok('invite lookup (public)', r.s === 200 && r.j.name === 'Rae Parent', r)
r = await call('POST', P + '/auth/claim', { token: tok, email: `rae${tag}@example.com`, password: 'password2' }); ok('claim', r.s === 200 && r.j.role === 'client', r); const cl = r.j.token
r = await call('POST', P + '/auth/claim', { token: tok, email: `x${tag}@example.com`, password: 'password2' }); ok('invite single-use', r.s === 404, r)
// client limits
r = await call('GET', P + '/bootstrap', null, cl); ok('client bootstrap scrubbed', r.s === 200 && r.j.families.length === 1 && !('email' in r.j.staff[0]) && r.j.me.role === 'client', r.j.families)
r = await call('GET', P + '/calendar', null, cl); ok('client cannot see calendar', r.s === 403, r)
r = await call('GET', P + '/families', null, cl); ok('client cannot list families', r.s === 403, r)
r = await call('GET', P + '/search?q=kid', null, cl); ok('client cannot search', r.s === 403, r)
r = await call('PATCH', P + '/settings', { name: 'Hacked' }, cl); ok('client cannot change settings', r.s === 403, r)
r = await call('GET', P + `/families/${fam}`, null, cl); ok('client sees own family', r.s === 200 && r.j.lessons.length === 1, r)
// second family + signup
r = await call('POST', P + '/auth/signup', { parent: 'Nia Second', email: `nia${tag}@example.com`, phone: '2145550113', password: 'password3', swimmers: [{ name: 'Tess', birthdate: '2016-01-20' }], self: true, birthdate: '1988-03-03' }); ok('client self sign-up', r.s === 200 && r.j.familyId, r); const cl2 = r.j.token, fam2 = r.j.familyId
r = await call('POST', P + '/auth/signup', { parent: 'Nia Second', email: `nia${tag}@example.com`, phone: '2145550113', password: 'password3', swimmers: [{ name: 'Tess', birthdate: '2016-01-20' }] }); ok('duplicate sign-up blocked', r.s === 400, r)
r = await call('GET', P + `/families/${fam}`, null, cl2); ok('client cannot see another family', r.s === 403, r)
r = await call('GET', P + `/families/${fam2}`, null, cl2); const tess = r.j.swimmers.find((s) => s.name.startsWith('Tess')).id
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [kid], occurrences: [{ date: d2, start: 780 }] }, cl2); ok('client cannot book someone else\'s kid', r.s === 403, r)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [tess], occurrences: [{ date: d2, start: 300 }], override: true }, cl2); ok('client cannot override hours', r.s === 400, r)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [tess], occurrences: [{ date: d2, start: 780 }] }, cl2); ok('client books own', r.s === 200, r); const les2 = r.j.ids[0]
r = await call('POST', P + `/lessons/${les}/cancel`, {}, cl2); ok('client cannot cancel others', r.s === 403, r)
r = await call('POST', P + `/lessons/${les2}/cancel`, {}, cl2); ok('client cancels own', r.s === 200, r)
r = await call('PATCH', P + `/lessons/${les}`, { start: 900 }, cl2); ok('client cannot edit lessons', r.s === 403, r)
// staff login
r = await call('POST', P + `/admin/staff/${sam}/invite`, {}, own); const stok = r.j.path.split('/').pop()
r = await call('POST', P + '/auth/claim', { token: stok, email: `sam${tag}@example.com`, password: 'password4' }); ok('staff claim', r.s === 200 && r.j.role === 'staff', r); const st = r.j.token
r = await call('GET', P + '/calendar', null, st); ok('staff sees calendar', r.s === 200, r)
r = await call('PATCH', P + '/settings', { name: 'Nope' }, st); ok('staff cannot change settings', r.s === 403, r)
r = await call('PUT', P + '/availability/owner/weekly', { days: {} }, st); ok('staff cannot change owner hours', r.s === 403, r)
r = await call('PUT', P + `/availability/${sam}/date`, { date: d3, closed: true }, st); ok('staff changes own day', r.s === 200, r)
r = await call('POST', P + '/auth/login', { email: `owner${tag}@example.com`, password: 'wrong' }); ok('bad password', r.s === 401, r)
r = await call('POST', '/api/platform/login', { email: `owner${tag}@example.com`, password: 'password1' }); ok('platform login', r.s === 200 && r.j[0].slug === slug, r)
// manager-only override and moving a day
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [kid], occurrences: [{ date: d2, start: 300 }], override: true }, st); ok('staff cannot override hours', r.s === 400, r)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [kid], occurrences: [{ date: d2, start: 300 }], override: true }, own); ok('owner can override hours', r.s === 200, r)
r = await call('POST', P + '/lessons/reassign', { from: 'owner', to: sam, date: d2, preview: true }, st); ok('staff cannot move a day', r.s === 403, r)
r = await call('POST', P + '/lessons/reassign', { from: 'owner', to: sam, date: d2, preview: true }, own); ok('move-day preview', r.s === 200 && r.j.total >= 1, r)
r = await call('POST', P + '/lessons/reassign', { from: 'owner', to: sam, date: d2, dayOff: true, override: true }, own); ok('move day', r.s === 200 && r.j.moved >= 1, r)
r = await call('GET', P + `/lessons/${les}`, null, own); ok('lesson now with covering coach', r.j.staff_id === sam, r.j.staff_id)
r = await call('GET', P + `/open-times?staff=owner&date=${d2}&duration=30`, null, own); ok('original coach marked off', r.j.times.length === 0, r.j)
r = await call('PATCH', P + '/settings', { brand: { color: '#C2410C', logo: null } }, own); ok('brand color saved', r.s === 200 && r.j.brand.color === '#C2410C', r)
r = await call('PATCH', P + '/settings', { brand: { logo: 'data:image/svg+xml;base64,PHN2Zz4=' } }, own); ok('svg logo refused', r.s === 400, r)
r = await call('GET', P + '/public'); ok('brand is public', r.j.brand?.color === '#C2410C', r.j)
// lap lanes: one swimmer per lane, staff can move a reservation in one save, clients only see their own names
r = await call('POST', P + '/admin/locations', { name: 'Hotel Pool', lanes: 4 }, own); const hotel = r.j.id
r = await call('POST', P + '/lanes', { poolId: 'main-pool', date: d3, start: 360, duration: 30, lane: 2, swimmerId: tess }, cl2); ok('client reserves a lane', r.s === 200, r); const lr = r.j.id
r = await call('POST', P + '/lanes', { poolId: 'main-pool', date: d3, start: 360, duration: 30, lane: 2, swimmerId: kid }, own); ok('one swimmer per lane', r.s === 400, r)
r = await call('GET', P + `/lanes?pool=main-pool&date=${d3}`, null, cl); ok('client sees taken lane without the name', r.s === 200 && r.j.bookings.length === 1 && !r.j.bookings[0].swimmer, r.j)
r = await call('PATCH', P + `/lanes/${lr}`, { lane: 3 }, cl2); ok('client cannot move a reservation', r.s === 403, r)
r = await call('PATCH', P + `/lanes/${lr}`, { poolId: hotel, lane: 4, start: 420, duration: 60 }, st); ok('staff moves pool, lane and time at once', r.s === 200 && r.j.pool_id === hotel && r.j.lane === '4' && r.j.start_min === 420, r)
r = await call('PATCH', P + `/lanes/${lr}`, { lane: 9 }, st); ok('lane must exist', r.s === 400, r)
// lessons and lanes: a lesson takes an empty lane; if none, it shares a lane with ONE other lesson; never a lap swimmer's lane
const d5 = day(5)
r = await call('POST', P + '/families', { parent: 'Kai Third', phone: '214-555-0120', swimmers: [{ name: 'Ola', birthdate: '1990-02-02' }, { name: 'Ben', birthdate: '1992-02-02' }] }, own); r = await call('GET', P + `/families/${r.j.id}`, null, own)
const [ola, ben] = r.j.swimmers.map((x) => x.id)
for (const [lane, sw] of [[1, kid], [2, tess], [3, ola]]) await call('POST', P + '/lanes', { poolId: hotel, date: d5, start: 360, duration: 30, lane, swimmerId: sw }, own)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: 'owner', swimmerIds: [ben], occurrences: [{ date: d5, start: 360 }], poolId: hotel }, own); ok('lesson takes the empty lane', r.s === 200, r)
r = await call('GET', P + `/lanes?pool=${hotel}&date=${d5}`, null, own); ok('lesson is in lane 4', r.j.blocked.some((x) => x.label === 'Lesson' && x.lane === '4' && !x.shared), r.j.blocked)
r = await call('GET', P + `/open-times?staff=${sam}&date=${d5}&duration=30&pool=${hotel}`, null, own); ok('time still open when a lesson lane can be shared', r.j.times.includes(360), r.j.times)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [kid], occurrences: [{ date: d5, start: 360 }], poolId: hotel }, own); ok('second instructor shares the lesson lane', r.s === 200, r); const shl = r.j.ids?.[0]
r = await call('GET', P + `/lanes?pool=${hotel}&date=${d5}`, null, own); ok('shared lane is marked', r.j.blocked.filter((x) => x.label === 'Lesson' && x.lane === '4' && x.shared).length === 2, r.j.blocked)
r = await call('POST', P + '/lanes', { poolId: hotel, date: d5, start: 360, duration: 30, lane: 4, swimmerId: ben }, own); ok('lap swimmer cannot take a lesson lane', r.s === 400, r)
for (const [lane, sw] of [[1, kid], [2, tess], [3, ola], [4, ben]]) await call('POST', P + '/lanes', { poolId: hotel, date: d5, start: 420, duration: 30, lane, swimmerId: sw }, own)
r = await call('GET', P + `/open-times?staff=${sam}&date=${d5}&duration=30&pool=${hotel}`, null, own); ok('no open time when every lane is lap swim', !r.j.times.includes(420) && r.j.times.includes(480), r.j.times)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: sam, swimmerIds: [kid], occurrences: [{ date: d5, start: 420 }], poolId: hotel }, st); ok('lesson refused when only lap swimmers are in the water', r.s === 400 && /lap swimmers/.test(r.j.error), r)
r = await call('POST', P + '/lessons', { serviceId: svc, staffId: 'owner', swimmerIds: [kid], occurrences: [{ date: d5, start: 420 }], poolId: hotel, override: true }, own); ok('manager can still book it (no lane)', r.s === 200, r)
r = await call('PATCH', P + `/lessons/${shl}`, { start: 420 }, own); ok('moving a lesson into a full hour is refused', r.s === 400, r)
// calendar feed
r = await call('GET', P + '/calendar-sync', null, own); ok('calendar sync info', r.s === 200 && r.j.feedPath.endsWith('.ics'), r)
const ics = await (await fetch(B + r.j.feedPath)).text(); ok('ics feed', ics.startsWith('BEGIN:VCALENDAR') && ics.includes('Dentist'), ics.slice(0, 300))
r = await call('GET', P + '/weather', null, own); ok('weather endpoint', r.s === 200 && 'hours' in r.j, r); console.log('  weather source:', r.j.source, r.j.error || '')
// other tenant isolation
r = await call('GET', '/api/b/demo/families'); ok('demo open', r.s === 200 && r.j.length > 20)
r = await call('GET', '/api/b/demo/calendar', null, cl); ok('demo calendar', r.s === 200 && Array.isArray(r.j.blocks))
r = await call('GET', P + '/dashboard', null, own); ok('dashboard on empty business', r.s === 200, r)
r = await call('GET', P + '/gx', null, own); ok('classes empty', r.s === 200 && r.j.length === 0, r)
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
