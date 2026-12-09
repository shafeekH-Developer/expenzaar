import { useEffect, useRef, useState } from "react";
import { rupees } from "../format.js";

// Counts up to the amount once, then eases to any new amount. Nothing moves for people
// who have "reduce motion" turned on.
export default function AnimatedRupees({ paise }) {
  const [shown, setShown] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = paise;
      setShown(paise);
      return undefined;
    }
    const from = current.current;
    const start = performance.now();
    const duration = 700;
    let frame;
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      current.current = from + (paise - from) * eased;
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paise]);

  return (
    <>
      <span aria-hidden="true">{rupees(Math.round(shown))}</span>
      <span className="sr-only">{rupees(paise)}</span>
    </>
  );
}