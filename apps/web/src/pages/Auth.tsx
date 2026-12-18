import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setSession, type User } from "../api";

export function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const body = mode === "register" ? { name, email, password } : { email, password };
      const r = await api<{ token: string; user: User }>(`/api/auth/${mode}`, {
        method: "POST", body: JSON.stringify(body),
      });
      setSession(r.token, r.user);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  };

  return (
    <main className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1>FormForge</h1>
        <p className="muted">Graph-based conditional logic, a hand-written rule engine,
          immutable versions and idempotent submissions.</p>
        {mode === "register" && (
          <label className="field"><span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        )}
        <label className="field"><span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Password</span>
          <input type="password" minLength={mode === "register" ? 8 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error">{error}</p>}
        <div className="auth-actions">
        <button className="primary" type="submit">{mode === "login" ? "Log in" : "Create account"}</button>
        <button type="button" className="auth-switch" onClick={() => {setError(""); setMode(mode === "login" ? "register" : "login");}}>
          {mode === "login" ? "Register" : "Log in"}
        </button>
        </div>
      </form>
    </main>
  );
}
