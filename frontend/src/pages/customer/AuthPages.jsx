import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn, Sparkles, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../services/api';

export function LoginPage({ portalType = 'customer' }) {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const user = await login(email, password);
      showToast(`Welcome back, ${user.name}!`, 'success');
      if (user.role === 'ADMIN') {
        navigate('/admin/dashboard');
      } else if (user.role === 'MANAGER') {
        navigate('/manager/dashboard');
      } else {
        navigate(searchParams.get('redirect') || '/');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Invalid credentials.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoCredentials = () => {
    if (portalType === 'admin') {
      setEmail('admin@smartecom.demo');
      setPassword('AdminPassword123!');
    } else if (portalType === 'manager') {
      setEmail('manager@smartecom.demo');
      setPassword('ManagerPass123!');
    } else {
      setEmail('customer@smartecom.demo');
      setPassword('CustomerPass123!');
    }
  };

  const portalTitle =
    portalType === 'admin'
      ? 'Admin Console Sign In'
      : portalType === 'manager'
        ? 'Store Manager Sign In'
        : 'Sign In to Veloce';

  const portalSubtitle =
    portalType === 'admin'
      ? 'Authorized platform administrators only'
      : portalType === 'manager'
        ? 'Authorized store managers & operations staff'
        : 'Access personalized ML recommendations and order tracking';

  const demoLabel =
    portalType === 'admin' ? 'Admin' : portalType === 'manager' ? 'Store Manager' : 'Customer';

  return (
    <div className="container page-enter" style={{ paddingTop: 56, paddingBottom: 48, maxWidth: 460 }}>
      <div className="card card-pad" style={{ padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            className="brand-mark"
            style={{ width: 44, height: 44, margin: '0 auto 12px', borderRadius: 12 }}
          >
            <Sparkles size={22} />
          </div>
          <h1 style={{ fontSize: 25, fontWeight: 800 }}>
            {portalTitle}
          </h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginTop: 4 }}>
            {portalSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input
              type="email"
              className="form-control"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="form-control"
              required
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
            <LogIn size={17} />
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>

          <button type="button" className="btn btn-outline btn-sm" onClick={fillDemoCredentials}>
            Use Demo {demoLabel} Credentials
          </button>
        </form>

        <div style={{ marginTop: 22, textAlign: 'center', fontSize: 13.5, color: 'var(--color-muted)' }}>
          {portalType !== 'customer' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                ← Return to Customer Sign In
              </Link>
              {portalType === 'manager' ? (
                <Link to="/admin/login" style={{ color: 'var(--color-muted)', fontSize: 12.5 }}>
                  Switch to Admin Console →
                </Link>
              ) : (
                <Link to="/manager/login" style={{ color: 'var(--color-muted)', fontSize: 12.5 }}>
                  Switch to Store Manager Portal →
                </Link>
              )}
            </div>
          ) : (
            <>
              New to Veloce?{' '}
              <Link to="/register" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                Create an account
              </Link>
              <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center', gap: 12, fontSize: 12.5 }}>
                <Link to="/manager/login" style={{ color: 'var(--color-muted)' }}>
                  Store Manager Portal
                </Link>
                <span>·</span>
                <Link to="/admin/login" style={{ color: 'var(--color-muted)' }}>
                  Admin Console
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', phone: '', city: '', password: '' });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await register(form);
      showToast('Account created! Welcome to Veloce.', 'success');
      navigate('/');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Registration failed.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 48, paddingBottom: 48, maxWidth: 480 }}>
      <div className="card card-pad" style={{ padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <h1 style={{ fontSize: 25, fontWeight: 800 }}>Create Customer Account</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginTop: 4 }}>
            Unlock personalized recommendations and fast checkout
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input
              className="form-control"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input
              type="email"
              className="form-control"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input
                className="form-control"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">City</label>
              <input
                className="form-control"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Password (min 8 characters)</label>
            <input
              type="password"
              minLength={8}
              className="form-control"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ marginTop: 6 }} disabled={submitting}>
            <UserPlus size={17} />
            {submitting ? 'Creating Account...' : 'Register'}
          </button>
        </form>

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 13.5, color: 'var(--color-muted)' }}>
          Already registered?{' '}
          <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
