import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { SummaryProvider, useSummary } from "../summary.jsx";
import { CashProvider } from "../cash.jsx";
import { BellIcon, ChartIcon, HomeIcon, LogoutIcon, PlusIcon, WalletIcon } from "./Icons.jsx";
import "../pages/settings.css";

// The signed-in frame: a header, the current screen, and the tab bar at the bottom.
export default function Layout() {
  return (
    <SummaryProvider>
      <CashProvider>
        <Frame />
      </CashProvider>
    </SummaryProvider>
  );
}

function Frame() {
  const { user, logout } = useAuth();
  const { data } = useSummary();
  const notes = data ? data.notifications : null;
  const first = user.name.split(" ")[0];
  const hour = new Date().getHours();
  const when = hour < 5 ? "Late night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-who">
          <NavLink to="/settings" className="avatar-link" aria-label="Account and settings">
            <span className="avatar" aria-hidden="true">
              {first.charAt(0)}
            </span>
          </NavLink>
          <p className="topbar-hello">
            <span className="topbar-when">{when}</span>
            <span className="topbar-name">{first}</span>
          </p>
        </div>
        <button className="icon-btn" onClick={logout} aria-label="Log out">
          <LogoutIcon />
        </button>
      </header>

      <main className="screen">
        <Outlet />
      </main>

      <nav className="tabbar" aria-label="Main">
        <Tab to="/" end icon={<HomeIcon />} label="Home" />
        <Tab to="/charts" icon={<ChartIcon />} label="Charts" />
        <NavLink to="/add" className="tab-add" aria-label="Add an expense">
          <PlusIcon />
        </NavLink>
        <Tab to="/money" icon={<WalletIcon />} label="Money" />
        <Tab
          to="/dues"
          icon={<BellIcon />}
          label="Dues"
          badge={notes ? notes.badgeCount : 0}
          overdue={notes ? notes.overdueCount > 0 : false}
        />
      </nav>
    </div>
  );
}

function Tab({ to, end, icon, label, badge = 0, overdue = false }) {
  return (
    <NavLink to={to} end={end} className="tab">
      <span className="tab-icon">
        {icon}
        {badge > 0 && (
          <span className={`badge ${overdue ? "badge-red" : "badge-amber"}`}>
            <span aria-hidden="true">{badge > 9 ? "9+" : badge}</span>
            <span className="sr-only">
              {badge} {overdue ? "dues need attention, some overdue" : "dues coming up"}
            </span>
          </span>
        )}
      </span>
      <span>{label}</span>
    </NavLink>
  );
}