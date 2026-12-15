// Business settings: defaults, presets by business type, and read/write helpers.
export const PRESETS = {
  swim: { label: 'Swim school / aquatics', terms: { client: 'swimmer', clients: 'swimmers', lesson: 'lesson', lessons: 'lessons', staff: 'coach', staffs: 'coaches', location: 'pool', spot: 'lane' }, weatherRule: true, outdoor: true },
  training: { label: 'Personal training / coaching', terms: { client: 'client', clients: 'clients', lesson: 'session', lessons: 'sessions', staff: 'coach', staffs: 'coaches', location: 'location', spot: 'station' } },
  lab: { label: 'Sports performance / testing lab', terms: { client: 'athlete', clients: 'athletes', lesson: 'appointment', lessons: 'appointments', staff: 'coach', staffs: 'coaches', location: 'room', spot: 'station' } },
  fitness: { label: 'Fitness studio / gym', terms: { client: 'member', clients: 'members', lesson: 'session', lessons: 'sessions', staff: 'trainer', staffs: 'trainers', location: 'studio', spot: 'station' } },
  racquet: { label: 'Tennis / pickleball', terms: { client: 'player', clients: 'players', lesson: 'lesson', lessons: 'lessons', staff: 'pro', staffs: 'pros', location: 'court area', spot: 'court' }, outdoor: true },
  wellness: { label: 'Spa / salon / wellness', terms: { client: 'guest', clients: 'guests', lesson: 'appointment', lessons: 'appointments', staff: 'provider', staffs: 'providers', location: 'room', spot: 'room' } },
  club: { label: 'Full club (several departments)', terms: { client: 'member', clients: 'members', lesson: 'lesson', lessons: 'lessons', staff: 'coach', staffs: 'coaches', location: 'location', spot: 'lane' }, outdoor: true, all: true },
  other: { label: 'Something else', terms: { client: 'client', clients: 'clients', lesson: 'appointment', lessons: 'appointments', staff: 'staff member', staffs: 'staff', location: 'location', spot: 'spot' } },
}
export const FEATURES = {
  classes: 'Group classes with sign-up and waitlists',
  programs: 'Programs, camps and events',
  lanes: 'Members reserve a spot themselves (lap lanes, courts)',
  memberships: 'Membership plans and billing',
  nonmembers: 'Separate members and lessons-only guests',
  spa: 'Spa / treatment booking with rooms',
  frontdesk: 'Front desk check-in and register',
  maintenance: 'Maintenance requests and grounds schedule',
  dashboard: 'Owner dashboard',
  messages: 'Email campaigns and time-window messages',
}
export const defaults = (kind = 'other') => {
  const p = PRESETS[kind] || PRESETS.other
  return {
    name: 'My business', kind, tz: 'America/Chicago', city: '', lat: null, lon: null,
    terms: { ...p.terms },
    levels: [{ id: 'standard', name: 'Standard' }],
    features: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, !!p.all || k === 'classes' || k === 'dashboard' || k === 'messages'])),
    policy: { cancelHours: 24, bookAheadDays: 60, classBookAheadDays: 7, minNoticeMin: 60 },
    weather: { show: !!p.outdoor, youngRule: !!p.weatherRule, youngAge: 6, minTemp: 70, maxWind: 10 },
    brand: { color: '#0A7A8A', logo: null, appName: null },
    payments: 'in_person',
    onboarded: false,
  }
}
const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b || {})) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k]; return o }
export function readSettings(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key='business'").get()
  const saved = row ? JSON.parse(row.value) : {}
  return merge(defaults(saved.kind), saved)
}
export function writeSettings(db, patch) {
  const next = merge(readSettings(db), patch)
  db.prepare("INSERT INTO settings (key,value) VALUES ('business',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(next))
  return next
}
