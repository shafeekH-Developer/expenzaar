import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { CodeField, ResendButton } from "./auth/CodeBox.jsx";
import "./auth.css";

// One screen for "Log in" and "Create account". After sign-up, it asks for the emailed code.
export default function Auth({ mode }) {
  const isRegister = mode === "register";
  const { login, register, verifyEmail } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState(""); // set while waiting for the code
  const [code, setCode] = useState("");
  const notice = location.state && location.state.notice;

  function change(event) {
    setValues((v) => ({ ...v, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    setFieldErrors({});
    try {
      if (isRegister) {
        const res = await register(values.name, values.email, values.password);
        setPendingEmail(res.email);
        return;
      }
      await login(values.email, values.password);
      navigate("/", { replace: true });
    } catch (err) {
      if (err.data && err.data.needsVerification) {
        setPendingEmail(err.data.email);
        return;
      }
      setFieldErrors(err.fields || {});
      // Field messages are shown under the inputs, so only show the top message when there are none.
      setFormError(Object.keys(err.fields || {}).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      await verifyEmail(pendingEmail, code);
      navigate("/", { replace: true });
    } catch (err) {
      setFormError(err.fields && err.fields.code ? "" : err.message);
      setFieldErrors(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  if (pendingEmail) {
    return (
      <main className="page auth">
        <h1 className="brand">Expenzaar</h1>
        <p className="tagline">Check your email.</p>

        <form className="card form" onSubmit={submitCode} noValidate>
          <p className="auth-note">
            We sent a 6-digit code to <strong>{pendingEmail}</strong>. It works for 10 minutes.
          </p>
          <CodeField value={code} onChange={setCode} error={fieldErrors.code} />
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <button className="btn btn-primary" type="submit" disabled={busy || code.length !== 6}>
            {busy ? "Please wait..." : "Confirm email"}
          </button>
          <ResendButton
            onResend={() => api("/auth/resend-code", { method: "POST", body: { email: pendingEmail } })}
          />
        </form>

        <p className="switch">
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setPendingEmail("");
              setCode("");
              setFormError("");
              setFieldErrors({});
            }}
          >
            Use a different email
          </button>
        </p>
      </main>
    );
  }

  return (
    <main className="page auth">
      <h1 className="brand">Expenzaar</h1>
      <p className="tagline">
        {isRegister ? "Create your account." : "Know what you can spend today."}
      </p>

      <form className="card form" onSubmit={submit} noValidate>
        {notice && <p className="auth-ok">{notice}</p>}

        {isRegister && (
          <Field label="Name" error={fieldErrors.name}>
            <input
              name="name"
              type="text"
              autoComplete="name"
              value={values.name}
              onChange={change}
              required
              aria-invalid={Boolean(fieldErrors.name)}
            />
          </Field>
        )}

        <Field label="Email" error={fieldErrors.email}>
          <input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={values.email}
            onChange={change}
            required
            aria-invalid={Boolean(fieldErrors.email)}
          />
        </Field>

        <Field
          label="Password"
          error={fieldErrors.password}
          hint={isRegister ? "At least 8 characters, with a letter and a number." : undefined}
        >
          <input
            name="password"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            value={values.password}
            onChange={change}
            required
            aria-invalid={Boolean(fieldErrors.password)}
          />
        </Field>

        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}

        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Please wait..." : isRegister ? "Create account" : "Log in"}
        </button>

        {!isRegister && (
          <p className="auth-links">
            <Link to="/forgot">Forgot password?</Link>
          </p>
        )}
      </form>

      <p className="switch">
        {isRegister ? (
          <>
            Already have an account? <Link to="/login">Log in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/register">Create an account</Link>
          </>
        )}
      </p>
    </main>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </label>
  );
}