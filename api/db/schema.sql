
-- Goals: things to save for (a watch, a bike). Savings fill them in order of position.
-- A goal that is bought takes its price out of savings (a withdraw entry) and keeps bought_on.
CREATE TABLE IF NOT EXISTS goals (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(80)  NOT NULL,
  price_paise BIGINT       NOT NULL CHECK (price_paise > 0),
  position    INTEGER      NOT NULL,
  bought_on   DATE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goals_user ON goals (user_id, position);