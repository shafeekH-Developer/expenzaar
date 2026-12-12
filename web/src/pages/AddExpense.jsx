import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { rupees, todayLocal } from "../format.js";
import { useSummary } from "../summary.jsx";
import { useCash } from "../cash.jsx";

const CATEGORIES = ["food", "tea", "travel", "dress", "shopping", "health", "other"];
const AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/;

export default function AddExpense() {
  const { data, refresh } = useSummary();
  const { fire } = useCash();

  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [note, setNote] = useState("");

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState([]);
  const [listError, setListError] = useState("");

  // The expenses already saved for the chosen date.
  const loadDay = useCallback(async () => {
    try {
      const res = await api(`/expenses?from=${date}&to=${date}`);
      setItems(res.expenses);
      setListError("");
    } catch (err) {
      setListError(err.message);
    }
  }, [date]);

  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) loadDay();
  }, [date, loadDay]);

  async function submit(event) {
    event.preventDefault();
    const chosen = category === "other" ? custom.trim().toLowerCase() : category;

    const found = {};
    if (!AMOUNT_RE.test(amount.trim()) || Number(amount) === 0) {
      found.amount = "Enter an amount like 40 or 40.50.";
    }
    if (!chosen) found.category = category === "other" ? "Type a category." : "Choose a category.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) found.date = "Choose a date.";
    setErrors(found);
    setMessage("");
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/expenses", {
        method: "POST",
        body: { amount: amount.trim(), category: chosen, note: note.trim(), spentOn: date },
      });
      const paise = Math.round(Number(amount) * 100);
      fire("out", paise);
      setMessage(`Added ${rupees(paise, { exact: true })} for ${chosen}.`);
      setAmount("");
      setNote("");
      // Keep the category and date: people often add several in a row.
      await Promise.all([loadDay(), refresh()]);
    } catch (err) {
      const f = err.fields || {};
      setErrors({ amount: f.amount, category: f.category, date: f.spentOn });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await api(`/expenses/${id}`, { method: "DELETE" });
      setMessage("");
      await Promise.all([loadDay(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  const b = data ? data.budget : null;
  const isToday = date === todayLocal();

  return (
    <section>
      <h1 className="screen-title">Add an expense</h1>

      {b && (
        <p className={`left-line left-${b.todayStatus}`}>
          {b.todayLeftPaise >= 0
            ? `You can still spend ${rupees(b.todayLeftPaise)} today.`
            : `You are over today's limit by ${rupees(-b.todayLeftPaise)}.`}
        </p>
      )}

      <form className="card form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Amount</span>
          <span className="amount-wrap">
            <span className="amount-symbol" aria-hidden="true">
              ₹
            </span>
            <input
              className="amount-input"
              name="amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={Boolean(errors.amount)}
              autoFocus
            />
          </span>
          {errors.amount && (
            <span className="field-error" role="alert">
              {errors.amount}
            </span>
          )}
        </label>

        <fieldset className="field chips-field">
          <legend className="field-label">Category</legend>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className="chip-btn"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          {category === "other" && (
            <input
              className="plain-input"
              type="text"
              placeholder="Type a category, e.g. recharge"
              maxLength={40}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-label="Custom category"
            />
          )}
          {errors.category && (
            <span className="field-error" role="alert">
              {errors.category}
            </span>
          )}
        </fieldset>

        <label className="field">
          <span className="field-label">Date</span>
          <input
            className="plain-input"
            type="date"
            value={date}
            max={todayLocal()}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={Boolean(errors.date)}
          />
          {errors.date && (
            <span className="field-error" role="alert">
              {errors.date}
            </span>
          )}
        </label>

        <label className="field">
          <span className="field-label">Note (optional)</span>
          <input
            className="plain-input"
            type="text"
            maxLength={200}
            placeholder="What was it for?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        {message && (
          <p className="form-success" role="status">
            {message}
          </p>
        )}

        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Add expense"}
        </button>
      </form>

      <h2 className="list-title">{isToday ? "Today" : date}</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && items.length === 0 && <p className="muted">Nothing added for this day yet.</p>}
      <ul className="rows">
        {items.map((item) => (
          <ExpenseRow key={item.id} item={item} onDelete={remove} />
        ))}
      </ul>
    </section>
  );
}

// Delete needs a second tap, so a slip of the thumb does not remove an expense.
function ExpenseRow({ item, onDelete }) {
  const [sure, setSure] = useState(false);

  useEffect(() => {
    if (!sure) return undefined;
    const timer = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(timer);
  }, [sure]);

  return (
    <li className="row">
      <div className="row-main">
        <span className="row-title">{item.category}</span>
        {item.note && <span className="row-note">{item.note}</span>}
      </div>
      <span className="row-amount">{rupees(item.amountPaise, { exact: true })}</span>
      <button
        className={`row-delete${sure ? " row-delete-sure" : ""}`}
        onClick={() => (sure ? onDelete(item.id) : setSure(true))}
        aria-label={sure ? `Confirm: delete ${item.category} expense` : `Delete ${item.category} expense`}
      >
        {sure ? "Tap again" : "Delete"}
      </button>
    </li>
  );
}