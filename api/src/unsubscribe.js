// Signed links, so an email can switch statement emails off with one tap and no login.
// The link can only switch emails OFF for the one person it was made for.
const crypto = require("crypto");

function tokenFor(userId) {
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update(`unsubscribe|${userId}`).digest("hex");
}

function validToken(userId, token) {
  if (typeof token !== "string") return false;
  const expected = Buffer.from(tokenFor(userId));
  const given = Buffer.from(token);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

module.exports = { tokenFor, validToken };