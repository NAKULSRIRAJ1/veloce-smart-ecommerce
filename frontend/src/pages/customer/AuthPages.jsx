import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../services/api';
import Auth3DStage from '../../components/Auth3DStage';
import './AuthPages.css';

const REMEMBERED_EMAIL_KEY = 'veloce_remembered_email';

function getTransitionDelayMs() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 150;
  }
  return 880;
}

export function LoginPage({ portalType = 'customer' }) {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const savedEmail = localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(savedEmail));
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    setFormError('');
    setTransitioning(false);
  }, [portalType]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(cleanEmail, password);

      if (rememberMe) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, cleanEmail);
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }

      const targetPath =
        user.role === 'ADMIN'
          ? '/admin/dashboard'
          : user.role === 'MANAGER'
            ? '/manager/dashboard'
            : searchParams.get('redirect') || '/';

      // Trigger 3D success zoom & light sweep ONLY after real JWT auth succeeds
      setTransitioning(true);
      showToast(`Welcome back, ${user.name}!`, 'success');
      setTimeout(() => {
        navigate(targetPath);
      }, getTransitionDelayMs());
    } catch (err) {
      const msg = extractErrorMessage(err, 'Invalid email or password.');
      setFormError(msg);
      showToast(msg, 'error');
      setTransitioning(false);
      setSubmitting(false);
    }
  };

  const fillDemoCredentials = () => {
    setFormError('');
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
        : 'Welcome back to Veloce';

  const portalSubtitle =
    portalType === 'admin'
      ? 'Authorized platform administrators only'
      : portalType === 'manager'
        ? 'Authorized store managers & operations staff'
        : 'Sign in for personalized AI recommendations and fast checkout';

  const demoLabel =
    portalType === 'admin' ? 'Admin' : portalType === 'manager' ? 'Store Manager' : 'Customer';

  return (
    <div className="auth-split-wrapper page-enter">
      <div className={`auth-transition-curtain ${transitioning ? 'active' : ''}`} aria-hidden="true" />

      <div className={`auth-split-shell ${transitioning ? 'success-fade' : ''}`}>
        <div className={`auth-form-panel ${transitioning ? 'fade-out' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <span className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10 }}>
              <Sparkles size={19} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 18, fontFamily: 'var(--font-display)' }}>Veloce</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>Smart E-Commerce Platform</div>
            </div>
          </div>

          {portalType === 'customer' && (
            <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
              <Link to="/login" className="auth-mode-tab active">Sign In</Link>
              <Link to="/register" className="auth-mode-tab">Create Account</Link>
            </div>
          )}

          <h1 style={{ fontSize: 25, fontWeight: 800, marginBottom: 4 }}>{portalTitle}</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginBottom: 20 }}>{portalSubtitle}</p>

          {formError && (
            <div className="auth-error-banner" role="alert">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">Email Address</label>
              <input
                id="login-email"
                type="email"
                className="form-control"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                disabled={submitting}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">Password</label>
              <div className="password-input-wrap">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                  value={password}
                  disabled={submitting}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="auth-meta-row">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', color: 'var(--color-text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Remember my email
              </label>
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Forgot password?
              </button>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              <LogIn size={17} />
              {transitioning ? 'Entering Store...' : submitting ? 'Verifying...' : 'Sign In'}
            </button>

            <button type="button" className="btn btn-outline btn-sm" disabled={submitting} onClick={fillDemoCredentials}>
              Use Demo {demoLabel} Credentials
            </button>
          </form>

          <div style={{ marginTop: 20, textAlign: 'center', fontSize: 13.5, color: 'var(--color-muted)' }}>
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
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, fontSize: 12.5, flexWrap: 'wrap' }}>
                <Link to="/manager/login" style={{ color: 'var(--color-muted)' }}>
                  Store Manager Portal
                </Link>
                <span>·</span>
                <Link to="/admin/login" style={{ color: 'var(--color-muted)' }}>
                  Admin Console
                </Link>
              </div>
            )}
          </div>
        </div>

        <Auth3DStage mode="login" transitioning={transitioning} />
      </div>

      {forgotOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Password Recovery</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForgotOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ fontSize: 14, color: 'var(--color-text-secondary)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p>
                Password reset emails are not sent in this academic environment. For evaluation, you can sign in using the demo buttons or register a new account.
              </p>
              <div style={{ background: 'var(--color-surface-alt)', padding: 12, borderRadius: 8, fontSize: 13 }}>
                <div><strong>Customer:</strong> customer@smartecom.demo / CustomerPass123!</div>
                <div><strong>Manager:</strong> manager@smartecom.demo / ManagerPass123!</div>
                <div><strong>Admin:</strong> admin@smartecom.demo / AdminPassword123!</div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setForgotOpen(false)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', phone: '', city: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (form.password.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        ...form,
        name: form.name.trim(),
        email: form.email.trim(),
      });
      setTransitioning(true);
      showToast('Account created! Welcome to Veloce.', 'success');
      setTimeout(() => {
        navigate('/');
      }, getTransitionDelayMs());
    } catch (err) {
      const msg = extractErrorMessage(err, 'Registration failed.');
      setFormError(msg);
      showToast(msg, 'error');
      setTransitioning(false);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split-wrapper page-enter">
      <div className={`auth-transition-curtain ${transitioning ? 'active' : ''}`} aria-hidden="true" />

      <div className={`auth-split-shell ${transitioning ? 'success-fade' : ''}`}>
        <div className={`auth-form-panel ${transitioning ? 'fade-out' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <span className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10 }}>
              <Sparkles size={19} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 18, fontFamily: 'var(--font-display)' }}>Veloce</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>Smart E-Commerce Platform</div>
            </div>
          </div>

          <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
            <Link to="/login" className="auth-mode-tab">Sign In</Link>
            <Link to="/register" className="auth-mode-tab active">Create Account</Link>
          </div>

          <h1 style={{ fontSize: 25, fontWeight: 800, marginBottom: 4 }}>Create Customer Account</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginBottom: 18 }}>
            Unlock personalized AI recommendations and real-time order tracking
          </p>

          {formError && (
            <div className="auth-error-banner" role="alert">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-name">Full Name</label>
              <input
                id="reg-name"
                className="form-control"
                required
                placeholder="Alex Morgan"
                value={form.name}
                disabled={submitting}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-email">Email Address</label>
              <input
                id="reg-email"
                type="email"
                className="form-control"
                required
                placeholder="alex@example.com"
                value={form.email}
                disabled={submitting}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>

            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label" htmlFor="reg-phone">Phone</label>
                <input
                  id="reg-phone"
                  className="form-control"
                  placeholder="+91 98000 00000"
                  value={form.phone}
                  disabled={submitting}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="reg-city">City</label>
                <input
                  id="reg-city"
                  className="form-control"
                  placeholder="Bengaluru"
                  value={form.city}
                  disabled={submitting}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-password">Password (min 8 characters)</label>
              <div className="password-input-wrap">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  className="form-control"
                  required
                  placeholder="Create a strong password"
                  value={form.password}
                  disabled={submitting}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" style={{ marginTop: 4 }} disabled={submitting}>
              <UserPlus size={17} />
              {transitioning ? 'Preparing Storefront...' : submitting ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        </div>

        <Auth3DStage mode="register" transitioning={transitioning} />
      </div>
    </div>
  );
}
