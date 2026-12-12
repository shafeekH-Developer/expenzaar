-- Expense tracker database. Safe to run more than once.

CREATE TABLE IF NOT EXISTS users (
  id                           SERIAL PRIMARY KEY,
  name                         VARCHAR(80)  NOT NULL,
  email                        VARCHAR(254) NOT NULL UNIQUE,
  password_hash                TEXT         NOT NULL,
  monthly_saving_target_paise  BIGINT       NOT NULL DEFAULT 0 CHECK (monthly_saving_target_paise >= 0),
  cover_overspend_from_savings BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at                   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Money received: a monthly salary or a daily wage.
CREATE TABLE IF NOT EXISTS incomes (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_paise BIGINT      NOT NULL CHECK (amount_paise > 0),
  kind         VARCHAR(10) NOT NULL CHECK (kind IN ('monthly', 'daily')),
  source       VARCHAR(80) NOT NULL DEFAULT '',
  received_on  DATE        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS incomes_user_date ON incomes (user_id, received_on);

-- Repeating monthly items: rent, EMI, recharge, subscriptions.
CREATE TABLE IF NOT EXISTS bills (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         VARCHAR(80) NOT NULL,
  category     VARCHAR(40) NOT NULL DEFAULT 'other',
  amount_paise BIGINT      NOT NULL CHECK (amount_paise > 0),
  due_day      SMALLINT    NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  active       BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bills_user ON bills (user_id);

-- Daily spending: food, tea, dress and so on.
CREATE TABLE IF NOT EXISTS expenses (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_paise BIGINT       NOT NULL CHECK (amount_paise > 0),
  category     VARCHAR(40)  NOT NULL,
  note         VARCHAR(200) NOT NULL DEFAULT '',
  spent_on     DATE         NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_user_date ON expenses (user_id, spent_on);

-- Savings: money put in or taken out.
CREATE TABLE IF NOT EXISTS savings_entries (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_paise BIGINT       NOT NULL CHECK (amount_paise > 0),
  kind         VARCHAR(10)  NOT NULL CHECK (kind IN ('deposit', 'withdraw')),
  note         VARCHAR(200) NOT NULL DEFAULT '',
  entry_on     DATE         NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS savings_user_date ON savings_entries (user_id, entry_on);

-- Dues: one-time payments with a due date (credit card, fee, money owed).
CREATE TABLE IF NOT EXISTS dues (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        VARCHAR(100) NOT NULL,
  amount_paise BIGINT       NOT NULL CHECK (amount_paise > 0),
  due_on       DATE         NOT NULL,
  paid_at      TIMESTAMPTZ,
  note         VARCHAR(200) NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dues_user_due ON dues (user_id, due_on);

-- A paid due becomes an expense, so it comes out of this month's money like any spending.
-- due_id links the two, so "mark unpaid" can take the expense away again.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS due_id INTEGER REFERENCES dues(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS expenses_due ON expenses (due_id);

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

-- Email codes. New accounts must confirm their email, and a forgotten password is reset
-- with a code sent by email. Accounts that existed before this feature count as confirmed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS email_codes (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(254) NOT NULL,
  purpose    VARCHAR(10)  NOT NULL CHECK (purpose IN ('register', 'reset')),
  code_hash  TEXT         NOT NULL,
  attempts   SMALLINT     NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ  NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_codes_lookup ON email_codes (email, purpose, created_at);

-- First-login questions. pay_type and salary_range are only used to make suggestions.
-- statement_day is the day your statement period starts (the 13th means 13th to 12th).
-- onboarded_at is empty until the person has answered, or skipped, the questions.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pay_type VARCHAR(10) CHECK (pay_type IS NULL OR pay_type IN ('monthly', 'daily'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS salary_range VARCHAR(12);
ALTER TABLE users ADD COLUMN IF NOT EXISTS statement_day SMALLINT NOT NULL DEFAULT 1 CHECK (statement_day BETWEEN 1 AND 28);
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

-- Statement emails. statement_email is the opt-out switch. statement_emails records which
-- period was already emailed to whom, so each statement is sent only once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS statement_email BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS statement_emails (
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period_month CHAR(7)     NOT NULL,
  sent_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period_month)
);