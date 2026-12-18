CREATE TABLE IF NOT EXISTS cheng_race_scores (
    track text NOT NULL,
    car text NOT NULL,
    race_day date NOT NULL,
    visitor text NOT NULL,
    tag text NOT NULL CHECK (tag ~ '^[A-Z0-9]{3}$'),
    country text NOT NULL CHECK (country = '' OR country ~ '^[a-z]{2}$'),
    duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 3500 AND 600000),
    checkpoint_ms integer[] NOT NULL CHECK (cardinality(checkpoint_ms) = 9),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (track, car, race_day, visitor)
);
CREATE INDEX IF NOT EXISTS cheng_race_scores_rank
    ON cheng_race_scores (track, car, race_day, duration_ms, recorded_at, visitor);
