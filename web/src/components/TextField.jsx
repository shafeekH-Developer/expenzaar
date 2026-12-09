// A labelled text, number or date input.
export default function TextField({ label, error, hint, ...inputProps }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input className="plain-input" aria-invalid={Boolean(error)} {...inputProps} />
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