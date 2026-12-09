// A labelled money input with the rupee sign, used by the Money forms.
export default function AmountField({ label = "Amount", value, onChange, error, autoFocus = false }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="amount-wrap">
        <span className="amount-symbol" aria-hidden="true">
          ₹
        </span>
        <input
          className="amount-input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          autoFocus={autoFocus}
        />
      </span>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}