CREATE TABLE IF NOT EXISTS cheng_world_showcase (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0,
    draft jsonb,
    published jsonb
);
INSERT INTO cheng_world_showcase (singleton) VALUES (true) ON CONFLICT DO NOTHING;
