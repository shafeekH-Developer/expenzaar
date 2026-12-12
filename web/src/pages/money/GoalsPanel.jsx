import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { isAmount, prettyDate, rupees, todayLocal } from "../../format.js";
import { useSummary } from "../../summary.jsx";
import { useCash } from "../../cash.jsx";
import AmountField from "../../components/AmountField.jsx";
import Meter from "../../components/Meter.jsx";
import TextField from "../../components/TextField.jsx";
import DeleteButton from "../../components/DeleteButton.jsx";
import "./goals.css";

function monthsText(goal, target) {
  if (goal.funded) return "";
  if (goal.monthsToGo === null) return "Set a saving target on the Savings tab to see how long this will take.";
  const n = goal.monthsToGo;
  return `About ${n} ${n === 1 ? "month" : "months"} at your saving target of ${rupees(target)} a month.`;
}

export default function GoalsPanel() {
  const { refresh, data: summary } = useSummary();
  const { fire } = useCash();
  // Savings that already cover this month's overspending are not free for a goal.
  const reserved = summary && summary.budget ? summary.budget.coveredFromSavingsPaise : 0;

  const [state, setState] = useState(null);
  const [listError, setListError] = useState("");

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await api(`/goals?reserved=${reserved}`));
      setListError("");
    } catch (err) {
      setListError(err.message);
    }
  }, [reserved]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    const found = {};
    if (!name.trim()) found.name = "Enter what you are saving for.";
    if (!isAmount(price)) found.price = "Enter a price like 15000.";
    setErrors(found);
    setMessage("");
    setFormError("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/goals", { method: "POST", body: { name: name.trim(), price: price.trim() } });
      setMessage(`Added ${name.trim()}.`);
      setName("");
      setPrice("");
      await load();
    } catch (err) {
      const f = err.fields || {};
      setErrors({ name: f.name, price: f.price });
      setFormError(Object.keys(f).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function run(work) {
    setMessage("");
    try {
      await work();
      await load();
    } catch (err) {
      setListError(err.message);
    }
  }

  const move = (goal, direction) =>
    run(() => api(`/goals/${goal.id}/move`, { method: "POST", body: { direction } }));

  const remove = (goal) => run(() => api(`/goals/${goal.id}`, { method: "DELETE" }));

  async function buy(goal) {
    setMessage("");
    try {
      await api(`/goals/${goal.id}/buy`, {
        method: "POST",
        body: { boughtOn: todayLocal(), reserved },
      });
      await Promise.all([load(), refresh()]);
      fire("out", goal.pricePaise);
      setMessage(`You bought ${goal.name}. ${rupees(goal.pricePaise, { exact: true })} was taken out of your savings.`);
    } catch (err) {
      setListError(err.message);
    }
  }

  if (!state) {
    return listError ? <p className="form-error">{listError}</p> : <div className="skeleton" role="status" aria-label="Loading goals" />;
  }

  const { goals, bought, availablePaise, monthlySavingTargetPaise: target } = state;

  return (
    <div>
      <div className="card money-total">
        <p className="money-total-label">Savings for goals</p>
        <p className="money-total-amount">{rupees(availablePaise, { exact: true })}</p>
        <p className="money-total-note">
          {reserved > 0
            ? `Without the ${rupees(reserved, { exact: true })} that is covering this month's overspending. `
            : ""}
          Your savings fill the goals from the top, one after another.
        </p>
      </div>

      <form className="card form stack-form" onSubmit={submit} noValidate>
        <TextField
          label="What are you saving for?"
          type="text"
          maxLength={80}
          placeholder="Watch, bike, phone"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <AmountField label="Price" value={price} onChange={setPrice} error={errors.price} />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Add goal"}
        </button>
      </form>

      <h2 className="section-title">Goals</h2>
      {listError && <p className="form-error">{listError}</p>}
      {!listError && goals.length === 0 && <p className="muted">No goals yet. Add something you want to buy.</p>}

      {goals.map((g, index) => (
        <section key={g.id} className="card goal" aria-label={g.name}>
          <div className="goal-top">
            <h3 className="goal-name">{g.name}</h3>
            <span className="goal-price">{rupees(g.pricePaise, { exact: true })}</span>
          </div>
          <Meter
            value={g.savedPaise}
            max={g.pricePaise}
            status="green"
            label={`${rupees(g.savedPaise)} saved of ${rupees(g.pricePaise)}`}
          />
          <p className="goal-line">
            Saved {rupees(g.savedPaise, { exact: true })} of {rupees(g.pricePaise, { exact: true })}
          </p>
          {g.funded ? (
            <p className="goal-ready">Fully saved. You can buy it now.</p>
          ) : (
            <>
              <p className="goal-needed">{rupees(g.neededPaise, { exact: true })} more to reach this goal</p>
              <p className="goal-line">{monthsText(g, target)}</p>
            </>
          )}
          <div className="goal-actions">
            {index > 0 && (
              <button type="button" className="row-link" onClick={() => move(g, "up")} aria-label={`Move ${g.name} up`}>
                Move up
              </button>
            )}
            {index < goals.length - 1 && (
              <button type="button" className="row-link" onClick={() => move(g, "down")} aria-label={`Move ${g.name} down`}>
                Move down
              </button>
            )}
            <DeleteButton what={`${g.name} goal`} onConfirm={() => remove(g)} />
            {g.funded && (
              <button type="button" className="goal-buy" onClick={() => buy(g)}>
                Mark as bought
              </button>
            )}
          </div>
        </section>
      ))}

      {bought.length > 0 && (
        <>
          <h2 className="section-title">Bought</h2>
          <ul className="rows">
            {bought.map((g) => (
              <li key={g.id} className="row goal-bought">
                <div className="row-main">
                  <span className="row-title goal-name">{g.name}</span>
                  <span className="row-note">Bought on {prettyDate(g.boughtOn)}</span>
                </div>
                <span className="row-amount">{rupees(g.pricePaise, { exact: true })}</span>
                <DeleteButton what={`${g.name} from the bought list`} onConfirm={() => remove(g)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}