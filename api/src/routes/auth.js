const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const pool = require("../db");
const { validateRegister, validateLogin } = require("../validation");
const { setAuthCookie, clearAuthCookie, requireAuth } = require("../middleware/auth");

const router = express.Router();

const COST = 12;
// Used when the email is unknown, so a missing account takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-1", COST);

// Catches errors from async routes and passes them to the error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-up attempts. Please try again later." },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true, // only failed logins count
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please wait 15 minutes and try again." },
});

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    monthlySavingTargetPaise: Number(row.monthly_saving_target_paise),
    coverOverspendFromSavings: row.cover_overspend_from_savings,
  };
}

const USER_COLUMNS =
  "id, name, email, monthly_saving_target_paise, cover_overspend_from_savings";

// POST /api/auth/register
router.post(
  "/register",
  registerLimiter,
  wrap(async (req, res) => {
    const { errors, values } = validateRegister(req.body);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ error: "Please fix the highlighted fields.", fields: errors });
    }

    const hash = await bcrypt.hash(values.password, COST);
    try {
      const { rows } = await pool.query(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING ${USER_COLUMNS}`,
        [values.name, values.email, hash]
      );
      setAuthCookie(res, rows[0].id);
      res.status(201).json({ user: publicUser(rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({
          error: "An account with this email already exists.",
          fields: { email: "This email is already registered." },
        });
      }
      throw err;
    }
  })
);

// POST /api/auth/login
router.post(
  "/login",
  loginLimiter,
  wrap(async (req, res) => {
    const { ok, values } = validateLogin(req.body);
    if (!ok) {
      return res.status(400).json({ error: "Enter your email and password." });
    }

    const { rows } = await pool.query(
      `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
      [values.email]
    );
    const user = rows[0];
    const matches = await bcrypt.compare(values.password, user ? user.password_hash : DUMMY_HASH);

    if (!user || !matches) {
      return res.status(401).json({ error: "Incorrect email or password." });
    }

    setAuthCookie(res, user.id);
    res.json({ user: publicUser(user) });
  })
);

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me
router.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [
      req.userId,
    ]);
    if (!rows[0]) {
      clearAuthCookie(res);
      return res.status(401).json({ error: "Please log in." });
    }
    res.json({ user: publicUser(rows[0]) });
  })
);

module.exports = router;
