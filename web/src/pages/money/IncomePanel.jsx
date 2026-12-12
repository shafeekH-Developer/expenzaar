import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { isAmount, rupees, todayLocal } from "../../format.js";
import { useAuth } from "../../auth.jsx";
import { useSummary } from "../../summary.jsx";
import { useCash } from "../../cash.jsx";
import Segmented from "../../components/Segmented.jsx";
import AmountField from "../../components/AmountField.jsx";
import TextField from "../../components/TextField.jsx";
import DeleteButton from "../../components/DeleteButton.jsx";

// What the person chose on the first-login screen. Only a hint under the amount.
const RANGE_TEXT = {
  u15: "under ₹15,000",
  "15-30": "₹15,000 to ₹30,000",
  "30-50": "₹30,000 to ₹50,000",
  "50-100": "₹50,000 to ₹1,00,000",
  "100+": "above ₹1,00,000",
};

const KINDS = [
  { value: "monthly", label: "Monthly salary" },
  { value: "daily", label: "Daily wage" },
];

export default function IncomePanel() {
  const { refresh, data: summary } = useSummary();
  const { fire } = useCash();
  const { user } = useAuth();
  const month = todayLocal().slice(0, 7);

  const [kind, setKind] = useState("monthly");
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState([]);
  const [listError, setListError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api(`/incomes?month=${month}`);
      setItems(res.incomes);
      setListError("");
    } catch (err) {
      setListError(err.message);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    const found = {};
    if (!isAmount(amount)) found.amount = "Enter an amount like 25000 or 800.50.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) found.date = "Choose a date.";
    setErrors(found);
    setMessage("");
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const before = summary && summary.budget;
      await api("/incomes", {
        method: "POST",
        body: { amount: amount.trim(), kind, source: source.trim(), receivedOn: date },
      });
      const [, fresh] = await Promise.all([load(), refresh()]);
      const paise = Math.round(Number(amount) * 100);
      fire("in", paise);
      let text = `Added ${rupees(paise, { exact: true })}.`;
      // New money pays off any overspending first, whatever the amount.
      if (before && fresh && fresh.budget && before.overspendPaise > 0) {
        const cleared = before.overspendPaise - fresh.budget.overspendPaise;
        if (cleared > 0) text += ` ${rupees(cleared, { exact: true })} of it went to clear your overspending.`;
        text +=
          fresh.budget.overspendPaise > 0
            ? ` You are still ${rupees(fresh.budget.overspendPaise, { exact: true })} over.`
            : " You are no longer over budget.";
      }
      setMessage(text);
      setAmount("");
      setSource("");
    } catch (err) {
      const f = err.fields || {};
      setErrors({ amount: f.amount, date: f.receivedOn });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await api(`/incomes/${id}`, { method: "DELETE" });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  const total = items.reduce((sum, i) => sum + i.amountPaise, 0);

  return (
    <div>
      <div className="card money-total">
        <p className="money-total-label">Received this month</p>
        <p className="money-total-amount">{rupees(total, { exact: true })}</p>
        <p className="money-total-note">Only money dated today or earlier counts toward your limit.</p>
      </div>

      <form className="card form stack-form" onSubmit={submit} noValidate>
        <Segmented name="income-kind" label="Type of income" value={kind} onChange={setKind} options={KINDS} />
        <AmountField
          label={kind === "monthly" ? "Salary" : "Wage for the day"}
          value={amount}
          onChange={setAmount}
          error={errors.amount}
        />
        {kind === "monthly" && RANGE_TEXT[user.salaryRange] && (
          <p className="field-hint">You said you earn {RANGE_TEXT[user.salaryRange]} a month.</p>
        )}
        {kind === "daily" && (
          <p className="field-hint">Add one entry for each day you are paid.</p>
        )}
        <TextField
          label="Source (optional)"
          type="text"
          maxLength={80}
          placeholder="Where it came from"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <TextField
          label="Received on"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.date}
        />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Add income"}
        </button>
      </form>

      <h2 className="section-title">This month</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && items.length === 0 && <p className="muted">No income added for this month yet.</p>}
      <ul className="rows">
        {items.map((item) => (
          <li key={item.id} className="row">
            <div className="row-main">
              <span className="row-title">{item.source || (item.kind === "monthly" ? "Salary" : "Daily wage")}</span>
              <span className="row-note">{item.receivedOn}</span>
            </div>
            <span className="row-amount sign-in">{rupees(item.amountPaise, { exact: true })}</span>
            <DeleteButton what={`income of ${rupees(item.amountPaise, { exact: true })}`} onConfirm={() => remove(item.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}