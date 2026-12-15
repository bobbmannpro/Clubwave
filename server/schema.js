// Database tables. One SQLite file per business.
import { CLUB_SCHEMA } from './club.js'
export const SCHEMA_BASE = `
CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT, tier TEXT NOT NULL,
  color TEXT, bio TEXT, is_manager INTEGER DEFAULT 0, email TEXT, phone TEXT,
  bookable INTEGER DEFAULT 1, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0
);
-- Weekly working hours. Several rows per day are allowed (e.g. 6–9 AM and 2–6 PM).
CREATE TABLE IF NOT EXISTS availability (
  staff_id TEXT REFERENCES staff(id), dow INTEGER, start_min INTEGER, end_min INTEGER
);
-- Hours for one specific date. Replaces the weekly hours that day. closed=1 means the whole day is off.
CREATE TABLE IF NOT EXISTS avail_overrides (
  id INTEGER PRIMARY KEY, staff_id TEXT, date TEXT, start_min INTEGER, end_min INTEGER, closed INTEGER DEFAULT 0
);
-- Blocked time / personal events on a staff member's calendar (nobody can book over these)
CREATE TABLE IF NOT EXISTS blocks (
  id INTEGER PRIMARY KEY, staff_id TEXT, date TEXT, start_min INTEGER, end_min INTEGER, title TEXT,
  notes TEXT, series_id TEXT, created_at TEXT
);
-- Busy time imported from a connected Google Calendar
CREATE TABLE IF NOT EXISTS ext_busy (
  id INTEGER PRIMARY KEY, staff_id TEXT, date TEXT, start_min INTEGER, end_min INTEGER, title TEXT, source TEXT
);
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY, parent TEXT NOT NULL, email TEXT, phone TEXT,
  card_brand TEXT, card_last4 TEXT, member_since TEXT, notes TEXT, member_type TEXT DEFAULT 'member', plan_id TEXT, status TEXT DEFAULT 'active', renews_on TEXT, freeze_until TEXT,
  address TEXT, emergency_name TEXT, emergency_phone TEXT
);
-- Additional parents / guardians on a family (the primary one lives on the family row)
CREATE TABLE IF NOT EXISTS guardians (
  id INTEGER PRIMARY KEY, family_id INTEGER REFERENCES families(id) ON DELETE CASCADE, name TEXT NOT NULL,
  relation TEXT, phone TEXT, email TEXT
);
CREATE TABLE IF NOT EXISTS swimmers (
  id INTEGER PRIMARY KEY, family_id INTEGER REFERENCES families(id), name TEXT NOT NULL,
  birth_year INTEGER, level TEXT, notes TEXT, birthdate TEXT, medical TEXT
);
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, tier TEXT, duration INTEGER,
  min_age INTEGER, max_age INTEGER, ages_label TEXT, prices TEXT, description TEXT, sort INTEGER,
  max_swimmers INTEGER DEFAULT 6, group_name TEXT, active INTEGER DEFAULT 1
);
-- Locations where appointments happen. 'lanes' = how many numbered spots it has (lanes, courts, rooms); 0 = none.
CREATE TABLE IF NOT EXISTS pools (id TEXT PRIMARY KEY, name TEXT, lanes INTEGER DEFAULT 0, spot_label TEXT DEFAULT 'Lane');
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY, service_id TEXT REFERENCES services(id), staff_id TEXT REFERENCES staff(id),
  date TEXT, start_min INTEGER, duration INTEGER, pool_id TEXT, lane TEXT,
  series_id TEXT, status TEXT DEFAULT 'booked', paid INTEGER DEFAULT 0, price_each REAL,
  booked_by TEXT, pair_id TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, pay_method TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS lesson_swimmers (
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE, swimmer_id INTEGER REFERENCES swimmers(id),
  attendance TEXT, PRIMARY KEY (lesson_id, swimmer_id)
);
CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY, name TEXT, category TEXT, ages_label TEXT, level TEXT,
  price REAL, price_note TEXT, description TEXT, equipment TEXT, sort INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY, program_id TEXT REFERENCES programs(id), label TEXT, date TEXT,
  start_min INTEGER, duration INTEGER, pool_id TEXT, lanes TEXT, coach_id TEXT, capacity INTEGER
);
CREATE TABLE IF NOT EXISTS session_roster (
  session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE, swimmer_id INTEGER REFERENCES swimmers(id),
  attendance TEXT, paid INTEGER DEFAULT 1, PRIMARY KEY (session_id, swimmer_id)
);
CREATE TABLE IF NOT EXISTS lane_bookings (
  id INTEGER PRIMARY KEY, pool_id TEXT, date TEXT, start_min INTEGER, duration INTEGER,
  lane TEXT, half TEXT, swimmer_id INTEGER REFERENCES swimmers(id)
);
CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY, name TEXT, price REAL, per TEXT, ages_label TEXT, description TEXT, requirement TEXT, signup TEXT
);
CREATE TABLE IF NOT EXISTS tags (id INTEGER PRIMARY KEY, name TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS tag_emails (tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE, email TEXT, PRIMARY KEY (tag_id, email));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, kind TEXT, subject TEXT, body TEXT, channels TEXT,
  recipients TEXT, recipient_count INTEGER, sent_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS maintenance (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, details TEXT, location TEXT, spot TEXT, category TEXT,
  priority TEXT DEFAULT 'medium', status TEXT DEFAULT 'open', assigned_to TEXT, photo TEXT,
  reported_by TEXT, reporter_kind TEXT DEFAULT 'staff', created_at TEXT, updated_at TEXT, resolved_at TEXT,
  history TEXT DEFAULT '[]', department TEXT, needed_by TEXT
);
-- Landscaping work that's out of the ordinary (tree removal, aeration, trenching), so staff can plan around it
CREATE TABLE IF NOT EXISTS landscaping (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, details TEXT, location TEXT, date TEXT, end_date TEXT,
  start_min INTEGER, end_min INTEGER, impact TEXT, posted_by TEXT, created_at TEXT
);
-- Bookable spaces (pools, outdoor turf…). Pools keep their lane count in the pools table.
CREATE TABLE IF NOT EXISTS resources (id TEXT PRIMARY KEY, name TEXT, kind TEXT, outdoor INTEGER DEFAULT 0, notes TEXT, sort INTEGER);
-- Group X (group exercise): weekly class templates, bookings per date, and cancelled dates
CREATE TABLE IF NOT EXISTS gx_instructors (id TEXT PRIMARY KEY, name TEXT, bio TEXT, color TEXT);
CREATE TABLE IF NOT EXISTS gx_classes (
  id INTEGER PRIMARY KEY, name TEXT, kind TEXT, dow INTEGER, start_min INTEGER, duration INTEGER,
  instructor_id TEXT, resource_id TEXT, capacity INTEGER, description TEXT, bring TEXT, active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS gx_bookings (
  id INTEGER PRIMARY KEY, class_id INTEGER, date TEXT, family_id INTEGER, person TEXT,
  status TEXT DEFAULT 'booked', attended INTEGER, created_at TEXT, UNIQUE (class_id, date, family_id, person)
);
CREATE TABLE IF NOT EXISTS gx_cancellations (class_id INTEGER, date TEXT, reason TEXT, by TEXT, PRIMARY KEY (class_id, date));
CREATE TABLE IF NOT EXISTS tour_requests (
  id INTEGER PRIMARY KEY, family_id INTEGER, name TEXT, phone TEXT, email TEXT, preferred TEXT, interests TEXT,
  notes TEXT, status TEXT DEFAULT 'new', created_at TEXT
);
-- Business settings (JSON values)
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
-- Sign-in accounts. role: owner | staff | client
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE, pass_hash TEXT, role TEXT, name TEXT,
  staff_id TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS account_families (account_id INTEGER, family_id INTEGER, PRIMARY KEY (account_id, family_id));
CREATE TABLE IF NOT EXISTS sessions_auth (token TEXT PRIMARY KEY, account_id INTEGER, created_at TEXT, expires_at TEXT);
-- One-time links: invite a parent to claim a family, invite staff, or reset a password
CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, kind TEXT, family_id INTEGER, staff_id TEXT, account_id INTEGER, email TEXT, expires_at TEXT, used_at TEXT);
-- Secrets kept apart from the staff table so they never ride along in normal queries
CREATE TABLE IF NOT EXISTS staff_private (staff_id TEXT PRIMARY KEY, cal_token TEXT, g_refresh TEXT, g_email TEXT, g_connected_at TEXT, g_error TEXT, g_synced_at TEXT);
CREATE TABLE IF NOT EXISTS gcal_events (staff_id TEXT, key TEXT, event_id TEXT, hash TEXT, PRIMARY KEY (staff_id, key));
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, staff_id TEXT, created_at TEXT);
-- Every email/text the app sends (or would send, if email/text isn't connected yet)
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY, channel TEXT, to_addr TEXT, subject TEXT, body TEXT, status TEXT, error TEXT,
  family_id INTEGER, created_at TEXT, sent_at TEXT
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, who TEXT, what TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`

export const SCHEMA = SCHEMA_BASE + CLUB_SCHEMA
