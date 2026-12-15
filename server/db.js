// SQLite (built into Node 22.5+). One database file per business, plus a small registry that lists them.
//   data/registry.db      → every business (link name, display name)
//   data/b/<slug>.db      → that business's own data
//   data/b/demo.db        → the demo business, filled with made-up data and refreshed weekly
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCHEMA } from './schema.js'
import { seed } from './seed.js'
import { setTZ, today, addDays } from './dates.js'
import { writeSettings, readSettings, FEATURES } from './settings.js'
export { SCHEMA }

const here = dirname(fileURLToPath(import.meta.url))
export const DATA = process.env.DATA_DIR || join(here, '..', 'data')
const pathFor = (slug) => join(DATA, 'b', `${slug}.db`)

const open = (path) => {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;')
  return db
}

export function openRegistry() {
  mkdirSync(join(DATA, 'b'), { recursive: true })
  const r = open(join(DATA, 'registry.db'))
  r.exec('CREATE TABLE IF NOT EXISTS businesses (slug TEXT PRIMARY KEY, name TEXT, created_at TEXT)')
  return r
}

// Add columns introduced after a database was first created (safe to run on every start).
function migrate(db) {
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)
  const add = (t, col, def) => { if (!cols(t).includes(col)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${def}`) }
  add('lessons', 'notes', 'TEXT'); add('lessons', 'pay_method', 'TEXT')
}

export function openBusiness(slug) {
  mkdirSync(join(DATA, 'b'), { recursive: true })
  const db = open(pathFor(slug))
  db.exec(SCHEMA)
  migrate(db)
  return db
}
export const businessExists = (slug) => existsSync(pathFor(slug))

// The demo business: made-up club, rebuilt when its data is more than 5 days old so the calendar always looks live.
export const DEMO_SETTINGS = {
  name: 'Lakeside Athletic Club', kind: 'club', tz: 'America/Chicago', city: 'Dallas, Texas', lat: 32.9126, lon: -96.7697,
  terms: { client: 'swimmer', clients: 'swimmers', lesson: 'lesson', lessons: 'lessons', staff: 'coach', staffs: 'coaches', location: 'pool', spot: 'lane' },
  levels: [{ id: 'pro', name: 'Swim Pro' }, { id: 'instructor', name: 'Instructor' }],
  features: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, true])),
  weather: { show: true, youngRule: true, youngAge: 6, minTemp: 70, maxWind: 10 },
  brand: { color: '#0A7A8A', logo: null, appName: null },
  onboarded: true,
}
// Private pitch copies of the demo: the same made-up members and schedule, dressed in one club's own name,
// colors, logo and team name. Never linked from the public site; open at /<slug> (e.g. /cooper).
// Logos live in server/pitch/<slug>-logo.png (not part of the product).
export const PITCHES = {
  cooper: {
    settings: { name: 'Cooper Fitness Center', brand: { color: '#045398', tint: '#00ADEF', appName: 'Cooper Connect' } },
    words: [['Lakeside Athletic Club', 'Cooper Fitness Center'], ['Lakeside Waves', 'Cooper Cyclones'], ['Waves', 'Cyclones']],
  },
}
const pitchLogo = (slug, kind = 'logo') => {
  for (const [ext, mime] of [['png', 'png'], ['jpg', 'jpeg'], ['webp', 'webp']]) {
    const f = join(here, 'pitch', `${slug}-${kind}.${ext}`)
    if (existsSync(f)) return `data:image/${mime};base64,${readFileSync(f).toString('base64')}`
  }
  return null
}
// Swap the demo's made-up club and team names for the pitch club's own, in every text column
function rebrand(db, words) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name!='settings'").all().map((r) => r.name)
  for (const t of tables) for (const c of db.prepare(`PRAGMA table_info(${t})`).all().filter((c) => /TEXT/i.test(c.type) || !c.type)) {
    for (const [a, b] of words) db.prepare(`UPDATE "${t}" SET "${c.name}"=replace("${c.name}",?,?) WHERE "${c.name}" LIKE ?`).run(a, b, `%${a}%`)
  }
}
export function openDemo(slug = 'demo') {
  setTZ(DEMO_SETTINGS.tz)
  const pitch = PITCHES[slug]
  const p = pathFor(slug)
  if (existsSync(p)) {
    const db = openBusiness(slug)
    const on = db.prepare("SELECT value FROM settings WHERE key='seeded_on'").get()?.value
    if (on && on >= addDays(today(), -5)) return db
    db.close()
    for (const f of [p, p + '-wal', p + '-shm']) rmSync(f, { force: true })
  }
  const db = openBusiness(slug)
  seed(db)
  writeSettings(db, DEMO_SETTINGS)
  if (pitch) {
    rebrand(db, pitch.words)
    writeSettings(db, { ...pitch.settings, brand: { ...pitch.settings.brand, logo: pitchLogo(slug), teamLogo: pitchLogo(slug, 'team-logo') } })
  }
  db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('seeded_on',?)").run(today())
  return db
}
export { readSettings }
