import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { changeText, prettyDate, rupees, todayLocal } from "../format.js";
import StatementDay from "./statement/StatementDay.jsx";
import { cycleMonth, ordinal, periodName, periodTitle, shiftMonth } from "./statement/months.js";
import "./charts/charts.css";
import "./money/history.css";
import "./statement/statement.css";

// The statement of one period (a calendar month, or from the person's statement day to the day
// before it next month): what came in, what went out, and where it went.
export default function Statement() {
  const { user, updateUser } = useAuth();
  const day = user.statementDay;
  const thisMonth = cycleMonth(todayLocal(), day); // the period that is running now
  const lastMonth = shiftMonth(thisMonth, -1);
  const [params, setParams] = useSearchParams();
  const asked = params.get("month");
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked || "") && asked <= thisMonth ? asked : lastMonth;

  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    api(`/statement?month=${month}`)
      .then((res) => active && setData(res))
      .catch((err) => active && setError(err.message));
    try {
      localStorage.setItem(`statement-seen-${month}`, "1");
    } catch {
      // Storage can be blocked. The banner then simply stays.
    }
    return () => {
      active = false;
    };
  }, [month, day]);

  const go = (delta) => setParams({ month: shiftMonth(month, delta) }, { replace: true });

  return (
    <section>
      <h1 className="screen-title">Statement</h1>

      <div className="history-month">
        <button type="button" className="history-step" onClick={() => go(-1)} aria-label="Previous period">
          ‹
        </button>
        <h2 className="history-month-name">{periodTitle(month, day)}</h2>
        <button
          type="button"
          className="history-step"
          onClick={() => go(1)}
          disabled={month >= thisMonth}
          aria-label="Next period"
        >
          ›
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" role="status" aria-label="Loading your statement" />}
      {data && <Body s={data} thisMonth={thisMonth} day={day} />}

      <DayCard day={day} emailOn={user.statementEmail} onSaved={updateUser} />
    </section>
  );
}

