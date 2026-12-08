import { useEffect, useState } from "react";

// Temporary screen: proves the app can reach Express through the dev proxy.
export default function App() {
  const [state, setState] = useState("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => setState(data.status === "ok" ? "connected" : "problem"))
      .catch(() => setState("offline"));
  }, []);

  const text = {
    checking: "Checking the server...",
    connected: "Connected to the server and database.",
    problem: "The server is up, but the database is not reachable.",
    offline: "Cannot reach the server. Is Express running on port 4000?",
  }[state];

  return (
    <main className="page">
      <h1 className="title">Expense Tracker</h1>
      <p className={`status status-${state}`}>{text}</p>
    </main>
  );
}