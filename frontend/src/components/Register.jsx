import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest, saveSession } from "../lib/api";

const roleCopy = {
  holder: "Student / Holder — receive and share credentials",
  issuer: "University / Issuer — issue and revoke credentials",
  verifier: "Company / Verifier — request and verify claims",
};

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "holder" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/auth/register", { method: "POST", body: JSON.stringify(form) });
      saveSession(result.data);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page register-page">
      <section className="auth-hero"><p className="eyebrow">GET STARTED</p><h1>Your academic identity, in your hands.</h1><p>Create one of three project demonstration roles. Each account can create a prototype DID after sign-in.</p></section>
      <section className="auth-card">
        <div className="brand"><span className="brand-mark">◈</span><span>Credentia</span></div>
        <h2>Create your account</h2>
        <form onSubmit={submit} className="form-stack">
          <label>Full name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Example University" required /></label>
          <label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@example.edu" required /></label>
          <label>Password<input type="password" minLength="6" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="At least 6 characters" required /></label>
          <label>Account role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{Object.entries(roleCopy).map(([role, description]) => <option key={role} value={role}>{description}</option>)}</select></label>
          {error && <p className="alert error">{error}</p>}
          <button className="primary-button" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
        </form>
        <p className="auth-switch">Already registered? <Link to="/login">Sign in</Link></p>
      </section>
    </main>
  );
}
