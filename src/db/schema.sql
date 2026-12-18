-- TRY BOT v2 schema (Postgres / Neon). Every statement is idempotent.

CREATE TABLE IF NOT EXISTS guilds (
  id          TEXT PRIMARY KEY,
  name        TEXT,
  icon        TEXT,
  owner_id    TEXT,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at     TIMESTAMPTZ
);

-- Flexible per-guild settings, one row per feature key.
CREATE TABLE IF NOT EXISTS guild_config (
  guild_id    TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  value       JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS members (
  guild_id      TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  xp            BIGINT NOT NULL DEFAULT 0,
  level         INT NOT NULL DEFAULT 0,
  messages      BIGINT NOT NULL DEFAULT 0,
  voice_seconds BIGINT NOT NULL DEFAULT 0,
  last_xp_at    TIMESTAMPTZ,
  invited_by    TEXT,
  left_at       TIMESTAMPTZ,
  PRIMARY KEY (guild_id, user_id)
);
CREATE INDEX IF NOT EXISTS members_xp_idx ON members (guild_id, xp DESC);

CREATE TABLE IF NOT EXISTS level_roles (
  guild_id  TEXT NOT NULL,
  level     INT  NOT NULL,
  role_id   TEXT NOT NULL,
  PRIMARY KEY (guild_id, level)
);

-- One row per moderation action. Warnings are cases with type 'warn'.
CREATE TABLE IF NOT EXISTS cases (
  id           BIGSERIAL PRIMARY KEY,
  guild_id     TEXT NOT NULL,
  case_number  INT  NOT NULL,
  type         TEXT NOT NULL,          -- warn | timeout | kick | ban | unban | softban | note
  user_id      TEXT NOT NULL,
  mod_id       TEXT NOT NULL,
  reason       TEXT,
  duration_ms  BIGINT,
  expires_at   TIMESTAMPTZ,
  active       BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cases_guild_number_idx ON cases (guild_id, case_number);
CREATE INDEX IF NOT EXISTS cases_user_idx ON cases (guild_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ticket_counters (
  guild_id    TEXT PRIMARY KEY,
  next_number INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS tickets (
  id           BIGSERIAL PRIMARY KEY,
  guild_id     TEXT NOT NULL,
  number       INT  NOT NULL,
  channel_id   TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  type         TEXT NOT NULL,
  subject      TEXT,
  status       TEXT NOT NULL DEFAULT 'open',   -- open | closed | deleted
  claimed_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at    TIMESTAMPTZ,
  closed_by    TEXT,
  transcript   TEXT,
  rating       INT
);
CREATE INDEX IF NOT EXISTS tickets_open_idx ON tickets (guild_id, status);

CREATE TABLE IF NOT EXISTS ticket_panels (
  guild_id    TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  message_id  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, message_id)
);

CREATE TABLE IF NOT EXISTS ticket_blacklist (
  guild_id  TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  reason    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS giveaways (
  id           BIGSERIAL PRIMARY KEY,
  guild_id     TEXT NOT NULL,
  channel_id   TEXT NOT NULL,
  message_id   TEXT NOT NULL,
  prize        TEXT NOT NULL,
  description  TEXT,
  winners      INT NOT NULL DEFAULT 1,
  host_id      TEXT NOT NULL,
  requirements JSONB NOT NULL DEFAULT '{}'::jsonb,   -- {level, role_id, boosters_only}
  ends_at      TIMESTAMPTZ NOT NULL,
  ended        BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS giveaways_pending_idx ON giveaways (ended, ends_at);

-- giveaway upgrade (system 14): gates, guardrails, auditable draws
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';   -- active | ended | cancelled
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS gate_members INT;                        -- draw waits until the server reaches this size
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS invite_required INT NOT NULL DEFAULT 0;  -- verified invites needed to enter
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS min_account_days INT NOT NULL DEFAULT 7;
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS min_member_minutes INT NOT NULL DEFAULT 60;
ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS drawn_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS giveaway_draws (
  id          BIGSERIAL PRIMARY KEY,
  giveaway_id BIGINT NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,                 -- draw | reroll
  seed        TEXT NOT NULL,                 -- replayable: same seed + pool = same winners
  pool_hash   TEXT NOT NULL,
  pool_size   INT NOT NULL,
  winners     TEXT[] NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS giveaway_draws_giveaway_idx ON giveaway_draws (giveaway_id, id DESC);

CREATE TABLE IF NOT EXISTS guild_invites (
  guild_id   TEXT NOT NULL,
  code       TEXT NOT NULL,
  uses       INT NOT NULL DEFAULT 0,
  inviter_id TEXT,
  PRIMARY KEY (guild_id, code)
);

CREATE TABLE IF NOT EXISTS invites (
  guild_id            TEXT NOT NULL,
  invitee_id          TEXT NOT NULL,
  inviter_id          TEXT NOT NULL,
  invite_code         TEXT,
  account_created_at  TIMESTAMPTZ,
  joined_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at             TIMESTAMPTZ,
  PRIMARY KEY (guild_id, invitee_id)
);
CREATE INDEX IF NOT EXISTS invites_inviter_idx ON invites (guild_id, inviter_id) WHERE left_at IS NULL;

CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id BIGINT NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (giveaway_id, user_id)
);

CREATE TABLE IF NOT EXISTS reaction_roles (
  id          BIGSERIAL PRIMARY KEY,
  guild_id    TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  message_id  TEXT NOT NULL,
  emoji       TEXT NOT NULL,
  role_id     TEXT NOT NULL,
  mode        TEXT NOT NULL DEFAULT 'toggle',
  UNIQUE (guild_id, message_id, emoji)
);

CREATE TABLE IF NOT EXISTS autoroles (
  guild_id TEXT NOT NULL,
  role_id  TEXT NOT NULL,
  PRIMARY KEY (guild_id, role_id)
);

CREATE TABLE IF NOT EXISTS tagrole_state (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  has_tag    BOOLEAN NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS quotes (
  id         BIGSERIAL PRIMARY KEY,
  guild_id   TEXT NOT NULL,
  text       TEXT NOT NULL,
  author_id  TEXT,
  author_name TEXT,
  added_by   TEXT NOT NULL,
  channel_id TEXT,
  message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quotes_guild_idx ON quotes (guild_id, id DESC);

CREATE TABLE IF NOT EXISTS application_forms (
  id          BIGSERIAL PRIMARY KEY,
  guild_id    TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  questions   JSONB NOT NULL DEFAULT '[]'::jsonb,
  role_id     TEXT,
  review_channel_id TEXT,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS applications (
  id          BIGSERIAL PRIMARY KEY,
  guild_id    TEXT NOT NULL,
  form_id     BIGINT REFERENCES application_forms(id) ON DELETE SET NULL,
  user_id     TEXT NOT NULL,
  answers     JSONB NOT NULL DEFAULT '[]'::jsonb,
  status      TEXT NOT NULL DEFAULT 'pending',   -- pending | accepted | denied
  reviewer_id TEXT,
  note        TEXT,
  thread_id   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS applications_pending_idx ON applications (guild_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS islamic_daily (
  guild_id  TEXT NOT NULL,
  kind      TEXT NOT NULL,          -- verse | hadith | dua | quiz
  day       DATE NOT NULL,
  payload   JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (guild_id, kind, day)
);

CREATE TABLE IF NOT EXISTS quiz_scores (
  guild_id TEXT NOT NULL,
  user_id  TEXT NOT NULL,
  correct  INT NOT NULL DEFAULT 0,
  total    INT NOT NULL DEFAULT 0,
  streak   INT NOT NULL DEFAULT 0,
  best_streak INT NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS news_feeds (
  id         BIGSERIAL PRIMARY KEY,
  guild_id   TEXT NOT NULL,
  url        TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  name       TEXT,
  active     BOOLEAN NOT NULL DEFAULT true,
  last_seen  TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guild_id, url)
);

CREATE TABLE IF NOT EXISTS news_items (
  guild_id   TEXT NOT NULL,
  guid       TEXT NOT NULL,
  feed_url   TEXT,
  posted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, guid)
);

CREATE TABLE IF NOT EXISTS ai_channels (
  guild_id   TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  persona    TEXT,
  enabled    BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (guild_id, channel_id)
);

CREATE TABLE IF NOT EXISTS ai_usage (
  guild_id TEXT NOT NULL,
  user_id  TEXT NOT NULL,
  day      DATE NOT NULL,
  count    INT NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, day)
);

CREATE TABLE IF NOT EXISTS link_whitelist (
  guild_id TEXT NOT NULL,
  domain   TEXT NOT NULL,
  PRIMARY KEY (guild_id, domain)
);

CREATE TABLE IF NOT EXISTS dashboard_sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_stats (
  guild_id  TEXT NOT NULL,
  day       DATE NOT NULL,
  joins     INT NOT NULL DEFAULT 0,
  leaves    INT NOT NULL DEFAULT 0,
  messages  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);

-- Ticket channel created for a staff application (feeds the «تقديم إدارة» flow).
ALTER TABLE applications ADD COLUMN IF NOT EXISTS ticket_channel_id TEXT;
