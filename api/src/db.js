require("dotenv").config();
const { Pool, types } = require("pg");

// Return DATE columns as plain "YYYY-MM-DD" text, not JavaScript Date objects (avoids timezone shifts).
types.setTypeParser(1082, (value) => value);

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

// Neon needs SSL. Set DATABASE_SSL=false only for a local PostgreSQL.
const ssl =
  process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: true };

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl,
  max: 5,
});

pool.on("error", (err) => {
  console.error("Unexpected database error:", err.message);
});

module.exports = pool;