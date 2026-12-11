// One-time email codes: 6 digits, valid for 10 minutes, five wrong guesses and the code is dead.
// Only a keyed hash of the code is stored, never the code itself.
const crypto = require("crypto");
const pool = require("./db");

const LIFETIME_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000; // one new code per minute
const HOURLY_LIMIT = 5; // at most five codes an hour for one email and purpose
const MAX_ATTEMPTS = 5;

function hashCode(email, purpose, code) {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(`${email}|${purpose}|${code}`)
    .digest("hex");
}

// Makes a new code for this email. Returns { code } or { code: null, reason } when asked too soon.
// The older codes stop working as soon as a new one is made.
async function issueCode(email, purpose, now = new Date()) {
  const last = await pool.query(
    `SELECT created_at FROM email_codes WHERE email = $1 AND purpose = $2
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [email, purpose]
  );
  if (last.rows[0] && now - new Date(last.rows[0].created_at) < COOLDOWN_MS) {
    return { code: null, reason: "cooldown" };
  }

  const hour = await pool.query(
    `SELECT COUNT(*) AS n FROM email_codes WHERE email = $1 AND purpose = $2 AND created_at > $3`,
    [email, purpose, new Date(now - 60 * 60 * 1000)]
  );
  if (Number(hour.rows[0].n) >= HOURLY_LIMIT) return { code: null, reason: "limit" };

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await pool.query(
    "UPDATE email_codes SET used_at = $3 WHERE email = $1 AND purpose = $2 AND used_at IS NULL",
    [email, purpose, now]
  );
  await pool.query(
    `INSERT INTO email_codes (email, purpose, code_hash, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [email, purpose, hashCode(email, purpose, code), new Date(now.getTime() + LIFETIME_MS), now]
  );
  return { code };
}

// True only for the newest code of this email, if it is unused, not expired, not guessed at too
// often, and right. A right code can be used once.
async function checkCode(email, purpose, code, now = new Date()) {
  const { rows } = await pool.query(
    `SELECT id, code_hash, expires_at FROM email_codes
      WHERE email = $1 AND purpose = $2 AND used_at IS NULL
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [email, purpose]
  );
  const row = rows[0];
  if (!row || new Date(row.expires_at) < now) return false;

  // Count the guess first, so several guesses sent at the same moment cannot beat the limit.
  const counted = await pool.query(
    "UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1 AND attempts < $2",
    [row.id, MAX_ATTEMPTS]
  );
  if (!counted.rowCount) return false;

  const expected = Buffer.from(row.code_hash);
  const given = Buffer.from(hashCode(email, purpose, code));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;

  const used = await pool.query(
    "UPDATE email_codes SET used_at = $2 WHERE id = $1 AND used_at IS NULL",
    [row.id, now]
  );
  return used.rowCount === 1;
}

module.exports = { issueCode, checkCode, LIFETIME_MS, COOLDOWN_MS, MAX_ATTEMPTS, HOURLY_LIMIT };