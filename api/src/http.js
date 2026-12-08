// Small helpers shared by all the route files.

// Passes errors from async routes to the error handler in app.js.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function badRequest(res, fields) {
  return res.status(400).json({ error: "Please fix the highlighted fields.", fields });
}

function notFound(res) {
  return res.status(404).json({ error: "Not found." });
}

// Reads :id from the URL. Returns null if it is not a positive whole number.
function idParam(req) {
  const n = Number(req.params.id);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
}

module.exports = { wrap, badRequest, notFound, idParam };