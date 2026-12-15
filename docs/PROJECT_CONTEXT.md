# Project context

> **Update, 2026-11-13 (v2.0):** Clubwave is now a real multi-business app, not only a demo. Bobby (a head swim
> coach who has used Square, Mindbody and others) wants to sell it to coaches, studios and clubs. His priorities,
> in his words: availability that is easy to add and take away daily; blocking time like Square's "personal
> appointments"; drag and drop with a confirmation every time; everything on his Google Calendar; families first
> (several kids, several guardians, birthdays and parent contact required, one tap to text a parent); and a client
> side that is simple, elegant and sharp. The demo club stays for showing people around. The notes below describe
> how the demo came to be and still apply to it.

# Clubwave – project context

Clubwave is an all-in-one club app demo built from Bobby Manning's swim app. Demo club: "Lakeside Athletic Club"
(made up). Everything from the swim app below still applies; club-wide pieces are in `server/club.js`:

- Tables: plans, invoices (dues/cafe/retail…), spa_services, spa_staff, spa_rooms, spa_bookings, products, checkins;
  families gained plan_id, status (active/frozen/cancelled), renews_on, freeze_until.
- API: `/api/plans`, `/api/members`, `/api/members/:id/plan|freeze|unfreeze|cancel`, `/api/invoices/:id/pay`,
  `/api/families/:id/billing`, `/api/spa`, `/api/spa/open`, `/api/spa/book`, `/api/spa/:id/cancel`, `/api/spa/day`,
  `/api/families/:id/spa`, `/api/frontdesk/search`, `/api/checkin`, `/api/checkins`, `/api/products`, `/api/pos/sale`, `/api/dashboard`.
- UI: `src/staff/Dashboard.jsx`, `src/staff/FrontDesk.jsx`, `src/staff/SpaStaff.jsx`, `src/member/Spa.jsx` (Spa + Billing).
- Dashboard colors: fixed categorical order, validated for color-blind separation; totals list doubles as the legend.
- Future: plug into a real platform's API (e.g. Zenoti) once a club provides an API key from its own account.

---

# Project context: Cooper Swim App

_Last updated 2026-10-09._

## Why this exists

Bobby Manning (Head Swim Coach, Cooper Fitness Center, Dallas) is building a working swim app to
show Cooper what's possible and how quickly fixes can ship. Cooper's current member/staff app is
built by **Smart Health Clubs (SHC)** (`cfc.smarthealthclubs.com`). Fixes there are slow and many
swim workflows are painful. This app covers the **swim department only**.

The earlier clickable prototype lives in a separate project (`cooper-swim-demo`). This app replaces
it with a real backend and a Square Appointments–style design.

## Data and integrations

- All data is **made up** (`server/seed.js`). No real Cooper member or child data, ever.
- SHC has **no public API**. Do not reverse-engineer the SHC app or pull data with a staff login.
- Cooper's member and billing system is **Daxko Club Automation**, which has an official partner
  API (`docs.partners.daxko.com`). Cooper would have to request access. When that happens, add an
  adapter in `server/` that maps Club Automation members, families and payment methods onto this
  app's tables. The rest of the app shouldn't need to change.
- Weather comes from Open-Meteo (free, no key). It falls back to a made-up forecast offline.

## Design direction

Mimic **Square Appointments**:
- White surfaces, near-black text, thin gray dividers, black primary buttons, one blue accent.
- Members get a booking-site flow with a step bar: service, swimmers, coach, time, review.
- Staff get a dashboard with a left sidebar (bottom tabs on phones) and a calendar with one
  column per instructor. Details open in a right-side panel (a bottom sheet on phones).

Keep buttons simple and labels plain.

## Developer request list → where it lives

Source: `docs/Swim_Developer_Requests.docx` (SHC developer meeting, Oct 1 2026).

| # | Request | Where |
|---|---------|-------|
| 1 | No false "no card on file" on reschedule | `staff/Drawers.jsx` Reschedule; card stays on the booking (`PATCH /api/lessons/:id`) |
| 2 | Remove either student from a shared lesson | LessonDrawer → Remove on any swimmer (`DELETE /api/lessons/:id/swimmers/:sid`) |
| 3 | Lesson info opens reliably | Tap any calendar block → LessonDrawer |
| 4 | Edit after booked and paid | LessonDrawer → Edit; SessionDrawer → Edit |
| 5 | Change resource/pool on existing bookings | EditLesson pool/lane; SessionDrawer pool |
| 6 | Search by swimmer name, email or phone | `ClientSearch` (`GET /api/search`) |
| 7 | Names on calendar + list view | `staff/Calendar.jsx` Day and List |
| 8 | Message + cancel a time window | `WindowTool` (`POST /api/window`) |
| 9 | Recurring conflicts with closest open times | `server/logic.js` buildSeries/nearestOpen; `SeriesList` |
| 10 | Add members from the calendar | Program block → SessionDrawer → Add member |
| 11 | Manager books outside availability | CreateLesson / EditLesson → Manager override |
| 12 | Classes + programs as one type | `programs` table with `category`; Programs pages |
| 13 | Members book recurring lessons | `member/Book.jsx` step 4 |
| 14 | Two to a lane (A/B) | `member/Explore.jsx` Lanes (`/api/lanes`) |
| 15 | Member database in the app | Staff → Clients, ClientDrawer, family's upcoming lessons |
| 16 | Campaigns from the phone | Staff → Messages (responsive) |
| 17 | Easy campaign recipients | Compose: type/paste, Excel paste, rosters, tags, save as tag |
| 18 | Weather when booking | `Weather` in `ui/kit.jsx`, `server/weather.js` |
| 19 | Calendar header stays visible; keep scroll spot | Sticky `.cal-cols`; Calendar keeps scrollTop across days |
| + | Bulk attendance (green here / red no-show) | Calendar → Attendance mode (`POST /api/attendance`) |

