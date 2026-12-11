import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { CodeField, ResendButton } from "./auth/CodeBox.jsx";
import "./auth.css";

// Step 1: enter your email. Step 2: enter the emailed code and a new password.
export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function fail(err) {
    setFieldErrors(err.fields || {});
    setFormError(Object.keys(err.fields || {}).length ? "" : err.message);
  }

  async function sendCode(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    setFieldErrors({});
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email } });
      setStep("reset");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function reset(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    setFieldErrors({});
    try {
      await api("/auth/reset-password", { method: "POST", body: { email, code, password } });
      navigate("/login", {
        replace: true,
        state: { notice: "Password changed. You can log in now." },
      });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page auth">
      <h1 className="brand">Expenzaar</h1>
      <p className="tagline">{step === "email" ? "Reset your password." : "Check your email."}</p>

      {step === "email" ? (
        <form className="card form" onSubmit={sendCode} noValidate>
          <label className="field">
            <span className="field-label">Email</span>
            <input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              autoFocus
            />
            {fieldErrors.email && (
              <span className="field-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
          </label>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Please wait..." : "Send code"}
          </button>
        </form>
      ) : (
        <form className="card form" onSubmit={reset} noValidate>
          <p className="auth-note">
            If an account exists for <strong>{email}</strong>, we sent a 6-digit code. It works for
            10 minutes.
          </p>
          <CodeField value={code} onChange={setCode} error={fieldErrors.code} />
          <label className="field">
            <span className="field-label">New password</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
            />
            {fieldErrors.password ? (
              <span className="field-error" role="alert">
                {fieldErrors.password}
              </span>
            ) : (
              <span className="field-hint">At least 8 characters, with a letter and a number.</span>
            )}
          </label>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <button
            className="btn btn-primary"
            type="submit"
            disabled={busy || code.length !== 6 || !password}
          >
            {busy ? "Please wait..." : "Change password"}
          </button>
          <ResendButton
            onResend={() => api("/auth/forgot-password", { method: "POST", body: { email } })}
          />
        </form>
      )}

      <p className="switch">
        <Link to="/login">Back to log in</Link>
      </p>
    </main>
  );
}