import { rupees } from "../../format.js";

// Where this month's money went. Plain bars: the longest category is full width.
export default function Categories({ items }) {
  const total = items.reduce((sum, c) => sum + c.totalPaise, 0);
  const biggest = items.reduce((max, c) => Math.max(max, c.totalPaise), 0);

  return (
    <section className="card chart-card" aria-label="Spending by category">
      <div className="chart-head">
        <div>
          <h2 className="chart-title">By category</h2>
          <p className="chart-sub">This month, {rupees(total, { exact: true })} in total</p>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="muted">Nothing spent this month yet.</p>
      ) : (
        <ul className="cat-list">
          {items.map((c) => {
            const share = total > 0 ? Math.round((c.totalPaise * 100) / total) : 0;
            const width = biggest > 0 ? (c.totalPaise * 100) / biggest : 0;
            return (
              <li key={c.category} className="cat-row">
                <div className="cat-line">
                  <span className="cat-name">{c.category}</span>
                  <span className="cat-amount">
                    {rupees(c.totalPaise, { exact: true })} <span className="cat-share">{share}%</span>
                  </span>
                </div>
                <div className="cat-track" aria-hidden="true">
                  <span className="cat-fill" style={{ width: `${width}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}