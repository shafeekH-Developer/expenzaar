const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const pool = require("../db");
const {
  validateRegister,
  validateLogin,
  cleanEmail,
  cleanCode,
  isCode,
  isEmail,
  passwordError,
} = require("../validation");
const { setAuthCookie, clearAuthCookie, requireAuth } = require("../middleware/auth");
const { issueCode, checkCode } = require("../codes");
const { sendMail, MailError } = require("../mailer");
const { codeEmail } = require("../emails");

const router = express.Router();

const COST = 12;
// Used when the email is unknown, so a missing account takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-1", COST);
const BAD_CODE = "That code is not right, or it has expired. Check it, or ask for a new one.";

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

// Asking for, sending and entering codes. The code itself also has its own limits.
const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 10000 : 30, // tests make many calls from one address
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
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
  "id, name, email, monthly_saving_target_paise, cover_overspend_from_savings, email_verified";

// Makes a code and emails it. Returns false when it was asked for too soon (nothing is sent).
// Throws MailError if the email could not be sent.
async function sendCode(email, purpose) {
  const { code } = await issueCode(email, purpose);
  if (!code) return false;
  await sendMail({ to: email, ...codeEmail(purpose, code) });
  return true;
}

function mailFailed(res, err) {
  console.error("Email failed:", err.message);
  return res.status(502).json({ error: "We could not send the email. Please try again in a moment." });
}

// POST /api/auth/register   { name, email, password }
// Creates the account (not confirmed yet) and emails a code. The person is logged in only after
// entering the code. Registering again with an unconfirmed email replaces the earlier attempt.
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
      await pool.query(
        `INSERT INTO users (name, email, password_hash, email_verified)
         VALUES ($1, $2, $3, FALSE)`,
        [values.name, values.email, hash]
      );
    } catch (err) {
      if (err.code !== "23505") throw err;
      // The email exists. If it was never confirmed, this is the same person trying again.
      const replaced = await pool.query(
        `UPDATE users SET name = $1, password_hash = $2
          WHERE email = $3 AND email_verified = FALSE`,
        [values.name, hash, values.email]
      );
      if (!replaced.rowCount) {
        return res.status(409).json({
          error: "An account with this email already exists.",
          fields: { email: "This email is already registered." },
        });
      }
    }

    try {
      await sendCode(values.email, "register");
    } catch (err) {
      if (err instanceof MailError) return mailFailed(res, err);
      throw err;
    }
    res.status(202).json({ needsVerification: true, email: values.email });
  })
);

// POST /api/auth/verify-email   { email, code }
router.post(
  "/verify-email",
  codeLimiter,
  wrap(async (req, res) => {
    const email = cleanEmail(req.body && req.body.email);
    const code = cleanCode(req.body && req.body.code);
    if (!isEmail(email) || !isCode(code)) {
      return res.status(400).json({ error: BAD_CODE, fields: { code: BAD_CODE } });
    }

    const found = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE email = $1 AND email_verified = FALSE`,
      [email]
    );
    const user = found.rows[0];
    if (!user || !(await checkCode(email, "register", code))) {
      return res.status(400).json({ error: BAD_CODE, fields: { code: BAD_CODE } });
    }

    await pool.query("UPDATE users SET email_verified = TRUE WHERE id = $1", [user.id]);
    setAuthCookie(res, user.id);
    res.json({ user: publicUser(user) });
  })
);

// POST /api/auth/resend-code   { email }
// For an account that is waiting for its first code. Always answers the same way, so it does
// not tell anyone which emails have accounts. Only one code a minute is really sent.
router.post(
  "/resend-code",
  codeLimiter,
  wrap(async (req, res) => {
    const email = cleanEmail(req.body && req.body.email);
    if (isEmail(email)) {
      const { rows } = await pool.query("SELECT id FROM users WHERE email = $1 AND email_verified = FALSE", [
        email,
      ]);
      if (rows[0]) {
        try {
          await sendCode(email, "register");
        } catch (err) {
          if (err instanceof MailError) return mailFailed(res, err);
          throw err;
        }
      }
    }
    res.json({ ok: true });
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

    if (!user.email_verified) {
      // Right password, but the email was never confirmed: send a code and ask for it.
      try {
        await sendCode(user.email, "register");
      } catch (err) {
        if (err instanceof MailError) return mailFailed(res, err);
        throw err;
      }
      return res.status(403).json({
        error: "Please confirm your email first. We sent you a code.",
        needsVerification: true,
        email: user.email,
      });
    }

    setAuthCookie(res, user.id);
    res.json({ user: publicUser(user) });
  })
);

// POST /api/auth/forgot-password   { email }
// Always answers the same way, whether or not the email has an account.
router.post(
  "/forgot-password",
  codeLimiter,
  wrap(async (req, res) => {
    const email = cleanEmail(req.body && req.body.email);
    if (!isEmail(email)) {
      return res.status(400).json({ error: "Enter a valid email address.", fields: { email: "Enter a valid email address." } });
    }
    const { rows } = await pool.query("SELECT id FROM users WHERE email = $1 AND email_verified = TRUE", [email]);
    if (rows[0]) {
      try {
        await sendCode(email, "reset");
      } catch (err) {
        // Not shown to the visitor, or it would show which emails have accounts.
        console.error("Email failed:", err.message);
      }
    }
    res.json({ ok: true });
  })
);

// POST /api/auth/reset-password   { email, code, password }
router.post(
  "/reset-password",
  codeLimiter,
  wrap(async (req, res) => {
    const email = cleanEmail(req.body && req.body.email);
    const code = cleanCode(req.body && req.body.code);
    const password = req.body && typeof req.body.password === "string" ? req.body.password : "";

    const pwError = passwordError(password);
    if (pwError) {
      return res.status(400).json({ error: "Please fix the highlighted fields.", fields: { password: pwError } });
    }
    if (!isEmail(email) || !isCode(code)) {
      return res.status(400).json({ error: BAD_CODE, fields: { code: BAD_CODE } });
    }

    const { rows } = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (!rows[0] || !(await checkCode(email, "reset", code))) {
      return res.status(400).json({ error: BAD_CODE, fields: { code: BAD_CODE } });
    }

    // The code proves the person owns this email.
    const hash = await bcrypt.hash(password, COST);
    await pool.query("UPDATE users SET password_hash = $2, email_verified = TRUE WHERE id = $1", [
      rows[0].id,
      hash,
    ]);
    res.json({ ok: true });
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