import { ordinal } from "./months.js";
import "./statement.css";

// Pick the day of the month a statement starts on (1 to 28).
export default function StatementDay({ value, onChange }) {
  const days = Array.from({ length: 28 }, (_, i) => i + 1);
  return (
    <fieldset className="field chips-field">
      <legend className="field-label">Statement day</legend>
      <div className="day-grid">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className="chip-btn day-btn"
            aria-pressed={value === d}
            aria-label={ordinal(d)}
            onClick={() => onChange(d)}
          >
            {d}
          </button>
        ))}
      </div>
    </fieldset>
  );
}