import { Link } from "react-router-dom";
import { monthName, prettyDate, rupees, shortDate } from "../format.js";
import { useSummary } from "../summary.jsx";
import BarPanel from "./charts/BarPanel.jsx";
import Categories from "./charts/Categories.jsx";
import "./charts/charts.css";

export default function Charts() {
  const { data, error, loading } = useSummary();

  if (loading && !data) return <p className="muted">Loading your charts...</p>;
  if (!data) return <p className="form-error">{error || "Could not load your charts."}</p>;

  const { daily, monthly, categoriesThisMonth } = data.trends;

  const dayRows = daily.map((d) => ({ label: shortDate(d.date), full: prettyDate(d.date), paise: d.totalPaise }));
  const monthRows = monthly.map((m) => ({
    label: monthName(m.month),
    full: monthName(m.month, { year: true }),
    paise: m.totalPaise,
  }));

  const dayTotal = dayRows.reduce((sum, r) => sum + r.paise, 0);
  const average = dayRows.length ? Math.round(dayTotal / dayRows.length) : 0;
  const peak = dayRows.reduce((best, r) => (r.paise > best.paise ? r : best), { paise: 0, full: "" });

  const anySpending = dayTotal > 0 || monthRows.some((r) => r.paise > 0);

  return (
    <section>
      <h1 className="screen-title">Charts</h1>

      {!anySpending && (
        <p className="muted">
          Nothing to chart yet. <Link to="/add">Add your first expense</Link> and the charts will fill in.
        </p>
      )}

      <BarPanel
        title="Last 30 days"
        subtitle={
          peak.paise > 0
            ? `About ${rupees(average)} a day. Highest: ${rupees(peak.paise, { exact: true })} on ${peak.full}.`
            : "Spending for each day."
        }
        rows={dayRows}
        tableHeading="Day"
        tickGap={20}
      />

      <BarPanel
        title="Last 12 months"
        subtitle="Spending for each month. The latest month is still in progress."
        rows={monthRows}
        tableHeading="Month"
        everyLabel
      />

      <Categories items={categoriesThisMonth} />
    </section>
  );
}