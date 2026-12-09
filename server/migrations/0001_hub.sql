-- Hub server tables (Cloudflare D1). Apply with:
--   npx wrangler d1 migrations apply hub --remote
-- Users are the SHA-256 (hex) of their Dexie Cloud user id. Times are milliseconds since 1970.

-- Each signed-in device: its key (hashed) and, while reminders are on there, its push subscription.
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Device',
  created_at INTEGER NOT NULL,
  -- Push subscription JSON; NULL while reminders are off on this device.
  sub TEXT
);
CREATE INDEX devices_uid ON devices (uid);

-- Notifications to send. A user's shared schedule has device_id ''; a device's own
-- (prayer times, one-offs like the end of a focus session) has its id.
CREATE TABLE reminders (
  uid TEXT NOT NULL,
  device_id TEXT NOT NULL DEFAULT '',
  -- 'schedule', 'prayer' or 'once'
  kind TEXT NOT NULL,
  -- Hash of the reminder, so an upload only writes what changed.
  h TEXT NOT NULL,
  at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL,
  tag TEXT NOT NULL,
  badge INTEGER,
  PRIMARY KEY (uid, device_id, kind, h)
) WITHOUT ROWID;
-- The every-minute job reads only the rows due now.
CREATE INDEX reminders_at ON reminders (at);

-- The hash of each user's last stored schedule, to say whether an upload changed it.
CREATE TABLE schedules (
  uid TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- The morning brief the server writes and sends at the user's chosen time.
CREATE TABLE briefs (
  uid TEXT PRIMARY KEY,
  -- When to write and send the next one.
  at INTEGER NOT NULL,
  -- 'pending', 'writing', 'sent' or 'skipped'
  state TEXT NOT NULL DEFAULT 'pending',
  -- The app's snapshot of that day (JSON); dropped once the brief is written.
  input TEXT,
  -- The brief that was written (JSON), for the app to show instead of writing its own.
  result TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX briefs_due ON briefs (state, at);

-- Accounts: Plus (a bigger AI allowance; no payments yet).
CREATE TABLE accounts (
  uid TEXT PRIMARY KEY,
  plus INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- AI requests each user made each day (UTC).
CREATE TABLE ai_daily (
  uid TEXT NOT NULL,
  day TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (uid, day)
) WITHOUT ROWID;

-- What AI cost each month (UTC), everyone together, in millionths of a dollar: spent, and
-- set aside for requests still running.
CREATE TABLE ai_spend (
  month TEXT PRIMARY KEY,
  spent INTEGER NOT NULL DEFAULT 0,
  reserved INTEGER NOT NULL DEFAULT 0
);

-- Rate limits: requests per key (a device, a user) in each time slot.
CREATE TABLE rate (
  key TEXT NOT NULL,
  slot INTEGER NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, slot)
) WITHOUT ROWID;

-- Sign-ins the half-hourly job keeps fresh (Whoop, Outlook), so it only reads those users' tokens.
CREATE TABLE connections (
  uid TEXT NOT NULL,
  provider TEXT NOT NULL,
  PRIMARY KEY (uid, provider)
) WITHOUT ROWID;

-- One-off jobs that are done (moving the older KV store across).
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
