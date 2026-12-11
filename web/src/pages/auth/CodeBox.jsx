import { useEffect, useState } from "react";

// A 6 digit code field, plus "Send a new code" with a wait so it cannot be pressed in a hurry.
export function CodeField({ value, onChange, error }) {
  return (
    <label className="field">
      <span className="field-label">6-digit code</span>
      <input
        className="code-input"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-invalid={Boolean(error)}
        autoFocus
      />
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function ResendButton({ onResend, startSeconds = 60 }) {
  const [wait, setWait] = useState(startSeconds);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (wait <= 0) return undefined;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function click() {
    setError("");
    setSent(false);
    try {
      await onResend();
      setSent(true);
      setWait(60);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <button type="button" className="link-btn" onClick={click} disabled={wait > 0}>
        {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
      </button>
      {sent && <p className="auth-ok">A new code is on its way.</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}