import { useEffect, useMemo, useState } from "react";
import { api } from "../../api.js";
import { monthName, prettyDate, rupees, todayLocal, daysBetween } from "../../format.js";
import Segmented from "../../components/Segmented.jsx";
import "./history.css";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "in", label: "Received" },
  { value: "out", label: "Spent" },
  { value: "savings", label: "Savings" },
];

const KIND_TEXT = {
  income: "Received",
  expense: "Spent",
  due: "Due paid",
  savings_in: "Savings",
  savings_out: "Savings",
};

function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function dayLabel(date, today) {
  const diff = daysBetween(date, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return prettyDate(date);
}

function matches(item, filter) {
  if (filter === "all") return true;
  if (filter === "in") return item.type === "income";
  if (filter === "out") return item.type === "expense" || item.type === "due";
  return item.type === "savings_in" || item.type === "savings_out";
}

export default function HistoryPanel() {
  const today = todayLocal();
  const thisMonth = today.slice(0, 7);

  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`/history?month=${month}`)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError("");
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [month]);

  const totals = useMemo(() => {
    const sum = (types) => items.filter((i) => types.includes(i.type)).reduce((n, i) => n + i.amountPaise, 0);
    const saved = sum(["savings_in"]) - sum(["savings_out"]);
    return { received: sum(["income"]), spent: sum(["expense", "due"]), saved };
  }, [items]);

  const shown = items.filter((i) => matches(i, filter));
  const days = [];
  for (const item of shown) {
    const last = days[days.length - 1];
    if (last && last.date === item.date) last.rows.push(item);
    else days.push({ date: item.date, rows: [item] });
  }

  return (
    <div>
      <div className="history-month">
        <button type="button" className="history-step" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
          ‹
        </button>
        <h2 className="history-month-name">{monthName(month, { year: true })}</h2>
        <button
          type="button"
          className="history-step"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= thisMonth}
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <div className="card history-totals">
        <div className="history-total">
          <span className="history-total-label">Received</span>
          <span className="history-total-value sign-in">{rupees(totals.received, { exact: true })}</span>
        </div>
        <div className="history-total">
          <span className="history-total-label">Spent</span>
          <span className="history-total-value">{rupees(totals.spent, { exact: true })}</span>
        </div>
        <div className="history-total">
          <span className="history-total-label">Saved</span>
          <span className="history-total-value">{rupees(totals.saved, { exact: true })}</span>
        </div>
      </div>

      <div className="history-filters">
        <Segmented name="history-filter" label="Show" value={filter} onChange={setFilter} options={FILTERS} />
      </div>

      {error && <p className="form-error">{error}</p>}
      {!error && !loading && shown.length === 0 && <p className="muted">Nothing here for this month.</p>}

      {days.map((day) => (
        <section key={day.date} aria-label={dayLabel(day.date, today)}>
          <h3 className="history-day">{dayLabel(day.date, today)}</h3>
          <ul className="rows">
            {day.rows.map((item) => (
              <li key={item.key} className="row">
                <div className="row-main">
                  <span className="row-title">{item.title}</span>
                  <span className="row-note">
                    {KIND_TEXT[item.type]}
                                      {item.note ? ` · ${item.note}` : ""}
                    {item.coveredPaise > 0 ? ` · ${rupees(item.coveredPaise, { exact: true })} cleared overspending` : ""} 
                  </span>
                </div>
                <span
                  className={`row-amount ${
                    item.type === "income" || item.type === "savings_in" ? "sign-in" : item.type === "savings_out" ? "sign-out" : ""
                  }`}
                >
                  {item.type === "income" || item.type === "savings_in" ? "+" : "-"}
                  {rupees(item.amountPaise, { exact: true })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}