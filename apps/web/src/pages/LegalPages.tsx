import { Link } from 'react-router-dom';
import { CURRENT_TERMS_VERSION } from '@christian-hub/shared';

export function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-3xl border border-border bg-surface p-6 text-sm leading-relaxed">
      <h2 className="text-2xl font-bold text-primary">Terms of Service (Draft v{CURRENT_TERMS_VERSION})</h2>
      <p className="text-secondary">
        Minimum age: Users must be at least <strong>13 years old</strong> globally (or{' '}
        <strong>16+</strong> in the EEA/UK) to create an account.
      </p>
      <p>
        Community rooms prohibit harassment, spam, illegal content, and unauthorized sharing of
        copyrighted material. Shared book quote excerpts from paid titles are limited to 500
        characters. YouTube videos stream strictly through the official YouTube Player SDK and
        cannot be downloaded or extracted for background audio.
      </p>
      <p className="rounded-xl border border-border bg-elevated p-3 text-xs text-secondary">
        <strong>Important safety notice:</strong> Christian Society Hub is a devotional and
        fellowship platform. It is not actively monitored for emergencies and does not replace
        professional mental-health, medical, or emergency services.
      </p>
      <p className="text-xs text-secondary">
        Draft policy notice: final legal terms require jurisdiction-specific review before public launch.
      </p>
      <Link to="/auth" className="inline-block font-semibold text-accent hover:underline">
        Back to Sign In
      </Link>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-3xl border border-border bg-surface p-6 text-sm leading-relaxed">
      <h2 className="text-2xl font-bold text-primary">Privacy Policy (Draft v{CURRENT_TERMS_VERSION})</h2>
      <p>
        <strong>Private Notes:</strong> Your spiritual notebook and diary entries are private to
        your account by default. Other members, moderators, and administrators cannot browse your
        private notes in the application.
      </p>
      <p>
        <strong>Anonymous Prayer Posts:</strong> When you toggle &ldquo;Post anonymously&rdquo; in
        the prayer room, your identity is hidden from other members and regular moderators. An
        internal reference is kept solely for abuse prevention, edit/delete access, and safety
        sanctions; administrator break-glass review requires a written reason recorded in an
        append-only audit log. Please do not rely on anonymous posting as a guarantee of absolute
        anonymity.
      </p>
      <p>
        <strong>Device Lock vs. Encryption:</strong> The optional Notebook PIN/biometric lock guards
        casual glances on this device only. Separate passphrase-protected entries store only
        ciphertext in the cloud; lost passphrases and recovery keys cannot be reset by support.
      </p>
      <p>
        <strong>Your Data Rights:</strong> Export your data (JSON or Markdown) or request
        self-service account deletion anytime from{' '}
        <Link to="/settings" className="text-accent underline">
          Settings
        </Link>
        . Active personal content is cleared right away, and full purge completes within 30 days.
        Certain public-thread or payment records may be retained where required for auditing or law.
      </p>
      <p className="text-xs text-secondary">
        Draft policy notice: final privacy disclosures require legal review for launch regions.
      </p>
    </article>
  );
}
