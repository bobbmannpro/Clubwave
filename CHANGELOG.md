# Changelog

## 2.2.0 · 2026-12-16

**Static demo: runs with no server, so it can live on Netlify (or GitHub Pages) with a normal link**
- `npm run build:static` builds `dist-static/`: the same app, with the same server code running inside the browser
  (`src/static/`: SQLite via sql.js, small stand-ins for Node built-ins, and a fetch hook that answers `/api/…` locally).
- Only the made-up demo businesses exist there. Every address opens the Cooper Connect copy; `/demo` opens Lakeside.
- Changes (bookings, lane moves) save on that device only and reset after 5 days, like the server demo.
- `netlify.toml` tells Netlify how to build it. The real multi-business app still needs the Node server (`npm start`).

## 2.1.6 · 2026-12-16

- Code now lives in the private GitHub repo `bobbmannpro/clubwave`.
- Added `.devcontainer/devcontainer.json` so the app runs in a GitHub Codespace with one click
  (installs, builds, starts on port 5174). Make the port Public in the Ports tab to share the link.

## 2.1.5 · 2026-12-14

**Two-tone look: a business's whole app in its own two colors and white (Cooper: two blues)**
- New optional second color in Settings → Business → Your look. With it, grays become shades of the brand color:
  text, lines, backgrounds, the demo bar, the Group Exercise and Spa tiles and banners, the swim picture, and people's
  initials. White stays the background. Warnings (yellow), errors (red) and each coach's own calendar color stay as they are.
- Cooper copy uses Cyclones dark blue #045398 for buttons and text and Cooper light blue #00ADEF as the second color,
  both taken from the logos.

## 2.1.4 · 2026-12-14

**Private Cooper pitch copy at /cooper**
- Same made-up members, coaches and schedule as the demo, dressed as Cooper Fitness Center: app name "Cooper Connect",
  Cooper blue, and the swim team shows as the Cooper Cyclones (practices, team memberships, parent group, messages).
