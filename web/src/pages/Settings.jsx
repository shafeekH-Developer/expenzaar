import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import "./settings.css";

// Account details, and "Start over" for anyone who entered wrong numbers and wants a clean slate.
export default function Settings() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function close() {
    setOpen(false);
    setPassword("");
    setError("");
  }

  async function startOver(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api("/settings/reset", { method: "POST", body: { password } });
      // The account now counts as new, so the app sends the person to the first-login questions.
      updateUser(res.user);
      navigate("/welcome", { replace: true });
    } catch (err) {
      setError((err.fields && err.fields.password) || err.message);
      setBusy(false);
    }
  }

  return (
    <section className="stack">
      <h1 className="screen-title">Account</h1>

      <div className="card panel settings-card">
        <p className="settings-name">{user.name}</p>
        <p className="muted">{user.email}</p>
      </div>

      <div className="card panel settings-card settings-danger">
        <h2 className="settings-title">Start over</h2>
        <p className="muted">
          Entered something by mistake and want a clean slate? This clears your income, bills,
          spending, savings, dues, goals and statements, and asks you the first-login questions
          again. Your account, email and password stay the same.
        </p>

        {!open ? (
          <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>
            Start over
          </button>
        ) : (
          <form className="settings-form" onSubmit={startOver} noValidate>
            <p className="banner banner-red">This cannot be undone.</p>
            <label className="field">
              <span className="field-label">Enter your password to confirm</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(error)}
                autoFocus
              />
              {error && (
                <span className="field-error" role="alert">
                  {error}
                </span>
              )}
            </label>
            <div className="settings-actions">
              <button type="submit" className="btn btn-danger" disabled={busy || !password}>
                {busy ? "Clearing..." : "Clear everything"}
              </button>
              <button type="button" className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}