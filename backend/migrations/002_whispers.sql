CREATE TABLE IF NOT EXISTS cheng_whispers (
    id text PRIMARY KEY,
    visitor text NOT NULL,
    peer_hash text NOT NULL,
    request_id text NOT NULL,
    payload_hash text NOT NULL,
    x double precision NOT NULL CHECK (x BETWEEN -96 AND 96),
    y double precision NOT NULL CHECK (y BETWEEN -8 AND 24),
    z double precision NOT NULL CHECK (z BETWEEN -96 AND 96),
    message text NOT NULL CHECK (char_length(message) <= 30),
    country text NOT NULL CHECK (country = '' OR country ~ '^[a-z]{2}$'),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'discarded')),
    created_at timestamptz NOT NULL DEFAULT now(),
    approved_at timestamptz,
    UNIQUE (visitor, request_id)
);
CREATE INDEX IF NOT EXISTS cheng_whispers_public
    ON cheng_whispers (approved_at DESC, id DESC) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS cheng_whispers_pending
    ON cheng_whispers (created_at ASC, id ASC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS cheng_whispers_by_visitor ON cheng_whispers (visitor, created_at);
CREATE INDEX IF NOT EXISTS cheng_whispers_by_peer ON cheng_whispers (peer_hash, created_at);
