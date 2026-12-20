CREATE TABLE IF NOT EXISTS cheng_portfolio (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0,
    draft jsonb NOT NULL DEFAULT '[]',
    published jsonb
);
INSERT INTO cheng_portfolio (singleton) VALUES (true) ON CONFLICT DO NOTHING;
