import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Mail, Lock, Eye, EyeOff, Loader2, ArrowLeft, AlertTriangle } from 'lucide-react';
import { useAdminAuth } from '../components/AdminAuthContext';

export default function AdminLoginPage() {
  const { login } = useAdminAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/v1/admin/auth/status')
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d.configured)))
      .catch(() => setConfigured(true));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Admin email and password are required');
      return;
    }

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[420px] flex flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-2xl bg-bg-sidebar border border-white/10 shadow-lg flex items-center justify-center">
            <Shield className="w-7 h-7 text-primary-light" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold text-text-primary">Admin Portal</h1>
            <p className="text-sm text-text-secondary mt-1">
              Phyat Paing — Separate administrator sign-in
            </p>
          </div>
        </div>

        <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-sm flex flex-col gap-5">
          {configured === false && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <span className="font-semibold">Admin login not configured yet</span>
                <span className="text-text-secondary">
                  Add <code className="font-mono text-text-primary">SUPERADMIN_EMAIL</code> and{' '}
                  <code className="font-mono text-text-primary">SUPERADMIN_PASSWORD</code> (or{' '}
                  <code className="font-mono text-text-primary">ADMIN_EMAIL</code> /{' '}
                  <code className="font-mono text-text-primary">ADMIN_PASSWORD</code>) to{' '}
                  <code className="font-mono text-text-primary">server/.env</code> and restart the backend.
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-text-primary">Admin Email</label>
              <div className="flex items-center gap-2 h-11 px-3.5 bg-bg rounded-xl border border-border focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-all">
                <Mail className="w-4 h-4 text-text-muted shrink-0" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  autoComplete="username"
                  disabled={submitting}
                  autoFocus
                  className="bg-transparent text-sm text-text-primary placeholder:text-text-muted outline-none flex-1 min-w-0"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-text-primary">Password</label>
              <div className="flex items-center gap-2 h-11 px-3.5 bg-bg rounded-xl border border-border focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-all">
                <Lock className="w-4 h-4 text-text-muted shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  disabled={submitting}
                  className="bg-transparent text-sm text-text-primary placeholder:text-text-muted outline-none flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1 text-text-muted hover:text-text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-danger/10 border border-danger/20 text-xs text-danger"
                role="alert"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-danger shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-11 mt-1 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In to Admin Portal'
              )}
            </button>
          </form>
        </div>

        <Link
          to="/login"
          className="inline-flex items-center justify-center gap-1.5 text-xs text-text-secondary hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to User Login
        </Link>
      </div>
    </div>
  );
}
