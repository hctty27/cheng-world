CREATE TABLE IF NOT EXISTS cheng_world_season (
    id text PRIMARY KEY CHECK (id = 'riversideChristmas'),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    enabled boolean NOT NULL DEFAULT true,
    starts_on text NOT NULL DEFAULT '12-01',
    ends_on text NOT NULL DEFAULT '12-31'
);
INSERT INTO cheng_world_season (id) VALUES ('riversideChristmas') ON CONFLICT DO NOTHING;
