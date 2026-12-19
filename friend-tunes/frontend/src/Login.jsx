import { useState } from "react";
import { api, setAuth } from "./api.js";
import { Icon } from "./parts.jsx";

export default function Login({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ username: "", password: "", invite: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const auth = mode === "login"
        ? await api.login(f.username, f.password)
        : await api.register(f.username, f.password, f.invite);
      setAuth(auth);
      onAuth(auth);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <div className="loginpage">
      <main className="logincard">
        <span className="logo big"><Icon name="music" size={30} /></span>
        <h1>{mode === "login" ? "Log in to Friend Tunes" : "Join Friend Tunes"}</h1>
        <p className="muted">Our own jukebox. Songs from us, for us.</p>
        <form onSubmit={submit}>
          <label>Username<input value={f.username} onChange={set("username")} autoComplete="username" required /></label>
          <label>Password
            <input type="password" value={f.password} onChange={set("password")} required
              autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </label>
          {mode === "register" && (
            <label>Invite code<input value={f.invite} onChange={set("invite")} required /></label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary wide" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Log in" : "Create account"}</button>
        </form>
        <button className="link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Join with an invite code" : "Already have an account? Log in"}
        </button>
      </main>
    </div>
  );
}
