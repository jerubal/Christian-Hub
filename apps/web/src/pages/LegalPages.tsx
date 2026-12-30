import { Link } from 'react-router-dom';
import { CURRENT_TERMS_VERSION } from '@christian-hub/shared';

export function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-xl border border-border bg-surface p-6 text-sm leading-relaxed">
      <h2 className="text-2xl font-bold">Terms of Service (v{CURRENT_TERMS_VERSION})</h2>
      <p className="text-secondary">
        Minimum age: Users must be at least <strong>13 years old</strong> globally (or{' '}
        <strong>16+</strong> in the EEA/UK) to create an account.
      </p>
      <p>
        Community rooms prohibit harassment, spam, illegal content, and unauthorized sharing of
        copyrighted material. Paid PDF quote excerpts shared into public chat are capped at 500
        characters. YouTube videos stream strictly through the official YouTube Player SDK.
      </p>
      <Link to="/auth" className="inline-block font-medium text-accent underline">
        Back to Sign In
      </Link>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-xl border border-border bg-surface p-6 text-sm leading-relaxed">
      <h2 className="text-2xl font-bold">Privacy Policy (v{CURRENT_TERMS_VERSION})</h2>
      <p>
        <strong>Private Notes:</strong> Your spiritual notebook and diary entries are strictly
        private to your account using PostgreSQL Row-Level Security (RLS). Even administrators and
        moderators cannot read your notes.
      </p>
      <p>
        <strong>Anonymous Prayer Posts:</strong> When you toggle &ldquo;Post Anonymously&rdquo; in{' '}
        <code>#prayer-requests</code>, your identity is hidden from other members and regular
        moderators via a security-barrier view. An internal user reference is kept solely for rate
        limiting, author edit/delete, and safety sanctions; only an administrator can trigger a
        break-glass reveal with a written reason recorded permanently in{' '}
        <code>admin_audit_logs</code>.
      </p>
      <p>
        <strong>Your Data Rights:</strong> You can export your personal data or request self-service
        account deletion anytime from <Link to="/settings" className="text-accent underline">Settings</Link>.
        Active personal content is wiped immediately and full account purge completes within 30 days.
      </p>
    </article>
  );
}