- Not linked from the public site. The public demo at /demo stays "Lakeside Athletic Club" so the product can still be sold elsewhere.
- Cooper's real logo and the Cooper Cyclones logo are in `server/pitch/` (from Bobby's Drive folder "Cooper Fitness Center - Images & Logos").
  The Cooper logo shows in the top bar next to "Cooper Connect"; the Cyclones logo heads the Swim team page. Brand blue taken from the logo (#00ADEF).
- New optional `brand.teamLogo` (shown at the top of the Swim team page). The top bar now shows the app name next to a logo when one is set.
- How it works: `PITCHES` in `server/db.js` swaps the demo's made-up club and team names and applies the brand.

## 2.1.3 · 2026-12-14

**Each business can give its app its own name (Cooper's copy: "Cooper Connect")**
- New optional "App name" in Settings → Business → Your look. Leave it blank to use the business name.
- The app name shows on the sign-in screen (business name underneath), the browser tab, the member and staff top bars,
  and as the name under the icon when someone adds it to their phone's home screen.
- Each business now has its own home-screen file (`/b/<business>/manifest.webmanifest`) so the icon opens straight to it.
- The product itself is still Clubwave ("Powered by Clubwave" stays on the sign-in screen), so it can be sold to other clubs.
- Checked Dec 14: Cooper Fitness Center's site has no app called Cooper Connect. The name is used elsewhere by
  Cooper University Health Care (a patient help program) and Cooper Equipment Rentals (a customer portal).

## 2.1.2 · 2026-12-11

**Swim lessons always find a lane, and instructors can share one**
- A lesson books whenever the instructor has open time. It goes in an empty lane if there is one.
- If every lane is taken, the lesson shares a lane with one other lesson (two instructors split it).
- A lesson never shares with a lap swimmer or a team practice. If those fill every lane, that time isn't offered.
  Staff get a clear message; a manager can still book it with no lane and sort it out on deck.
- Moving a lesson to a new time, day or pool finds it a lane again (keeps the same lane when it can).
- Staff Lanes page: each lesson shows its instructor, and a "Shared lane" tag when two lessons split a lane.
- Demo lap swims no longer land on a lane a lesson is using.

## 2.1.1 · 2026-12-11 · Lap lanes: one swimmer per lane, day list, staff can move reservations

- **One swimmer per lane.** The two-per-lane (A/B) sharing is gone.
- Members: pick a time, pick an open lane, reserve. Below it, the whole day for that pool in time order; members
  see their own name, everyone else shows as "Reserved". They can cancel their own.
- **Staff: new Lanes page** (Schedule → Lanes). The day's list for each pool with every swimmer's name, plus
  lessons and practices that hold lanes. Tap a reservation to move it to another lane, time, length, day or pool
  with one save, text/call/email the member, or cancel. Staff can also reserve a lane for any member.
- Lanes in use for a lesson or team practice can't be reserved (server enforced). Members can't move reservations.
- Demo: removed the Masters practice block from the Hotel Pool; a week of made-up lap swimmers in both pools.
- Example screens (made-up club and people): `docs/examples-2026-12-11/`.

## 2.1.0 · 2026-11-13 · New colors, brand per business, front desk booking, covering a day

**New**
- New base palette for everyone: dark ink on white with cool grays, higher contrast so it reads outside.
  The serif headline font and cream background are gone; everything uses one clean typeface.
- Each business sets its own **brand color** (7 presets or any color) and **logo** under Settings → Business →
  Your look, with a live preview. Light colors are darkened automatically so text stays readable.
  The brand color drives buttons, selected states and the "Next up" card for clients and staff.
- **Book for a client** (staff): find the family, then book through the same simple screens clients use.
  Only open times show. Front desk staff (not taking bookings, not a manager) land here first.
- **Client view** (staff): see the app exactly as a family sees it.
- **Cover a day** (managers): move everything on one coach's day to another coach, with a preview of what fits,
  optional "book over their hours", and "mark them off this day". From the calendar (tap an empty spot, or tap
  the coach's name → "Out sick?").
- Phone tabs for staff: Calendar, Book, Clients, Hours, More.
- Brand board with name and logo options: `docs/brand/`. Decision (2026-11-13): the name stays Clubwave.

**Changed**
- Only managers and the owner can book or move anything outside set hours. Everyone else (instructors, front
  desk) can only book open times. The server enforces this, not just the screens.
- Off-hours on the calendar are a light striped gray instead of dark gray.
- Client header is white with the business's logo.

## 2.0.1 · 2026-11-13 · Home screen as square buttons

- Client home: the long banner rows (Swim, Group Exercise, Spa) are now square buttons side by side in a grid, plus a My bookings square. Two across on phones, four on wider screens.
- Coming soon and members-only items are smaller squares, three across on phones.

## 2.0.0 · 2026-11-13 · A real app, not just a demo

Clubwave is now something any coach, studio or club can sign up for and run, with the demo kept alongside.

**New**
- Create your own business at `/new`: owner sign-in, short setup (city, first services, weekly hours).
- Real sign-in for owners, staff and clients. Each business has its own database file. Clients can only see and
  change their own family.
- Clients sign themselves up at the business's link, or staff add the family and send a one-time invite link.
  One client sign-in can hold more than one family.
- Families: parent / guardian with a required mobile number, **birthdays required** (full date, so ages stay right),
  extra guardians, emergency contact, medical and staff notes. Text / Call / Email beside every parent, with the
  message started for you.
- **Hours**: usual weekly hours with split days, change a single date in two taps, days off.
- **Blocked time** (personal appointments): one-off, daily or weekly until a date. Warns if bookings are already there.
- Calendar: tap an empty spot for a small menu (book, block, change that day's hours). Blocks can be dragged like
  bookings. Every drag asks for confirmation. Google Calendar busy time shows on the calendar.
- Calendar sync: a private calendar link per person (works with Google, Apple, Outlook), and Google two-way sync
  once the server has Google credentials.
- Settings: business name and words, services and prices, price levels, team and sign-in links, locations,
  booking rules, weather, features on/off, classes, programs and dates, plans, spa, register items.
- Mark bookings paid (cash / card / other). Cancel one booking or it and all following.
- Email (Resend) and text (Twilio) confirmations when connected; every message is logged.
- New home page, sign-in and client screens. Client home shows what's next, with "Add to my calendar".
- Installable on a phone home screen (web app manifest). Dockerfile, render.yaml and DEPLOY.md for hosting.

**Changed**
- Everything specific to one club is gone from the app itself. The demo club is still "Lakeside Athletic Club" with
  made-up people; its manager is now a made-up name.
- Removed the fake "card on file". Nothing pretends to charge a card.
- The app no longer says a text or email was sent unless one really was.
- Weather uses the business's own city. Real businesses never see a made-up forecast.
- The booking screen opens on the first day that actually has an opening.
- Calendar runs 5 AM to 10 PM.
- Removed the single-file phone build (the app is installable instead).

**Not done yet**
- Card payments (Stripe). Self-service "forgot password" email. Week view. Google sync has only been tested
  against a stand-in for Google's API.

## 2026-10-29 – v1.0.0 (Clubwave: first version)
Started from the swim app (cooper-swim-app v0.3.0) and kept all of it: swim lessons with automatic private /
semi-private pricing, Together / Back to back / Same time own coach, one schedule for all coaches, recurring
until a date, weather on every lesson, long-press move, bulk attendance, programs, lane halves, Group X with
waitlists, members vs lessons-only accounts, tours, maintenance requests and the landscaping schedule.

New in Clubwave (club-wide, modeled on what all-in-one club platforms offer):
- **Rebrand**: Clubwave, set up for a made-up "Lakeside Athletic Club"; teal theme; original swim banner art.
- **Spa**: services (massage 60/90, sports recovery, facial, assisted stretch, manicure), 3 therapists, 4 rooms.
  Members book service → therapist or anyone → day → time (rooms assigned automatically, 10-min turnover).
  Staff Spa schedule by therapist, book for a member, cancel. Closed Sundays. Members only.
- **Memberships & billing**: plans (Individual $189, Couple $299, Family $369, Lessons only $0). Statement
  combines dues, swim lessons, programs, spa, café and retail. Staff can change plan, freeze (with date, $15/mo
  hold fee), unfreeze, cancel, and charge a balance to the card on file. Members see plan + charges in Account.
- **Front desk**: check-in search by name/phone/email/kid, red alerts (frozen, cancelled, balance due, no card,
  lessons-only), today's bookings, check in kids too, live "checked in today" list.
  **Register**: café and retail items, attach a member, pay by card, cash or charge to account.
- **Owner dashboard**: revenue (7/30/90 days) stacked by department with hover details, monthly dues,
  check-ins, Group X fill, spa utilization, balance due, next-7-days bookings, open maintenance, members
  at risk (no visit in 10+ days), member counts.
- **Staff navigation**: grouped sidebar (Schedule / People / Operations); on phones 4 tabs + More.
