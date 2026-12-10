import { useState } from "react";
import Segmented from "../components/Segmented.jsx";
import IncomePanel from "./money/IncomePanel.jsx";
import BillsPanel from "./money/BillsPanel.jsx";
import SavingsPanel from "./money/SavingsPanel.jsx";
import GoalsPanel from "./money/GoalsPanel.jsx";
import HistoryPanel from "./money/HistoryPanel.jsx";
import "./money/money.css";

const TABS = [
  { value: "income", label: "Income" },
  { value: "bills", label: "Bills" },
  { value: "savings", label: "Savings" },
  { value: "goals", label: "Goals" },
  { value: "history", label: "History" },
];

export default function Money() {
  const [tab, setTab] = useState("income");

  return (
    <section>
      <h1 className="screen-title">Money</h1>
      <div className="money-tabs">
        <Segmented name="money-tab" label="Money section" value={tab} onChange={setTab} options={TABS} />
      </div>
      {tab === "income" && <IncomePanel />}
      {tab === "bills" && <BillsPanel />}
      {tab === "savings" && <SavingsPanel />}
      {tab === "goals" && <GoalsPanel />}
      {tab === "history" && <HistoryPanel />}
    </section>
  );
}