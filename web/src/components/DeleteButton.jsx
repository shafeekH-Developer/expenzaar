import { useEffect, useState } from "react";

// Delete needs a second tap, so a slip of the thumb does not remove anything.
export default function DeleteButton({ what, onConfirm }) {
  const [sure, setSure] = useState(false);

  useEffect(() => {
    if (!sure) return undefined;
    const timer = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(timer);
  }, [sure]);

  return (
    <button
      type="button"
      className={`row-delete${sure ? " row-delete-sure" : ""}`}
      onClick={() => (sure ? onConfirm() : setSure(true))}
      aria-label={sure ? `Confirm: delete ${what}` : `Delete ${what}`}
    >
      {sure ? "Tap again" : "Delete"}
    </button>
  );
}