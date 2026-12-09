import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth.jsx";
import Layout from "./components/Layout.jsx";
import AddExpense from "./pages/AddExpense.jsx";
import Auth from "./pages/Auth.jsx";
import Home from "./pages/Home.jsx";
import Money from "./pages/Money.jsx";

// Screens that are built in the next steps.
function Soon({ title, text }) {
  return (
    <section>
      <h1 className="screen-title">{title}</h1>
      <p className="muted">{text}</p>
    </section>
  );
}

function Splash() {
  return <div className="splash" role="status" aria-label="Loading" />;
}

// Signed-in screens. Anyone else is sent to the login page.
function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  return user ? <Layout /> : <Navigate to="/login" replace />;
}

// Login and register. Someone already signed in goes straight to the app.
function PublicOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<PublicOnly><Auth mode="login" /></PublicOnly>} />
        <Route path="/register" element={<PublicOnly><Auth mode="register" /></PublicOnly>} />

        <Route element={<RequireAuth />}>
          <Route index element={<Home />} />
          <Route path="charts" element={<Soon title="Charts" text="Daily and monthly spending." />} />
          <Route path="money" element={<Money />} />
          <Route path="add" element={<AddExpense />} />
          <Route path="dues" element={<Soon title="Dues" text="Payments with due dates." />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}