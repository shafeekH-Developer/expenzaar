import { Link } from "react-router-dom";
import AnimatedRupees from "../components/AnimatedRupees.jsx";
import Meter from "../components/Meter.jsx";
import { changeText, differenceText, rupees, todayLocal } from "../format.js";
import { useAuth } from "../auth.jsx";
import { cycleMonth, daysIntoPeriod, periodName, shiftMonth } from "./statement/months.js";
import "./statement/statement.css";
import { useSummary } from "../summary.jsx";
import InstallCard from "../install.jsx";

const STATUS_WORDS = {
  green: "On track",
  amber: "Close to the limit",
  red: "Over the limit",
};

export default function Home() {
  const { data, error, loading, waking, refresh } = useSummary();
  const { user } = useAuth();

  if (loading) {
    return (
      <>
        <div className="skeleton" role="status" aria-label="Loading your numbers" />
        {waking && (
          <p className="muted" style={{ margin: "12px 4px 0", textAlign: "center" }}>
            Waking up the server. This can take up to a minute the first time.
          </p>
        )}
      </>
    );
  }

  if (!data) {
    return (
      <section className="card notice">
        <p className="notice-title">Could not load your numbers</p>
        <p className="muted">{error}</p>
        <button className="btn btn-primary" onClick={refresh}>
          Try again
        </button>
      </section>
    );
  }

  const { budget: b, trends: t } = data;
  const overToday = b.todayLeftPaise < 0;
  const overMonth = b.monthLeftPaise < 0;
  // Month's money is finished, but savings pay for the extra: a warning, not yet an alarm.
  const usingSavings = overMonth && b.coveredFromSavingsPaise > 0 && b.uncoveredPaise === 0;
  // Month's money and savings are both used up: the real overlimit.
  const overLimit = overMonth && b.uncoveredPaise > 0;
  const heroStatus = usingSavings ? "amber" : b.todayStatus;
  const monthStatus = usingSavings ? "amber" : b.monthStatus;
  // Over today's limit, but the month still has money: say so, and what tomorrow looks like.
  const overTodayOnly = overToday && !overMonth && b.daysLeft > 1;
  const tomorrowLimit = overTodayOnly ? Math.floor(b.monthLeftPaise / (b.daysLeft - 1)) : 0;
  // The last finished statement: shown at the top during the first week of a new period, until opened.
  const today = todayLocal();
  const day = user.statementDay;
  const current = cycleMonth(today, day);
  const lastMonth = shiftMonth(current, -1); // named by the month the period started in
  let statementSeen = false;
  try {
    statementSeen = localStorage.getItem(`statement-seen-${lastMonth}`) === "1";
  } catch {
    // Storage can be blocked. Then the banner just stays for the week.
  }
  const statementBanner = daysIntoPeriod(today, current, day) <= 6 && !statementSeen;
  const chipWords = (status) => (usingSavings ? "Using savings" : STATUS_WORDS[status]);

  return (
    <div className="stack">
      {error && <p className="banner banner-amber">{error} Showing your last numbers.</p>}

      {statementBanner && (
        <Link className="banner banner-amber statement-banner" to={`/statement?month=${lastMonth}`}>
          <strong>Your {periodName(lastMonth, day)} statement is ready</strong>
          See what you received, what you spent and where the money went.
        </Link>
      )}

      <InstallCard />

      {b.incomePaise === 0 && (
        <section className="card notice">
          <p className="notice-title">Add your income for this month</p>
          <p className="muted">
            Your daily allowance is worked out from the money you have received, minus your bills.
          </p>
          <Link className="btn btn-primary btn-link" to="/money">
            Add income
          </Link>
        </section>
      )}

      {/* The main number: what is left to spend today. */}
      <section className={`hero hero-${heroStatus}`} aria-live="polite">
        <div className="hero-top">
          <p className="hero-label">
            {usingSavings
              ? "This month's money is finished"
              : overLimit
                ? "You are over your limit"
                : overToday
                  ? "Over today's limit by"
                  : "You can spend today"}
          </p>
          <span className={`chip chip-${heroStatus}`}>{chipWords(b.todayStatus)}</span>
        </div>
        <p className="hero-amount">
          <AnimatedRupees paise={Math.abs(b.todayLeftPaise)} memo="hero" invert={overToday} />
        </p>
        <Meter
          value={b.spentTodayPaise}
          max={b.dailyLimitPaise}
          status={heroStatus}
          label={`Spent ${rupees(b.spentTodayPaise)} of today's limit of ${rupees(b.dailyLimitPaise)}`}
        />
        <p className="hero-sub">
          {usingSavings
            ? `You are now using your savings: ${rupees(b.coveredFromSavingsPaise)} taken so far. Savings left: ${rupees(b.savingsAfterCoverPaise)}.`
            : overLimit
              ? `This month's money is used up and your savings cannot cover the rest. You are ${rupees(b.uncoveredPaise)} over.`
              : `Spent ${rupees(b.spentTodayPaise, { exact: true })} of ${rupees(b.dailyLimitPaise)} today`}
        </p>
        {overTodayOnly && (
          <p className="hero-sub">
            This month still has {rupees(b.monthLeftPaise)} left. Tomorrow's limit will be about{" "}
            {rupees(tomorrowLimit)}.
          </p>
        )}
      </section>

      {/* This month. */}
      <section className="card panel">
        <div className="panel-top">
          <h2 className="panel-title">
            {usingSavings ? "Taken from your savings" : overMonth ? "Over budget this month" : "Left this month"}
          </h2>
          <span className={`chip chip-${monthStatus}`}>{chipWords(b.monthStatus)}</span>
        </div>
        <p className="panel-amount">{rupees(Math.abs(b.monthLeftPaise))}</p>
        <Meter
          value={b.spentMonthPaise}
          max={b.monthAllowancePaise}
          status={monthStatus}
          label={`Spent ${rupees(b.spentMonthPaise)} of ${rupees(b.monthAllowancePaise)} this month`}
        />
        <p className="muted panel-sub">
          Spent {rupees(b.spentMonthPaise, { exact: true })} of {rupees(b.monthAllowancePaise)} ·{" "}
          {b.daysLeft} {b.daysLeft === 1 ? "day" : "days"} left
        </p>

        <dl className="breakdown">
          <div>
            <dt>Income received</dt>
            <dd>{rupees(b.incomePaise)}</dd>
          </div>
          <div>
            <dt>Bills</dt>
            <dd>−{rupees(b.billsPaise)}</dd>
          </div>
          <div>
            <dt>Saving target</dt>
            <dd>−{rupees(b.savingTargetPaise)}</dd>
          </div>
        </dl>
      </section>

      {/* Overspending: shown only when it happens. */}
      {b.coveredFromSavingsPaise > 0 && (
        <p className="banner banner-amber">
          This month's money is finished, so you are using your savings: {rupees(b.coveredFromSavingsPaise)} of
          this month's spending is covered from them. Savings left: {rupees(b.savingsAfterCoverPaise)}.
        </p>
      )}
      {b.uncoveredPaise > 0 && (
        <p className="banner banner-red">
          Over the limit: this month's money and your savings are both used up. You are{" "}
          {rupees(b.uncoveredPaise)} over budget and your savings cannot cover it.
        </p>
      )}

      {/* Last month's statement, always one tap away. */}
      {!statementBanner && (
        <Link className="card statement-card statement-link" to={`/statement?month=${lastMonth}`}>
          <span className="statement-heading">{periodName(lastMonth, day)} statement</span>
          <span className="statement-note">See where your money went last time.</span>
        </Link>
      )}

      {/* Comparisons. */}
      <div className="pair">
        <Compare
          title="Today vs yesterday"
          now={t.todayVsYesterday.todayPaise}
          before={t.todayVsYesterday.yesterdayPaise}
          nowLabel="Today"
          beforeLabel="Yesterday"
          difference={t.todayVsYesterday.differencePaise}
          percent={t.todayVsYesterday.changePercent}
        />
        <Compare
          title="This month vs last"
          now={t.monthVsLastMonth.thisMonthPaise}
          before={t.monthVsLastMonth.lastMonthSameDaysPaise}
          nowLabel="This month"
          beforeLabel="Last month, same days"
          difference={t.monthVsLastMonth.differencePaise}
          percent={t.monthVsLastMonth.changePercent}
        />
      </div>
    </div>
  );
}

// Spending more than before is shown in amber, less in green. A word is always shown too.
function Compare({ title, now, before, nowLabel, beforeLabel, difference, percent }) {
  const tone = difference === 0 ? "flat" : difference > 0 ? "up" : "down";
  const percentText = changeText(percent);
  return (
    <section className="card compare">
      <h2 className="compare-title">{title}</h2>
      <p className={`compare-change compare-${tone}`}>
        {differenceText(difference)}
        {percentText && <span className="compare-percent">{percentText}</span>}
      </p>
      <dl className="compare-rows">
        <div>
          <dt>{nowLabel}</dt>
          <dd>{rupees(now, { exact: true })}</dd>
        </div>
        <div>
          <dt>{beforeLabel}</dt>
          <dd>{rupees(before, { exact: true })}</dd>
        </div>
      </dl>
    </section>
  );
}