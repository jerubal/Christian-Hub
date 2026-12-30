import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CURRENT_TERMS_VERSION,
  DEVOTIONAL_TOPICS,
  isValidDisplayName,
  isValidIanaTimezone,
  isValidTimeHHMM,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';

function guessTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function OnboardingPage() {
  const { profile, preferences, savePreferences } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [translation, setTranslation] = useState(preferences?.default_translation ?? 'WEB');
  const [topics, setTopics] = useState<string[]>(preferences?.preferred_topics ?? ['Prayer', 'Faith']);
  const [timezone, setTimezone] = useState(preferences?.timezone ?? guessTimezone());
  const [reminderTime, setReminderTime] = useState(preferences?.daily_reminder_time?.slice(0, 5) ?? '07:00');
  const [acceptedTerms, setAcceptedTerms] = useState(Boolean(profile?.terms_accepted_at));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.display_name) setDisplayName(profile.display_name);
    if (profile?.terms_accepted_at) setAcceptedTerms(true);
    if (preferences) {
      setTranslation(preferences.default_translation);
      if (preferences.preferred_topics.length > 0) setTopics(preferences.preferred_topics);
      setTimezone(preferences.timezone);
      if (preferences.daily_reminder_time) setReminderTime(preferences.daily_reminder_time.slice(0, 5));
    }
  }, [profile, preferences]);

  const toggleTopic = (topic: string) => {
    setTopics((prev) =>
      prev.includes(topic) ? prev.filter((item) => item !== topic) : [...prev, topic]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidDisplayName(displayName)) {
      setError('Display name must be between 1 and 80 characters.');
      return;
    }
    if (!isValidIanaTimezone(timezone)) {
      setError('Please enter a valid IANA timezone (e.g. Africa/Addis_Ababa, America/New_York, UTC).');
      return;
    }
    if (reminderTime && !isValidTimeHHMM(reminderTime)) {
      setError('Daily reminder time must be in HH:MM 24-hour format.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please confirm your age and accept the Terms of Service and Privacy Policy.');
      return;
    }

    setSubmitting(true);
    const res = await savePreferences({
      displayName,
      acceptTerms: !profile?.terms_accepted_at,
      default_translation: translation,
      preferred_topics: topics,
      timezone: timezone.trim(),
      daily_reminder_time: reminderTime || null,
    });
    setSubmitting(false);

    if (res.error) setError(res.error);
    else navigate('/', { replace: true });
  };

  return (
    <section className="mx-auto max-w-xl space-y-5">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Personalize Your Devotion</h2>
        <p className="text-sm text-secondary">
          Configure your default Bible translation, study topics, timezone, and daily reminder time.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-border bg-surface p-5">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Display Name</span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={80}
            required
            className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
          />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Default Bible Translation</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { code: 'WEB', label: 'World English Bible (WEB)' },
              { code: 'KJV', label: 'King James Version (KJV)' },
            ].map((item) => (
              <button
                key={item.code}
                type="button"
                aria-pressed={translation === item.code}
                onClick={() => setTranslation(item.code)}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium ${
                  translation === item.code
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border bg-canvas text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Preferred Topics</legend>
          <div className="flex flex-wrap gap-2">
            {DEVOTIONAL_TOPICS.map((topic) => {
              const selected = topics.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTopic(topic)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                    selected
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-border bg-canvas text-secondary'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-sm font-medium">Timezone (IANA)</span>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              required
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              placeholder="UTC"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Daily Reminder Time</span>
            <input
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
            />
            <span className="block text-[11px] text-secondary">
              We&apos;ll only ask for notification permission after you opt in.
            </span>
          </label>
        </div>

        {!profile?.terms_accepted_at && (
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
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] flex-1 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink disabled:opacity-60"
          >
            {submitting ? 'Saving…' : 'Save & Continue'}
          </button>
          <Link
            to="/"
            className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-border bg-elevated px-5 text-sm font-medium text-primary hover:border-accent"
          >
            Skip for now
          </Link>
        </div>
        <p className="text-center text-[11px] text-secondary">
          Topics and reminders are optional — change them anytime in Settings.
        </p>
      </form>
    </section>
  );
}
