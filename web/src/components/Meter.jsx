import { useEffect, useState } from "react";

// A thin bar showing how much of a limit is used. The colour says how it is going.
export default function Meter({ value, max, status, label }) {
  const target = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0;
  const [width, setWidth] = useState(0);

  // Start empty, then grow to the real width so the bar animates when the page opens.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setWidth(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <div className={`meter meter-${status}`} role="img" aria-label={label}>
      <div className="meter-fill" style={{ width: `${width}%` }} />
    </div>
  );
}