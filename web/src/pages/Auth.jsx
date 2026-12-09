import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";

// One screen for both "Log in" and "Create account".
export default function Auth({ mode }) {
  const isRegister = mode === "register";
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function change(event) {
    setValues((v) => ({ ...v, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    setFieldErrors({});
    try {
      if (isRegister) await register(values.name, values.email, values.password);
      else await login(values.email, values.password);
      navigate("/", { replace: true });
    } catch (err) {
      setFieldErrors(err.fields || {});
      // Field messages are shown under the inputs, so only show the top message when there are none.
      setFormError(Object.keys(err.fields || {}).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page auth">
      <h1 className="brand">Expense Tracker</h1>
      <p className="tagline">
        {isRegister ? "Create your account." : "Know what you can spend today."}
      </p>

      <form className="card form" onSubmit={submit} noValidate>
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