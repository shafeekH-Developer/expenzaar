import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth.jsx";
import Layout from "./components/Layout.jsx";
import AddExpense from "./pages/AddExpense.jsx";
import Auth from "./pages/Auth.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Charts from "./pages/Charts.jsx";
import Dues from "./pages/Dues.jsx";
import Home from "./pages/Home.jsx";
import Money from "./pages/Money.jsx";
import Welcome from "./pages/Welcome.jsx";
import Statement from "./pages/Statement.jsx";
import Settings from "./pages/Settings.jsx";

function Splash() {
  return <div className="splash" role="status" aria-label="Loading" />;
}

// Signed-in screens. Anyone else is sent to the login page.
function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  // Someone who has not answered the first-login questions yet goes there first.
  return user.onboarded ? <Layout /> : <Navigate to="/welcome" replace />;
}

// The first-login questions. Only for a signed-in person who has not answered them.
function Onboarding() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  return user.onboarded ? <Navigate to="/" replace /> : <Welcome />;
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
        <Route path="/forgot" element={<PublicOnly><ForgotPassword /></PublicOnly>} />
        <Route path="/register" element={<PublicOnly><Auth mode="register" /></PublicOnly>} />

        <Route path="/welcome" element={<Onboarding />} />

        <Route element={<RequireAuth />}>
          <Route index element={<Home />} />
          <Route path="charts" element={<Charts />} />
          <Route path="money" element={<Money />} />
          <Route path="add" element={<AddExpense />} />
          <Route path="dues" element={<Dues />} />
          <Route path="statement" element={<Statement />} />
          <Route path="settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}