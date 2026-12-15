# Clubwave

Scheduling built around families. One app for the business (calendar, hours, clients, settings) and its clients
(sign up, book, manage), plus a demo with made-up data.

## Run it

Needs Node 22.5 or newer.

```
npm install
npm start          # builds the app and serves it at http://localhost:5174
```

While changing code, use `npm run dev` (app at http://localhost:5173, restarts as you edit).

- `/` home: start a business, sign in, or open the demo
- `/demo` the demo club (made-up people; rebuilt every few days so the calendar looks current)
- `/new` create a business. You become its owner and a short setup follows.
- `/b/<your-business>` your business. Clients use this same address to sign up and book.

## What's in it

- **Calendar**: every coach side by side. Tap an empty spot to book, block time, or change that day's hours.
  Press and hold a booking (or a block) to drag it; nothing moves until you confirm.
- **Hours**: usual weekly hours (split days allowed), one-tap changes for a single date, days off, blocked time
  that can repeat, and calendar sync (a private calendar link today; Google two-way once set up).
- **Families**: a parent or guardian with a required mobile number, children with required birthdays, extra
  guardians, emergency contact, medical notes. Text / Call / Email beside every name. One sign-in can hold
  several families.
- **Booking**: one person, several together at a shared price, back to back, or the same time with different
  coaches. Weekly repeats run until a date and show the weeks that don't fit.
- **Clients book themselves** at your link, inside your rules (how far ahead, how much notice, cancel cut-off).
- **Weather** from Open-Meteo for your city, on each time slot (optional young-child guideline).
- **Optional features** switched on per business: group classes with waitlists, programs and events, spot/lane
  reservations, memberships and billing records, members vs guests, spa booking, front desk and register,
  maintenance requests, owner dashboard, messages.
- **Settings**: your words (swimmer / athlete / client…), services and prices, price levels per coach, team
  sign-ins, locations, booking rules.

## Honest limits (as of v2.0)

- **No card payments.** Bookings are marked paid by staff.
- **Email and text confirmations are off until connected** (see DEPLOY.md). Until then every change offers a
  "Text parent" button that opens your phone's own messaging with the message written.
- **Google two-way sync needs a one-time Google setup** and has been tested only against a stand-in for Google.
- **Forgotten passwords** are reset by a link from the business (or `npm run reset-password` for an owner).
- Sign-in throttling is per server process; fine for one server, not a cluster.

## Folders

```
server/   the API (plain Node http + built-in SQLite, no framework)
  index.js      routes requests to the right business, sign-in checks
  db.js         one database file per business + the demo
  schema.js     tables
  routes.js     booking, calendar, classes, programs, maintenance
  tenant.js     settings, sign-in, families, hours, blocked time, settings editors, calendar sync
  club.js       memberships, spa, front desk, dashboard
  auth.js       passwords, sessions, who may call what
  google.js     calendar link + Google sync      notify.js  email / text      weather.js  forecast
  seed.js       made-up demo data
src/      the web app (React)
  Root.jsx      home page, create business, sign in      App.jsx  one business's app
  member/       what clients see        staff/  what the team sees        ui/kit.jsx  shared pieces
scripts/apitest.mjs   end-to-end server check (npm test, with the app running)
data/     databases (not in git)
```

See `DEPLOY.md` to put it online and `CHANGELOG.md` for history.
