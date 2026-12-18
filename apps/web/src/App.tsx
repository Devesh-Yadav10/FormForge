import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { clearSession, getUser } from "./api";
import { ThemeToggle } from "./components/Theme";
import { GuidePage } from "./pages/Guide";
import { AuthPage } from "./pages/Auth";
import { DashboardPage } from "./pages/Dashboard";
import { BuilderPage } from "./pages/Builder";
import { GraphEditorPage } from "./pages/GraphEditor";
import { SimulatorPage } from "./pages/Simulator";
import { RulesPlaygroundPage } from "./pages/RulesPlayground";
import { VersionsPage } from "./pages/Versions";
import { SubmissionsPage } from "./pages/Submissions";
import { AnalyticsPage } from "./pages/Analytics";
import { PublicFormPage } from "./pages/PublicForm";

function Shell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const user = getUser();
  if (!user) return <Navigate to="/login" replace />;
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">FormForge</Link>
        <nav className="row">
          <Link to="/">Forms</Link>
          <Link to="/rules">Rules playground</Link>
          <Link to="/guide">Guide</Link>
          <ThemeToggle />
          {import.meta.env.MODE !== "demo" && <>
          <span className="muted">{user.name}</span>
          <button type="button" onClick={() => { navigate("/logout"); }}>Log out</button></>}
        </nav>
      </header>
      {children}
    </>
  );
}

function GuideRoute() {
  return getUser() ? <Shell><GuidePage /></Shell> : <><GuestHeader /><GuidePage /></>;
}

function GuestHeader() {
  return <header className="topbar"><Link className="brand" to="/login">FormForge</Link>
    <nav className="row"><Link to="/login">Log in</Link><Link to="/guide">Guide</Link><ThemeToggle /></nav>
  </header>;
}

function BuilderRoute() {
  const { id } = useParams();
  return <BuilderPage key={id} />;
}

function Logout() {
  const navigate = useNavigate();
  useEffect(() => {
    clearSession();
    navigate("/login", { replace: true });
  }, [navigate]);
  return null;
}

export default function App() {
  return (
    <>
    {import.meta.env.MODE === "demo" && <div className="demo-bar">
      <Link to="/">FormForge demo</Link> &middot; Forms and responses stay in this browser. Use sample data only.{" "}
      <a href="https://github.com/Devesh-Yadav10/FormForge" target="_blank" rel="noopener">View source</a>
    </div>}
    <Routes>
      <Route path="/logout" element={<Logout />} />
      <Route path="/guide" element={<GuideRoute />} />
      <Route path="/login" element={import.meta.env.MODE === "demo" ? <Navigate to="/" replace /> : <><GuestHeader /><AuthPage /></>} />
      <Route path="/f/:id" element={<><div className="theme-strip"><ThemeToggle /></div><PublicFormPage /></>} />
      <Route path="/" element={<Shell><DashboardPage /></Shell>} />
      <Route path="/rules" element={<Shell><RulesPlaygroundPage /></Shell>} />
      <Route path="/forms/:id/build" element={<Shell><BuilderRoute /></Shell>} />
      <Route path="/forms/:id/graph" element={<Shell><GraphEditorPage /></Shell>} />
      <Route path="/forms/:id/simulate" element={<Shell><SimulatorPage /></Shell>} />
      <Route path="/forms/:id/versions" element={<Shell><VersionsPage /></Shell>} />
      <Route path="/forms/:id/submissions" element={<Shell><SubmissionsPage /></Shell>} />
      <Route path="/forms/:id/analytics" element={<Shell><AnalyticsPage /></Shell>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></>
  );
}
