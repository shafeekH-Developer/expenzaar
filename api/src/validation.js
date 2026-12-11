const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanName(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function cleanEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// bcrypt only uses the first 72 bytes, so longer passwords are refused.
function passwordError(password) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (Buffer.byteLength(password) > 72) return "Use at most 72 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Use at least one letter and one number.";
  }
  return null;
}

function validateRegister(body) {
  const name = cleanName(body && body.name);
  const email = cleanEmail(body && body.email);
  const password = body && typeof body.password === "string" ? body.password : "";

  const errors = {};
  if (name.length < 1 || name.length > 80) {
    errors.name = "Enter your name (up to 80 characters).";
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    errors.email = "Enter a valid email address.";
  }
  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  return { errors, values: { name, email, password } };
}

function validateLogin(body) {
  const email = cleanEmail(body && body.email);
  const password = body && typeof body.password === "string" ? body.password : "";
  const ok = email.length > 0 && password.length > 0 && password.length <= 200;
  return { ok, values: { email, password } };
}

// A 6 digit code typed by the person (spaces are ignored).
function cleanCode(value) {
  return typeof value === "string" ? value.replace(/\s+/g, "") : "";
}

function isCode(value) {
  return /^\d{6}$/.test(value);
}

function isEmail(value) {
  return EMAIL_RE.test(value) && value.length <= 254;
}

module.exports = {
  validateRegister,
  validateLogin,
  cleanEmail,
  cleanCode,
  isCode,
  isEmail,
  passwordError,
};