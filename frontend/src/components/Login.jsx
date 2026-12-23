import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest, saveSession } from "../lib/api";

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify(form) });
      saveSession(result.data);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <p className="eyebrow">ACADEMIC PROTOTYPE · W3C INSPIRED</p>
        <h1>Trust credentials, not screenshots.</h1>
        <p>Issue, hold, selectively share, and verify academic credentials with prototype DID and Verifiable Credential concepts.</p>
        <div className="hero-points"><span>◈ Signed credentials</span><span>◈ Holder control</span><span>◈ Revocation checks</span></div>
      </section>
      <section className="auth-card">
        <div className="brand"><span className="brand-mark">◈</span><span>Credentia</span></div>
        <h2>Welcome back</h2><p className="muted">Sign in to your identity workspace.</p>
        <form onSubmit={submit} className="form-stack">
          <label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@example.edu" required /></label>
          <label>Password<input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Your password" required /></label>
          {error && <p className="alert error">{error}</p>}
          <button className="primary-button" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="auth-switch">New here? <Link to="/register">Create an account</Link></p>
      </section>
    </main>
  );
}
