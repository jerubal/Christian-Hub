import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CURRENT_TERMS_VERSION,
  isValidDisplayName,
  isValidEmail,
  validatePassword,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';

type AuthMode = 'signin' | 'signup' | 'forgot';

export function AuthPage() {
  const {
    configured,
    isAuthenticated,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    requestPasswordReset,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = (location.state as { from?: string } | null)?.from ?? '/';

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pwCheck = validatePassword(password);

  if (isAuthenticated) {
    return (
      <section className="mx-auto max-w-md rounded-xl border border-border bg-surface p-6 space-y-3">
        <h2 className="text-xl font-bold">You are already signed in</h2>
        <p className="text-sm text-secondary">Continue to your daily devotion dashboard or adjust your account in Settings.</p>
        <div className="flex gap-2">
          <Link to="/" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink">
            Go to Today
          </Link>
          <Link to="/settings" className="rounded-lg border border-border px-4 py-2 text-sm font-medium">
            Settings
          </Link>
        </div>
      </section>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      const res = await requestPasswordReset(email);
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else {
        setStatusMessage('If an account exists for that email, a password reset link has been sent (valid up to 60 minutes).');
      }
      return;
    }

    if (mode === 'signup') {
      if (!isValidDisplayName(displayName)) {
        setError('Display name must be between 1 and 80 characters.');
        return;
      }
      if (!pwCheck.valid) {
        setError(pwCheck.errors[0] ?? 'Please choose a stronger password.');
        return;
      }
      if (!acceptedTerms) {
        setError('Please confirm your age and accept the Terms of Service and Privacy Policy.');
        return;
      }

      setSubmitting(true);
      const res = await signUpWithEmail({ email, password, displayName });
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else if (res.needsEmailVerification) {
        setStatusMessage('Account created! Check your inbox to verify your email before posting or syncing private notes.');
      } else {
        navigate('/onboarding', { replace: true });
      }
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    const res = await signInWithEmail(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
    } else {
      navigate(redirectTarget, { replace: true });
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setSubmitting(true);
    const res = await signInWithGoogle();
    setSubmitting(false);
    if (res.error) setError(res.error);
  };

  return (
    <section className="mx-auto max-w-md space-y-5">
      <div className="space-y-1">
        <h2 className="text-3xl font-bold tracking-tight text-primary">
          {mode === 'signin' && 'Sign in'}
          {mode === 'signup' && 'Create your account'}
          {mode === 'forgot' && 'Reset your password'}
        </h2>
        <p className="text-sm text-secondary">
          Read Scripture, browse public media, and explore freely without an account.
        </p>
      </div>

      {!configured && (
        <div role="status" className="rounded-2xl border border-warning/30 bg-warning/10 p-3.5 text-xs text-warning">
          Preview mode: live sign-in requires connecting your backend keys in settings. Forms and validation remain interactive below.
        </div>
      )}

      <div role="tablist" aria-label="Authentication mode" className="grid grid-cols-3 gap-1 rounded-full border border-border bg-surface p-1">
        {(
          [
            ['signin', 'Sign In'],
            ['signup', 'Sign Up'],
            ['forgot', 'Reset'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={mode === id}
            onClick={() => {
              setMode(id);
              setError(null);
              setStatusMessage(null);
            }}
            className={`min-h-[38px] rounded-full text-xs font-semibold transition-all ${
              mode === id ? 'bg-accent text-accent-ink shadow-sm' : 'text-secondary hover:text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-3xl border border-border bg-surface p-6">
        {mode === 'signup' && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">Display Name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              required
              autoComplete="name"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              placeholder="e.g. Hannah"
            />
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
            placeholder="you@example.org"
          />
        </label>

        {mode !== 'forgot' && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Your password'}
            />
            {mode === 'signup' && password.length > 0 && (
              <div className="space-y-1 pt-1">
                <p
                  className={`text-xs font-medium ${
                    pwCheck.strength === 'strong'
                      ? 'text-answered'
                      : pwCheck.strength === 'fair'
                        ? 'text-warning'
                        : 'text-danger'
                  }`}
                >
                  Password strength: {pwCheck.strength}
                </p>
                {pwCheck.errors.map((err) => (
                  <p key={err} className="text-xs text-danger">
                    {err}
                  </p>
                ))}
              </div>
            )}
          </label>
        )}

        {mode === 'signup' && (
          <label className="flex items-start gap-2.5 text-xs text-secondary">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>
              I confirm I am at least <strong>13 years old</strong> (<strong>16+</strong> in the
              EEA/UK) and agree to the{' '}
              <Link to="/terms" className="text-accent underline">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-accent underline">
                Privacy Policy
              </Link>{' '}
              (v{CURRENT_TERMS_VERSION}).
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            {error}
          </p>
        )}

        {statusMessage && (
          <p role="status" className="rounded-lg bg-answered/10 px-3 py-2 text-xs font-medium text-answered">
            {statusMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[46px] w-full rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
        >
          {submitting
            ? 'Please wait…'
            : mode === 'signin'
              ? 'Sign in with Email'
              : mode === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
        </button>

        {mode !== 'forgot' && (
          <>
            <div className="relative py-1 text-center text-xs text-secondary">
              <span className="bg-surface px-2">or</span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogle}
              className="min-h-[44px] w-full rounded-full border border-border bg-elevated px-4 text-sm font-medium text-primary hover:border-accent disabled:opacity-60"
            >
              Continue with Google
            </button>
            <p className="text-center text-[11px] text-secondary">
              Google sign-ups confirm age &amp; Terms during onboarding.
            </p>
          </>
        )}

        <div className="border-t border-border pt-3 text-center">
          <Link
            to={redirectTarget.startsWith('/') ? redirectTarget : '/bible'}
            className="text-xs font-semibold text-accent hover:underline"
          >
            Continue as guest
          </Link>
        </div>
      </form>
    </section>
  );
}
