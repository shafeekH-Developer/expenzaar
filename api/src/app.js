const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const pool = require("./db");
const authRoutes = require("./routes/auth");
const incomeRoutes = require("./routes/incomes");
const billRoutes = require("./routes/bills");
const expenseRoutes = require("./routes/expenses");
const savingsRoutes = require("./routes/savings");
const dueRoutes = require("./routes/dues");
const settingsRoutes = require("./routes/settings");
const summaryRoutes = require("./routes/summary");
const historyRoutes = require("./routes/history");
const goalRoutes = require("./routes/goals");
const statementRoutes = require("./routes/statement");
const jobRoutes = require("./routes/jobs");

const app = express();

// On Render the app sits behind a proxy, so trust it for the real client IP.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// A general limit for every request. Login gets a stricter one later.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    console.error("Health check failed:", err.message);
    res.status(503).json({ status: "error", database: "unreachable" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/incomes", incomeRoutes);
app.use("/api/bills", billRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/savings", savingsRoutes);
app.use("/api/dues", dueRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/summary", summaryRoutes);
app.use("/api/history", historyRoutes);
app.use("/api/goals", goalRoutes);
app.use("/api/statement", statementRoutes);
app.use("/api", jobRoutes); // /api/jobs/send-statements and /api/unsubscribe

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Any error that was not handled elsewhere
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

module.exports = app;