## Things that work in the current app and are kept

Swim hub, coach profiles, service list with prices, booking with family members, cancellation
policy, programs and triathlons, lane reservations, swim team memberships, staff calendar,
Add Event, availability, and campaigns.

## Roles (demo sign-in)

- **Member**: any family. Books lessons, programs and lanes, and manages family members.
- **Manager** (Bobby): sees all instructors, can override availability, and can message or cancel a time window.
- **Instructor** (Maya, Jordan, Lena): sees their own column by default and takes attendance.

Real sign-in (passwords or SSO) is a later step.

## Ideas / next steps

- Real accounts and sign-in; payments through the existing processor.
- Real email and text sending (now logged to the `messages` table only).
- Cyclones team management: meets, attendance trends, tryout pipeline.
- Instructor pay report from attendance (22.5% commission next year).
- Waitlist that fills cancelled slots automatically.

## Pricing rule (v0.1.4)
- `services.prices` = `{1: private price, 2: price per swimmer when 2+ swim together}`; `max_swimmers` caps a shared lesson (6).
- Swim Pro: $80/$120/$160 private, $50/$65/$85 each shared. Instructor: $60/$90/$120 private, $40/$55/$70 each shared.
- Back to back = separate private lessons for each swimmer, consecutive, sharing `lessons.pair_id`.
- Server reprices on add/remove swimmer and lesson-type change (`reprice()` in `server/routes.js`).
- Prices live in `server/seed.js` SERVICES; `migrate()` in `server/db.js` syncs them into existing databases.

## Booking order (v0.1.5)
- Member flow in `src/member/Book.jsx`: Who → Length (+ Together / Back to back) → Time (all coaches merged; one
  `/api/open-times` call per eligible coach, merged client-side) → Coach (only those open, with their price) → Review.
- The lesson type (pro30 vs ins30 etc.) is decided by the coach's tier once a coach is picked (`svcFor`).

## Booking modes for 2+ swimmers (v0.1.7)
- together: one lesson, shared rate per swimmer. b2b: consecutive private lessons, same coach, pair_id "P…".
- split ("Same time, own coach"): simultaneous private lessons with different coaches, pair_id "X…".
  `lessonKind()` in `src/ui/kit.jsx` turns these into labels.

## Sign-up and new members (v0.1.9)
- `src/member/SignUp.jsx` → `POST /api/families`. `member_since` = sign-up date; `isNew` = joined within 90 days.
- Free New Member lesson (`service_id 'new'`): one per swimmer, new families only (`newMemberOk` in routes.js).
- Program ages come from `programs.ages_label` ("7 – 14", "18+") via `ageRange()`; enforced in `POST /api/sessions/:id/roster`.
- QA scripts used for the walkthrough live outside the repo; rerun by clicking through the flows in this file.

## Maintenance requests (v0.2.0)
- `src/staff/Maintenance.jsx`: `MaintenancePage` (staff board + drawer), `RequestForm` (shared), `ReportProblem` (member).
- Statuses: open → in_progress → done (reopen allowed). Priority: low / normal / urgent. History is a JSON list on the row.
- Photos are stored as small JPEG data URLs on the row (fine for the demo; a real build would use file storage).

## Maintenance v2 + Landscaping (v0.2.1)
- Staff-only. Importance: low / medium / high / immediate. `needed_by` is local time 'YYYY-MM-DDTHH:MM' (or just a date).
- Landscaping table: title, location, date, end_date, start_min/end_min (null = all day), impact (" · "-joined tags).
- `LandscapingBanner` on the staff calendar links to Maintenance → Landscaping.

## Group X, members, resources (v0.3.0)
- Tables: `resources`, `gx_instructors`, `gx_classes` (weekly template: dow/start/duration/capacity/resource),
  `gx_bookings` (class_id+date, status booked|waitlist, attended), `gx_cancellations`, `tour_requests`; `families.member_type`.
- API: `GET /api/gx?from&days&familyId`, `GET /api/gx/:classId/:date`, `POST /api/gx/book|unbook|attendance|cancel-class|restore-class`,
  `GET/POST /api/tours`, `PATCH /api/tours/:id`.
- UI: `src/member/GroupX.jsx` (GroupX, MyClasses, Tour), `src/staff/GroupX.jsx`. `useNavStack` in kit = back button + phone back.
- More Group X classes: add rows to `gx_classes` (see `seedGroupX` in seed.js).
