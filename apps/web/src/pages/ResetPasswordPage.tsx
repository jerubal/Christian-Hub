import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { validatePassword } from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';

export function ResetPasswordPage() {
  const { configured, isAuthenticated, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const check = validatePassword(password);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!check.valid) {
      setError(check.errors[0] ?? 'Password does not meet security rules.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);
    if (res.error) setError(res.error);
    else setDone(true);
  };

  return (
    <section className="mx-auto max-w-md space-y-4">
      <h2 className="text-2xl font-bold tracking-tight">Choose a New Password</h2>

      {!configured || !isAuthenticated ? (
        <div className="rounded-xl border border-border bg-surface p-5 space-y-3 text-sm text-secondary">
          <p>Open the password reset link sent to your email to verify your recovery session.</p>
          <Link to="/auth" className="inline-block font-medium text-accent underline">
            Back to Sign In
          </Link>
        </div>
      ) : done ? (
        <div className="rounded-xl border border-answered/40 bg-answered/10 p-5 space-y-3 text-sm">
          <p className="font-semibold text-answered">Password updated successfully.</p>
          <Link to="/" className="inline-block font-medium text-accent underline">
            Continue to Today
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-border bg-surface p-5">
          <label className="block space-y-1">
            <span className="text-sm font-medium">New Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Confirm Password</span>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
            />
          </label>
          {error && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
          >
            {submitting ? 'Updating…' : 'Update Password'}
          </button>
        </form>
      )}
    </section>
  );
}
