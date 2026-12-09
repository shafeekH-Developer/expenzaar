import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { axisRupees, rupees } from "../../format.js";

const ACCENT = "#8aa4ff";
const GRID = "#2a3040";
const TEXT = "#9aa3b5";

function Tip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="chart-tip">
      <span className="chart-tip-value">{rupees(row.paise, { exact: true })}</span>
      <span className="chart-tip-label">{row.full}</span>
    </div>
  );
}

// One bar chart with a plain table as an alternative view.
// rows: [{ label, full, paise }]  (label = axis text, full = text shown on hover and in the table)
export default function BarPanel({ title, subtitle, rows, tableHeading, tickGap = 8, everyLabel = false }) {
  const [asTable, setAsTable] = useState(false);
  const data = rows.map((r) => ({ ...r, rupees: r.paise / 100 }));

  return (
    <section className="card chart-card" aria-label={title}>
      <div className="chart-head">
        <div>
          <h2 className="chart-title">{title}</h2>
          <p className="chart-sub">{subtitle}</p>
        </div>
        <button type="button" className="chart-toggle" onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Show chart" : "Show table"}
        </button>
      </div>

      {asTable ? (
        <div className="chart-scroll">
          <table className="chart-table">
            <thead>
              <tr>
                <th scope="col">{tableHeading}</th>
                <th scope="col">Spent</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.full}>
                  <td>{r.full}</td>
                  <td>{rupees(r.paise, { exact: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={{ stroke: GRID }}
                tick={{ fill: TEXT, fontSize: everyLabel ? 10 : 11 }}
                minTickGap={tickGap}
                interval={everyLabel ? 0 : "preserveStartEnd"}
              />
              <YAxis
                width={44}
                tickLine={false}
                axisLine={false}
                tick={{ fill: TEXT, fontSize: 11 }}
                tickFormatter={axisRupees}
                allowDecimals={false}
              />
              <Tooltip content={<Tip />} cursor={{ fill: "rgb(255 255 255 / 0.05)" }} />
              <Bar dataKey="rupees" fill={ACCENT} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}