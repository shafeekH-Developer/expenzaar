require("dotenv").config();
const app = require("./app");

const port = Number(process.env.PORT) || 4000;

// On Render's free plan this API sleeps when nobody visits, and so does the Flask analytics
// service. When a visitor wakes this API, wake the analytics service at the same time, so
// the Home numbers are ready by the time they sign in. Failures are ignored on purpose.
function wakeAnalytics() {
  const base = process.env.ANALYTICS_URL;
  if (!base) return;
  fetch(new URL("/health", base), { signal: AbortSignal.timeout(90 * 1000) }).catch(() => {});
}

app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
  wakeAnalytics();
});