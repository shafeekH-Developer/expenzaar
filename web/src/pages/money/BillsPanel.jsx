import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { isAmount, ordinal, paiseToInput, rupees } from "../../format.js";
import { useSummary } from "../../summary.jsx";
import AmountField from "../../components/AmountField.jsx";
import TextField from "../../components/TextField.jsx";
import DeleteButton from "../../components/DeleteButton.jsx";

export default function BillsPanel() {
  const { refresh } = useSummary();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("1");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState([]);
  const [listError, setListError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api("/bills");
      setItems(res.bills);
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
    const day = Number(dueDay);
    if (!name.trim()) found.name = "Enter a name, e.g. Rent.";
    if (!isAmount(amount)) found.amount = "Enter an amount like 3500.";
    if (!Number.isInteger(day) || day < 1 || day > 31) found.dueDay = "Enter a day from 1 to 31.";
    setErrors(found);
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/bills", {
        method: "POST",
        body: { name: name.trim(), category: "bill", amount: amount.trim(), dueDay: day },
      });
      setName("");
      setAmount("");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name, amount: f.amount, dueDay: f.dueDay });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(bill) {
    try {
      await api(`/bills/${bill.id}`, {
        method: "PUT",
        body: {
          name: bill.name,
          category: bill.category,
          amount: paiseToInput(bill.amountPaise),
          dueDay: bill.dueDay,
          active: !bill.active,
        },
      });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  async function remove(id) {
    try {
      await api(`/bills/${id}`, { method: "DELETE" });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  const total = items.filter((b) => b.active).reduce((sum, b) => sum + b.amountPaise, 0);

  return (
    <div>
      <div className="card money-total">
        <p className="money-total-label">Bills every month</p>
        <p className="money-total-amount">{rupees(total, { exact: true })}</p>
        <p className="money-total-note">Taken out of your income before your daily limit is worked out.</p>
      </div>

      <form className="card form stack-form" onSubmit={submit} noValidate>
        <TextField
          label="Bill name"
          type="text"
          maxLength={80}
          placeholder="Rent, EMI, recharge"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <AmountField value={amount} onChange={setAmount} error={errors.amount} />
        <TextField
          label="Due day of the month"
          type="number"
          inputMode="numeric"
          min={1}
          max={31}
          value={dueDay}
          onChange={(e) => setDueDay(e.target.value)}
          error={errors.dueDay}
        />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Add bill"}
        </button>
      </form>

      <h2 className="section-title">Your bills</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && items.length === 0 && <p className="muted">No bills yet.</p>}
      <ul className="rows">
        {items.map((bill) => (
          <li key={bill.id} className={`row row-bills${bill.active ? "" : " row-paused"}`}>
            <div className="row-main">
              <span className="row-title">{bill.name}</span>
              <span className="row-note">
                Due on the {ordinal(bill.dueDay)}
                {bill.active ? "" : " · Paused"}
              </span>
            </div>
            <span className="row-amount">{rupees(bill.amountPaise, { exact: true })}</span>
            <div className="row-actions">
              <button type="button" className="row-link" onClick={() => toggle(bill)}>
                {bill.active ? "Pause" : "Resume"}
              </button>
              <DeleteButton what={`${bill.name} bill`} onConfirm={() => remove(bill.id)} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}