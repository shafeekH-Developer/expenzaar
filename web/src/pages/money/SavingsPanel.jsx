import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { useAuth } from "../../auth.jsx";
import { isAmount, paiseToInput, rupees, todayLocal } from "../../format.js";
import { useSummary } from "../../summary.jsx";
import { useCash } from "../../cash.jsx";
import Segmented from "../../components/Segmented.jsx";
import AmountField from "../../components/AmountField.jsx";
import TextField from "../../components/TextField.jsx";
import DeleteButton from "../../components/DeleteButton.jsx";

const KINDS = [
  { value: "deposit", label: "Add to savings" },
  { value: "withdraw", label: "Withdraw" },
];

export default function SavingsPanel() {
  const { user, updateUser } = useAuth();
  const { refresh, data: summary } = useSummary();
  const { fire } = useCash();

  const [balance, setBalance] = useState(null);
  const [entries, setEntries] = useState([]);
  const [listError, setListError] = useState("");

  const [kind, setKind] = useState("deposit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const [target, setTarget] = useState(paiseToInput(user.monthlySavingTargetPaise));
  const [targetError, setTargetError] = useState("");
  const [targetMessage, setTargetMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api("/savings");
      setBalance(res.balancePaise);
      setEntries(res.entries);
      setListError("");
    } catch (err) {
      setListError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Part of the savings may be covering this month's overspending. That is only a message:
  // the saved balance itself changes only when money is added or withdrawn.
  const covered = summary && summary.budget ? summary.budget.coveredFromSavingsPaise : 0;
  const left = balance === null ? null : balance - covered;

  async function submit(event) {
    event.preventDefault();
    const found = {};
    if (!isAmount(amount)) found.amount = "Enter an amount like 500.";
    else if (kind === "withdraw" && balance !== null && Math.round(Number(amount) * 100) > balance) {
      found.amount = `You only have ${rupees(balance, { exact: true })} saved.`;
    }
    setErrors(found);
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/savings", {
        method: "POST",
        body: { amount: amount.trim(), kind, note: note.trim(), entryOn: todayLocal() },
      });
      fire(kind === "deposit" ? "in" : "out", Math.round(Number(amount) * 100));
      setAmount("");
      setNote("");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      const f = err.fields || {};
      setErrors({ amount: f.amount });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await api(`/savings/${id}`, { method: "DELETE" });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setListError(err.message);
    }
  }

  async function saveTarget(event) {
    event.preventDefault();
    setTargetMessage("");
    if (!isAmount(target, { allowZero: true })) {
      setTargetError("Enter an amount like 2000, or 0 for no target.");
      return;
    }
    setTargetError("");
    try {
      const res = await api("/settings", { method: "PATCH", body: { monthlySavingTarget: target.trim() } });
      updateUser(res.user);
      setTargetMessage("Saving target updated.");
      await refresh();
    } catch (err) {
      setTargetError(err.message);
    }
  }

  async function toggleCover(checked) {
    try {
      const res = await api("/settings", { method: "PATCH", body: { coverOverspendFromSavings: checked } });
      updateUser(res.user);
      await refresh();
    } catch (err) {
      setTargetError(err.message);
    }
  }

  return (
    <div>
      <div className="card money-total">
        <p className="money-total-label">Savings balance</p>
        <p className="money-total-amount">{balance === null ? "..." : rupees(balance, { exact: true })}</p>
        {covered > 0 && (
          <p className="money-total-note">
            {rupees(covered, { exact: true })} of it is covering this month's overspending. Left after that:{" "}
            {rupees(left, { exact: true })}.
          </p>
        )}
      </div>

      <form className="card form stack-form" onSubmit={submit} noValidate>
        <Segmented name="savings-kind" label="Savings action" value={kind} onChange={setKind} options={KINDS} />
        <AmountField value={amount} onChange={setAmount} error={errors.amount} />
        <TextField
          label="Note (optional)"
          type="text"
          maxLength={200}
          placeholder="What is it for?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : kind === "deposit" ? "Add to savings" : "Withdraw"}
        </button>
      </form>

      <h2 className="section-title">Saving plan</h2>
      <form className="card form stack-form" onSubmit={saveTarget} noValidate>
        <AmountField label="Save each month" value={target} onChange={setTarget} error={targetError} />
        <p className="field-hint">This is set aside before your daily limit is worked out.</p>
        {targetMessage && <p className="form-success" role="status">{targetMessage}</p>}
        <button className="btn btn-primary" type="submit">Save target</button>
        <label className="check">
          <input
            type="checkbox"
            checked={user.coverOverspendFromSavings}
            onChange={(e) => toggleCover(e.target.checked)}
          />
          <span className="check-text">
            <span className="check-title">Cover overspending from my savings</span>
            <span className="check-hint">If you spend more than your monthly allowance, the extra is counted against your savings.</span>
          </span>
        </label>
      </form>

      <h2 className="section-title">History</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && entries.length === 0 && <p className="muted">No savings entries yet.</p>}
      <ul className="rows">
        {entries.map((e) => (
          <li key={e.id} className="row">
            <div className="row-main">
              <span className="row-title">{e.kind === "deposit" ? "Added" : "Withdrawn"}</span>
              <span className="row-note">{e.note ? `${e.entryOn} · ${e.note}` : e.entryOn}</span>
            </div>
            <span className={`row-amount ${e.kind === "deposit" ? "sign-in" : "sign-out"}`}>
              {e.kind === "deposit" ? "+" : "-"}
              {rupees(e.amountPaise, { exact: true })}
            </span>
            <DeleteButton what="savings entry" onConfirm={() => remove(e.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}