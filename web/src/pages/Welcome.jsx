import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import Segmented from "../components/Segmented.jsx";
import StatementDay from "./statement/StatementDay.jsx";
import { ordinal } from "./statement/months.js";
import "./auth.css";
import "./statement/statement.css";

const PAY_TYPES = [
  { value: "monthly", label: "Monthly salary" },
  { value: "daily", label: "Daily wage" },
];

// Same keys as the API. The pay bands are monthly, so they suit both kinds of income.
const RANGES = [
  { value: "u15", label: "Under ₹15,000" },
  { value: "15-30", label: "₹15,000 to ₹30,000" },
  { value: "30-50", label: "₹30,000 to ₹50,000" },
  { value: "50-100", label: "₹50,000 to ₹1,00,000" },
  { value: "100+", label: "Above ₹1,00,000" },
];

// Shown once, right after the first login. Every question can be skipped.
export default function Welcome() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [payType, setPayType] = useState(user.payType || "monthly");
  const [range, setRange] = useState(user.salaryRange || null);
  const [day, setDay] = useState(user.statementDay || 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(body) {
    setBusy(true);
    setError("");
    try {
      const res = await api("/settings", { method: "PATCH", body: { ...body, onboarded: true } });
      updateUser(res.user);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const first = user.name.split(" ")[0];

  return (
    <main className="page auth">
      <h1 className="brand">Welcome, {first}</h1>
      <p className="tagline">Three quick questions. You can change them later.</p>

      <section className="card welcome-block" aria-label="How you are paid">
        <Segmented name="pay-type" label="How are you paid?" value={payType} onChange={setPayType} options={PAY_TYPES} />
      </section>

      <section className="card welcome-block" aria-label="Your monthly pay">
        <fieldset className="field chips-field">
          <legend className="field-label">About how much do you earn in a month?</legend>
          <div className="chips">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                className="chip-btn range-btn"
                aria-pressed={range === r.value}
                onClick={() => setRange(range === r.value ? null : r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <span className="field-hint">Only used to suggest amounts. Leave it empty if you prefer.</span>
        </fieldset>
      </section>

      <section className="card welcome-block" aria-label="Statement day">
        <StatementDay value={day} onChange={setDay} />
        <p className="field-hint">
          {payType === "monthly"
            ? `Pick the day your salary usually arrives. `
            : `Pick the day each monthly statement should start. `}
          {day === 1
            ? "Your statement will cover each calendar month."
            : `Your statement will run from the ${ordinal(day)} to the ${ordinal(day - 1)} of the next month.`}
        </p>
      </section>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="btn btn-primary"
        type="button"
        disabled={busy}
        onClick={() => save({ payType, salaryRange: range, statementDay: day })}
      >
        {busy ? "Saving..." : "Continue"}
      </button>
      <button className="link-btn welcome-skip" type="button" disabled={busy} onClick={() => save({})}>
        Skip for now
      </button>
    </main>
  );
}