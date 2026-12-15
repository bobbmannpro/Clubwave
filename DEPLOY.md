# Putting Clubwave on the internet

Clubwave is one small server. It needs Node 22.5 or newer and **a disk that keeps its files** (each business is one
database file under `data/`). Hosts that wipe the disk on every restart will lose your data, so pick one with a
persistent disk.

## Easiest: Render

1. Push this repository to GitHub.
2. On render.com: **New → Blueprint**, pick the repository. `render.yaml` sets up the app and a 1 GB disk at `/data`.
3. When it's live, set `PUBLIC_URL` to the address Render gave you (or your own domain), then redeploy.

Any host that runs a Dockerfile and offers a persistent volume works the same way (Fly.io, Railway, a small VPS):
build the image, mount a volume at `/data`, set `DATA_DIR=/data`.

## Back up

Copy the whole `data/` folder. That's everything: `registry.db` lists the businesses, `b/<name>.db` is each one.

## Switch on the optional pieces

Nothing below is required. Until a piece is switched on, the app says so plainly (Settings → Connections) and never
claims a message was sent.

| What | Set these | Notes |
| --- | --- | --- |
| Email confirmations | `RESEND_API_KEY`, `EMAIL_FROM` | resend.com. Verify your sending domain there first. |
| Text confirmations | `TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM` | twilio.com. US numbers need A2P registration before texts deliver reliably. |
| Google Calendar two-way sync | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_URL` | See below. |

### Google Calendar

1. console.cloud.google.com → create a project → **APIs & Services → Library** → enable **Google Calendar API**.
2. **OAuth consent screen**: External. Add the scope `.../auth/calendar.events`. While the app is in "Testing",
   add each coach's Google address as a test user. To let anyone connect, submit the app for Google's verification
   (calendar scopes are "sensitive", so Google reviews them).
3. **Credentials → Create credentials → OAuth client ID → Web application**. Authorized redirect URI:
   `<PUBLIC_URL>/api/google/callback`.
4. Put the client ID and secret in the environment and restart. Each team member then connects under **Hours → Your calendar**.

What sync does: bookings, blocked time, program dates and classes are written to the coach's Google Calendar within a
few seconds of a change. Events on their Google Calendar (not marked "free") are read every 10 minutes and after each
change, and block booking here. The one-way calendar link on the same screen needs no setup at all.

**Status of this piece:** the sync logic is tested against a stand-in for Google's API. It has not yet been run
against real Google accounts, so do a real connect-and-book test before relying on it.

## Payments

There is no card processing yet. Staff mark each booking paid (cash, card reader, other). Adding Stripe is the
natural next step and needs a Stripe account.

## Locked out?

`npm run reset-password -- <business-link-name> <email> <new-password>` on the server.
Clients and staff: an owner or manager can make a reset link from the client's page or Settings → Team.
