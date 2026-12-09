import "./ui.css";

// A row of options where exactly one is chosen. Built from real radio buttons,
// so keyboards and screen readers work without extra code.
export default function Segmented({ name, label, value, onChange, options }) {
  return (
    <fieldset className="seg">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="seg-opt">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}