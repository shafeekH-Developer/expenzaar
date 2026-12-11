// One place that talks to the Express API. Every call goes to /api, which the dev server
// (and later the live host) passes on to Express, so the login cookie is sent automatically.

export class ApiError extends Error {
  constructor(message, status, fields = {}, data = null) {
    super(message);
    this.status = status;
    this.fields = fields; // per-field messages from the server, e.g. { email: "..." }
    this.data = data; // the whole reply, e.g. { needsVerification: true, email }
  }
}

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // an empty or non-JSON reply is handled below
  }

  if (!res.ok) {
    throw new ApiError(
      (data && data.error) || "Something went wrong. Please try again.",
      res.status,
      (data && data.fields) || {},
      data
    );
  }
  return data;
}