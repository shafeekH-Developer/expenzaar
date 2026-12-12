import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { rupees } from "./format.js";
import "./cash.css";

// The money animations.
//   fire("in", paise)  - coins and notes rain down and land, a green "+₹500" pill counts up.
//   fire("out", paise) - coins and notes fly away upwards, a red "−₹80" pill counts up.
// Any screen can call useCash().fire(...) after money has been saved.

const CashContext = createContext({ fire() {} });

export function useCash() {
  return useContext(CashContext);
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const rand = (min, max) => min + Math.random() * (max - min);

// How many pieces: a little for small amounts, more for big ones, never a flood.
function howMany(paise) {
  const rs = Math.max(1, paise / 100);
  return Math.max(8, Math.min(20, Math.round(6 + Math.log10(rs) * 3.5)));
}

function makePiece(layer) {
  const el = document.createElement("div");
  el.className = Math.random() < 0.3 ? "cash-piece cash-note" : "cash-piece cash-coin";
  el.textContent = "₹";
  layer.appendChild(el);
  return el;
}

function play(el, frames, options) {
  const animation = el.animate(frames, { fill: "forwards", ...options });
  animation.onfinish = () => el.remove();
}

// Money in: pieces fall from the top of the screen and land near the main number.
function rain(layer, count) {
  const width = window.innerWidth;
  const hero = document.querySelector(".hero-amount");
  const box = hero ? hero.getBoundingClientRect() : null;
  const targetX = box ? box.left + Math.min(box.width, 160) / 2 : width / 2;
  const targetY = box ? box.top + box.height / 2 : 170;

  for (let i = 0; i < count; i += 1) {
    const el = makePiece(layer);
    const startX = rand(width * 0.1, width * 0.9);
    const endX = targetX + rand(-50, 50);
    const endY = targetY + rand(-14, 14);
    const spin = rand(-260, 260);
    play(
      el,
      [
        { transform: `translate(${startX}px, -50px) rotate(0deg) scale(1)`, opacity: 1 },
        { transform: `translate(${endX}px, ${endY}px) rotate(${spin}deg) scale(1)`, opacity: 1, offset: 0.82 },
        { transform: `translate(${endX}px, ${endY}px) rotate(${spin}deg) scale(0.2)`, opacity: 0 },
      ],
      { duration: rand(760, 1050), delay: i * 45, easing: "cubic-bezier(0.45, 0, 0.9, 0.55)" }
    );
  }
}

// Money out: pieces pop up from the middle of the screen and fly away over the top.
function burst(layer, count) {
  const originX = window.innerWidth / 2;
  const originY = window.innerHeight * 0.5;

  for (let i = 0; i < count; i += 1) {
    const el = makePiece(layer);
    const angle = rand(-155, -25) * (Math.PI / 180); // upwards, fanned out
    const distance = rand(230, 460);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance;
    const spin = rand(-420, 420);
    play(
      el,
      [
        { transform: `translate(${originX}px, ${originY}px) rotate(0deg) scale(0.5)`, opacity: 0 },
        { transform: `translate(${originX + dx * 0.25}px, ${originY + dy * 0.25}px) rotate(${spin * 0.3}deg) scale(1)`, opacity: 1, offset: 0.15 },
        { transform: `translate(${originX + dx}px, ${originY + dy}px) rotate(${spin}deg) scale(0.7)`, opacity: 0 },
      ],
      { duration: rand(750, 1100), delay: i * 30, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
    );
  }
}

export function CashProvider({ children }) {
  const layerRef = useRef(null);
  const [toast, setToast] = useState(null);

  const fire = useCallback((kind, paise) => {
    if (!paise || paise <= 0) return;
    if (!reduceMotion() && layerRef.current) {
      (kind === "in" ? rain : burst)(layerRef.current, howMany(paise));
      if (navigator.vibrate) navigator.vibrate(kind === "in" ? 12 : [8, 40, 8]);
    }
    setToast({ id: Date.now() + Math.random(), kind, paise });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 2100);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => ({ fire }), [fire]);

  return (
    <CashContext.Provider value={value}>
      {children}
      <div className="cash-layer" ref={layerRef} aria-hidden="true" />
      <div className="cash-live" role="status">
        {toast && <CashToast key={toast.id} kind={toast.kind} paise={toast.paise} />}
      </div>
    </CashContext.Provider>
  );
}

// The pill at the top: the amount counts up from zero while it is on screen.
function CashToast({ kind, paise }) {
  const numberRef = useRef(null);
  const sign = kind === "in" ? "+" : "−";

  useEffect(() => {
    const node = numberRef.current;
    if (!node || reduceMotion()) return undefined;
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / 650);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = rupees(Math.round(paise * eased), { exact: true });
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paise]);

  const final = rupees(paise, { exact: true });
  return (
    <div className={`cash-toast cash-toast-${kind}`}>
      <span className="sr-only">
        {kind === "in" ? "Money added" : "Money spent"}: {final}
      </span>
      <span aria-hidden="true">
        {sign}
        <span ref={numberRef}>{final}</span>
      </span>
    </div>
  );
}