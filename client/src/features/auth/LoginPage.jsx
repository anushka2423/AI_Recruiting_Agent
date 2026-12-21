import { useToast } from '../../components/ui/Toast';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

export function LoginPage() {
  const { status, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'in') return <Navigate to={loc.state?.from || '/'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      nav(loc.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in.');
      toast.error(err.status === 401 ? 'The email or password is not right. Please try again.' : err);
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <form className="card auth-card stack" onSubmit={submit}>
        <div>
          <div className="overline">Hiring Assistant</div>
          <div className="bar" />
          <h1 style={{ fontSize: 28 }}>Sign in</h1>
          <p className="sub">Use the email and password your admin gave you.</p>
        </div>
        {error && <div className="err card flat" role="alert">{error}</div>}
        <label className="f">Email<input className="in" type="email" autoComplete="username" required autoFocus disabled={busy} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="f">Password<input className="in" type="password" autoComplete="current-password" required disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="btn primary" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="note" style={{ margin: 0 }}>Forgot your password? Ask an admin to set a new one.</p>
      </form>
    </div>
  );
}
