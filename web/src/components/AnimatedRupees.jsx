import { useEffect, useRef, useState } from "react";
import { rupees } from "../format.js";

// Amounts remembered between screens, so the main number on Home can count down (or up)
// from what you last saw instead of from zero.
const remembered = new Map();

// Counts to the amount, then eases to any new amount. While it moves it glows green when the
// number goes up and red when it goes down (`invert` swaps this, for "over the limit by").
// Nothing moves for people who have "reduce motion" turned on.
export default function AnimatedRupees({ paise, memo, invert = false }) {
  const hadMemory = useRef(Boolean(memo) && remembered.has(memo));
  const startAt = hadMemory.current ? remembered.get(memo) : 0;
  const [shown, setShown] = useState(startAt);
  const [tone, setTone] = useState("");
  const current = useRef(startAt);
  const seenBefore = useRef(hadMemory.current);

  useEffect(() => {
    if (memo) remembered.set(memo, paise);
    const from = current.current;
    const known = seenBefore.current;
    seenBefore.current = true;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = paise;
      setShown(paise);
      return undefined;
    }
    if (from === paise) return undefined;

    // The first count-up from zero is just an entrance, so it stays neutral.
    let clear;
    if (known) {
      const rising = paise > from;
      setTone(rising !== invert ? "up" : "down");
      clear = setTimeout(() => setTone(""), 1400);
    }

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
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(clear);
    };
  }, [paise, memo, invert]);

  return (
    <span className={tone ? `amount-flash-${tone}` : undefined}>
      <span aria-hidden="true">{rupees(Math.round(shown))}</span>
      <span className="sr-only">{rupees(paise)}</span>
    </span>
  );
}