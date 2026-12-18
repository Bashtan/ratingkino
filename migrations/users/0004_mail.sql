-- Email signups: "Tell me when it's streaming" and the Friday digest. functions/_lib/mail.js is the only
-- user, except that deleting an account (functions/_lib/account.js) also deletes the rows with its email.
-- Nothing is sent to a row until its owner has pressed the button behind the link we email them.
CREATE TABLE mail_subs (
  id              TEXT PRIMARY KEY,               -- random; the signed links in the emails name it
  email           TEXT NOT NULL,                  -- trimmed, lowercased
  kind            TEXT NOT NULL CHECK (kind IN ('title', 'digest')),
  title_key       TEXT NOT NULL DEFAULT '',       -- 'movie:27205', 'tv:1396', or '' for the digest
  title           TEXT NOT NULL DEFAULT '',       -- its name in the subscriber's language
  region          TEXT NOT NULL,                  -- ISO country: whose streaming services count
  lang            TEXT NOT NULL,
  user_id         TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at      INTEGER NOT NULL,
  confirm_sent_at INTEGER,                        -- NULL: the confirmation is still to be sent
  confirm_count   INTEGER NOT NULL DEFAULT 0,     -- which confirmation this is: part of Resend's idempotency key
  confirmed_at    INTEGER,                        -- NULL: deleted 48 hours after created_at
  last_issue      TEXT,                           -- the batch this row was last put in ('digest/<date>/<id>')
  last_sent_at    INTEGER,                        -- NULL while that batch isn't known to have gone out
  UNIQUE (email, kind, title_key)
);
CREATE INDEX idx_mail_title ON mail_subs(kind, title_key, confirmed_at);
CREATE INDEX idx_mail_confirmed ON mail_subs(kind, confirmed_at);   -- checked every minute
CREATE INDEX idx_mail_pending ON mail_subs(created_at) WHERE confirmed_at IS NULL;
CREATE INDEX idx_mail_user ON mail_subs(user_id);

-- The same sweep deletes old limit counts every minute, and should read only those.
CREATE INDEX idx_rate_limits_expires ON rate_limits(expires_at);
