require("dotenv").config();
const jwt = require("jsonwebtoken");

const COOKIE_NAME = "et_token";
const SECRET = process.env.JWT_SECRET;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

if (!SECRET || SECRET.length < 32) {
  console.error("JWT_SECRET is missing or too short (use at least 32 characters).");
  process.exit(1);
}

const isProd = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true, // JavaScript in the browser cannot read it
  secure: isProd, // HTTPS only on the live site
  sameSite: "lax",
  path: "/",
  maxAge: WEEK_MS,
};

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, SECRET, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
}

function setAuthCookie(res, userId) {
  res.cookie(COOKIE_NAME, signToken(userId), cookieOptions);
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
}

// Use on every route that needs a logged-in user. Sets req.userId.
function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: "Please log in." });
  }
  try {
    const payload = jwt.verify(token, SECRET, { algorithms: ["HS256"] });
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) throw new Error("bad subject");
    req.userId = id;
    next();
  } catch (err) {
    clearAuthCookie(res);
    res.status(401).json({ error: "Your session has expired. Please log in again." });
  }
}

module.exports = { setAuthCookie, clearAuthCookie, requireAuth };
