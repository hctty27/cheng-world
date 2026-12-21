CREATE TABLE IF NOT EXISTS cheng_visitor_sessions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    visitor text NOT NULL,
    opened_at timestamptz NOT NULL,
    driving_at timestamptz,
    last_seen_at timestamptz NOT NULL,
    last_active_at timestamptz,
    play_ms bigint NOT NULL DEFAULT 0 CHECK (play_ms >= 0),
    client_ip text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS cheng_visitor_lookup
    ON cheng_visitor_sessions (visitor, id DESC);
CREATE INDEX IF NOT EXISTS cheng_visitor_recent
    ON cheng_visitor_sessions (opened_at DESC, id DESC);
