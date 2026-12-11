import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { changeText, prettyDate, rupees, todayLocal } from "../format.js";
import { longMonth, monthOnly, shiftMonth } from "./statement/months.js";
import "./charts/charts.css";
import "./money/history.css";
import "./statement/statement.css";

// The statement of one month: what came in, what went out, and where it went.
export default function Statement() {
  const thisMonth = todayLocal().slice(0, 7);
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
  }, [month]);

  const go = (delta) => setParams({ month: shiftMonth(month, delta) }, { replace: true });

  return (
    <section>
      <h1 className="screen-title">Statement</h1>

      <div className="history-month">
        <button type="button" className="history-step" onClick={() => go(-1)} aria-label="Previous month">
          ‹
        </button>
        <h2 className="history-month-name">{longMonth(month)}</h2>
        <button
          type="button"
          className="history-step"
          onClick={() => go(1)}
          disabled={month >= thisMonth}
          aria-label="Next month"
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
      {data && <Body s={data} thisMonth={thisMonth} />}
    </section>
  );
}

function Body({ s, thisMonth }) {
  const name = monthOnly(s.month);

  if (!s.hasData) {
    return (
      <div className="card statement-card">
        <p className="statement-heading">Nothing recorded for {name}</p>
        <p className="statement-note">
          Add income, expenses or savings during the month and they will show up here the next time.
        </p>
      </div>
    );
  }

  const spentShare = s.receivedPaise > 0 ? Math.round((s.spentPaise * 100) / s.receivedPaise) : null;
  const percent = changeText(s.spentChangePercent);

  return (
    <>
      {s.month === thisMonth && <p className="statement-intro">This month is not over yet, so these numbers can still change.</p>}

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

      <section className="card statement-card" aria-label="Compared with the month before">
        <h3 className="statement-heading">Compared with the month before</h3>
        <p className="statement-sentence">
          {s.previousSpentPaise === 0
            ? s.spentPaise === 0
              ? "No spending was recorded in either month."
              : "No spending was recorded in the month before, so there is nothing to compare with."
            : s.spentChangePaise === 0
              ? `You spent the same as the month before (${rupees(s.previousSpentPaise, { exact: true })}).`
              : `You spent ${rupees(Math.abs(s.spentChangePaise), { exact: true })} ${s.spentChangePaise > 0 ? "more" : "less"} than the month before ${percent ? `(${percent})` : ""}. That month it was ${rupees(s.previousSpentPaise, { exact: true })}.`}
        </p>
      </section>
    </>
  );
}