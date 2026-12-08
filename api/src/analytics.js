// Talks to the Flask analytics service. Only this server knows the shared key.

// Render's free plan puts a service to sleep. Waking it can take up to a minute.
const TIMEOUT_MS = 60 * 1000;

class AnalyticsError extends Error {}

async function postToAnalytics(path, body) {
  const baseUrl = process.env.ANALYTICS_URL;
  const key = process.env.ANALYTICS_KEY;
  if (!baseUrl || !key) {
    throw new AnalyticsError("ANALYTICS_URL or ANALYTICS_KEY is missing in .env");
  }

  let res;
  try {
    res = await fetch(new URL(path, baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Analytics-Key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new AnalyticsError(`Could not reach the analytics service (${err.name})`);
  }

  if (!res.ok) {
    // Log what Flask said (it never contains the key) so problems are easy to find.
    const text = await res.text().catch(() => "");
    throw new AnalyticsError(`Analytics service replied ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

module.exports = { postToAnalytics, AnalyticsError };