import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { daysBetween, isAmount, prettyDate, rupees, todayLocal } from "../format.js";
import { useSummary } from "../summary.jsx";
import { useCash } from "../cash.jsx";
import AmountField from "../components/AmountField.jsx";
import TextField from "../components/TextField.jsx";
import DeleteButton from "../components/DeleteButton.jsx";
import "./money/money.css";
import "./dues/dues.css";

// "Due in 3 days", "Due today", "Overdue by 2 days"
function dueText(days) {
  const n = (count) => `${count} ${count === 1 ? "day" : "days"}`;
  if (days < 0) return `Overdue by ${n(-days)}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${n(days)}`;
}

function level(days) {
  if (days < 0) return "due-overdue";
  if (days === 0) return "due-today";
  if (days <= 7) return "due-soon";
  return "";
}

export default function Dues() {
  const { refresh, data: summary } = useSummary();
  const { fire } = useCash();
  const today = todayLocal();

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueOn, setDueOn] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState([]);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api("/dues");
      setItems(res.dues);
      setListError("");
    } catch (err) {
      setListError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    const found = {};
    if (!title.trim()) found.title = "Enter what the payment is for.";
    if (!isAmount(amount)) found.amount = "Enter an amount like 1500.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) found.dueOn = "Choose a due date.";
    setErrors(found);
    setMessage("");
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/dues", {
        method: "POST",
        body: { title: title.trim(), amount: amount.trim(), dueOn, note: note.trim() },
      });
      setMessage(`Added ${title.trim()}.`);
      setTitle("");
      setAmount("");
      setNote("");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      const f = err.fields || {};
      setErrors({ title: f.title, amount: f.amount, dueOn: f.dueOn });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(path, options) {
    try {
      await api(path, options);
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  // Paying a due takes the money out of this month. Say where it came from.
  async function pay(due) {
    setNotice("");
    const before = summary && summary.budget;
    try {
      await api(`/dues/${due.id}/pay`, { method: "POST", body: { paidOn: today } });
      fire("out", due.amountPaise);
      const [, fresh] = await Promise.all([load(), refresh()]);
      let text = `Paid ${due.title}: ${rupees(due.amountPaise, { exact: true })}.`;
      if (before && fresh && fresh.budget) {
        const fromSavings = fresh.budget.coveredFromSavingsPaise - before.coveredFromSavingsPaise;
        const over = fresh.budget.uncoveredPaise - before.uncoveredPaise;
        if (fromSavings > 0) text += ` ${rupees(fromSavings, { exact: true })} of it came out of your savings.`;
        if (over > 0) text += ` ${rupees(over, { exact: true })} is more than this month's money.`;
        if (fromSavings <= 0 && over <= 0) text += " It came out of this month's money.";
      }
      setNotice(text);
    } catch (err) {
      setListError(err.message);
    }
  }

  async function unpay(due) {
    setNotice("");
    await act(`/dues/${due.id}/unpay`, { method: "POST" });
    setNotice(`${due.title} is unpaid again, and its payment was taken out of your history.`);
  }

  const unpaid = items.filter((d) => !d.paid);
  const paid = items.filter((d) => d.paid);
  const unpaidTotal = unpaid.reduce((sum, d) => sum + d.amountPaise, 0);

  return (
    <section>
      <h1 className="screen-title">Dues</h1>

      <div className="card money-total">
        <p className="money-total-label">Still to pay</p>
        <p className="money-total-amount">{rupees(unpaidTotal, { exact: true })}</p>
        <p className="money-total-note">
          {unpaid.length === 0 ? "Nothing waiting." : `${unpaid.length} ${unpaid.length === 1 ? "payment" : "payments"} not paid yet.`}
        </p>
      </div>

      <form className="card form stack-form" onSubmit={submit} noValidate>
        <TextField
          label="What is it for?"
          type="text"
          maxLength={100}
          placeholder="College fee, loan to a friend"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={errors.title}
        />
        <AmountField value={amount} onChange={setAmount} error={errors.amount} />
        <TextField
          label="Due date"
          type="date"
          value={dueOn}
          onChange={(e) => setDueOn(e.target.value)}
          error={errors.dueOn}
        />
        <TextField
          label="Note (optional)"
          type="text"
          maxLength={200}
          placeholder="Anything to remember"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Add due"}
        </button>
      </form>

      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}

      <h2 className="section-title">Not paid</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && unpaid.length === 0 && <p className="muted">No unpaid dues.</p>}
      <ul className="rows">
        {unpaid.map((d) => {
          const days = daysBetween(today, d.dueOn);
          return (
            <li key={d.id} className={`row row-bills ${level(days)}`}>
              <div className="row-main">
                <span className="row-title">{d.title}</span>
                <span className="row-note">
                  {dueText(days)} · {prettyDate(d.dueOn)}
                </span>
                {d.note && <span className="row-note">{d.note}</span>}
              </div>
              <span className="row-amount">{rupees(d.amountPaise, { exact: true })}</span>
              <div className="row-actions">
                <button type="button" className="row-link" onClick={() => pay(d)}>
                  Mark paid
                </button>
                <DeleteButton what={`${d.title} due`} onConfirm={() => act(`/dues/${d.id}`, { method: "DELETE" })} />
              </div>
            </li>
          );
        })}
      </ul>

      {paid.length > 0 && (
        <>
          <h2 className="section-title">Paid</h2>
          <ul className="rows">
            {paid.map((d) => (
              <li key={d.id} className="row row-bills due-paid">
                <div className="row-main">
                  <span className="row-title">{d.title}</span>
                  <span className="row-note">Was due {prettyDate(d.dueOn)}</span>
                </div>
                <span className="row-amount">{rupees(d.amountPaise, { exact: true })}</span>
                <div className="row-actions">
                  <button type="button" className="row-link" onClick={() => unpay(d)}>
                    Mark unpaid
                  </button>
                  <DeleteButton what={`${d.title} due`} onConfirm={() => act(`/dues/${d.id}`, { method: "DELETE" })} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}