function Body({ s, thisMonth, day }) {
  const name = periodName(s.month, day);

  if (!s.hasData) {
    return (
      <div className="card statement-card">
        <p className="statement-heading">Nothing recorded for {name}</p>
        <p className="statement-note">
          Add income, expenses or savings during this period and they will show up here the next time.
        </p>
      </div>
    );
  }

  const spentShare = s.receivedPaise > 0 ? Math.round((s.spentPaise * 100) / s.receivedPaise) : null;
  const percent = changeText(s.spentChangePercent);

  return (
    <>
      {s.month === thisMonth && <p className="statement-intro">This period is not over yet, so these numbers can still change.</p>}

      <section className="card statement-card" aria-label="Summary">
        <h3 className="statement-heading">{name} at a glance</h3>
        <dl className="statement-lines">
          <div>
            <dt>Money received</dt>
            <dd className="sign-in">{rupees(s.receivedPaise, { exact: true })}</dd>
          </div>
          <div>
            <dt>Money spent</dt>
            <dd>{rupees(s.spentPaise, { exact: true })}</dd>
          </div>
          <div className="statement-total">
            <dt>{s.keptPaise >= 0 ? "Not spent" : "Spent more than received"}</dt>
            <dd>{rupees(Math.abs(s.keptPaise), { exact: true })}</dd>
          </div>
        </dl>
        <p className="statement-sentence">
          {spentShare === null
            ? `You spent ${rupees(s.spentPaise, { exact: true })} and recorded no income in ${name}.`
            : s.keptPaise >= 0
              ? `You spent ${spentShare}% of the money you received.`
              : `You spent ${rupees(-s.keptPaise, { exact: true })} more than you received in ${name}. The extra came from money you already had.`}
        </p>
      </section>

      <section className="card statement-card" aria-label="Savings">
        <h3 className="statement-heading">Savings</h3>
        <dl className="statement-lines">
          <div>
            <dt>Put into savings</dt>
            <dd className="sign-in">{rupees(s.savedDepositedPaise, { exact: true })}</dd>
          </div>
          <div>
            <dt>Taken out</dt>
            <dd>{rupees(s.savedWithdrawnPaise, { exact: true })}</dd>
          </div>
          <div className="statement-total">
            <dt>{s.savedNetPaise >= 0 ? "Saved in " + name : "Taken from savings in " + name}</dt>
            <dd>{rupees(Math.abs(s.savedNetPaise), { exact: true })}</dd>
          </div>
        </dl>
      </section>

      <section className="card chart-card" aria-label="Where the money went">
        <div className="chart-head">
          <div>
            <h3 className="chart-title">Where the money went</h3>
            <p className="chart-sub">{rupees(s.spentPaise, { exact: true })} in total</p>
          </div>
        </div>
        {s.categories.length === 0 ? (
          <p className="muted">Nothing was spent in {name}.</p>
        ) : (
          <ul className="cat-list">
            {s.categories.map((c) => (
              <li key={c.category} className="cat-row">
                <div className="cat-line">
                  <span className="cat-name">{c.category}</span>
                  <span className="cat-amount">
                    {rupees(c.totalPaise, { exact: true })} <span className="cat-share">{Math.round(c.sharePercent)}%</span>
                  </span>
                </div>
                <div className="cat-track" aria-hidden="true">
                  <span className="cat-fill" style={{ width: `${(c.totalPaise * 100) / s.categories[0].totalPaise}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {s.spentPaise > 0 && (
        <section className="card statement-card" aria-label="Highlights">
          <h3 className="statement-heading">Highlights</h3>
          <dl className="statement-lines">
            <div>
              <dt>Biggest spending day</dt>
              <dd>
                {prettyDate(s.biggestDay.date)} · {rupees(s.biggestDay.totalPaise, { exact: true })}
              </dd>
            </div>
            <div>
              <dt>Average per day</dt>
              <dd>{rupees(s.averagePerDayPaise, { exact: true })}</dd>
            </div>
            <div>
              <dt>Days without spending</dt>
              <dd>
                {s.noSpendDays} of {s.daysInMonth}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="card statement-card" aria-label="Compared with the period before">
        <h3 className="statement-heading">Compared with the period before</h3>
        <p className="statement-sentence">
          {s.previousSpentPaise === 0
            ? s.spentPaise === 0
              ? "No spending was recorded in either period."
              : "No spending was recorded in the period before, so there is nothing to compare with."
            : s.spentChangePaise === 0
              ? `You spent the same as the period before (${rupees(s.previousSpentPaise, { exact: true })}).`
              : `You spent ${rupees(Math.abs(s.spentChangePaise), { exact: true })} ${s.spentChangePaise > 0 ? "more" : "less"} than the period before ${percent ? `(${percent})` : ""}. In that period it was ${rupees(s.previousSpentPaise, { exact: true })}.`}
        </p>
      </section>
    </>
  );
}

// Shows when the statement starts, and lets the person change it or turn the emails on or off.
function DayCard({ day, emailOn, onSaved }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(day);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const res = await api("/settings", { method: "PATCH", body: { statementDay: value } });
      onSaved(res.user);
      setOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleEmail(event) {
    const next = event.target.checked;
    setError("");
    try {
      const res = await api("/settings", { method: "PATCH", body: { statementEmail: next } });
      onSaved(res.user);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card statement-card" aria-label="Statement day">
      <h3 className="statement-heading">Statement day</h3>
      <p className="statement-note">
        {day === 1
          ? "Your statement covers each calendar month."
          : `Your statement runs from the ${ordinal(day)} to the ${ordinal(day - 1)} of the next month.`}{" "}
        Home and your daily limit still follow the calendar month.
      </p>
      <label className="check-row">
        <input type="checkbox" checked={emailOn} onChange={toggleEmail} />
        <span>Email me my statement when a period ends</span>
      </label>
      {open ? (
        <>
          <StatementDay value={value} onChange={setValue} />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary" type="button" disabled={busy || value === day} onClick={save}>
            {busy ? "Saving..." : "Save day"}
          </button>
        </>
      ) : (
        <button
          className="btn"
          type="button"
          onClick={() => {
            setValue(day);
            setOpen(true);
          }}
        >
          Change day
        </button>
      )}
      {!open && error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}