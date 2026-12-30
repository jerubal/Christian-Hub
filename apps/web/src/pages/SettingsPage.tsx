import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  DELETION_CONFIRMATION_PHRASE,
  DEVOTIONAL_TOPICS,
  exportBundleToMarkdown,
  isValidDeletionConfirmation,
  isValidDisplayName,
  isValidIanaTimezone,
  isValidTimeHHMM,
  type ThemeMode,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const {
    configured,
    isAuthenticated,
    isEmailVerified,
    authUser,
    profile,
    preferences,
    role,
    session,
    savePreferences,
    signOut,
    exportMyData,
    reauthenticateWithPassword,
    requestAccountDeletion,
  } = useAuth();
  const navigate = useNavigate();

  const isEmailPasswordUser =
    authUser?.app_metadata?.provider === 'email' ||
    (Array.isArray(authUser?.identities) && authUser.identities.some((id) => id.provider === 'email'));

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [translation, setTranslation] = useState(preferences?.default_translation ?? 'WEB');
  const [topics, setTopics] = useState<string[]>(preferences?.preferred_topics ?? []);
  const [timezone, setTimezone] = useState(preferences?.timezone ?? 'UTC');
  const [reminderTime, setReminderTime] = useState(preferences?.daily_reminder_time?.slice(0, 5) ?? '');
  const [prefStatus, setPrefStatus] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);

  const [deletePhrase, setDeletePhrase] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteAck, setDeleteAck] = useState(false);
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [accountErr, setAccountErr] = useState<string | null>(null);
  const [deviceSessions, setDeviceSessions] = useState<
    Array<{ id: string; user_agent: string | null; ip: string | null; updated_at: string }>
  >([]);
  const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');

  useEffect(() => {
    if (!isAuthenticated || !apiBase || !session?.access_token) return;
    void fetch(`${apiBase}/api/v1/me/sessions`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { sessions?: typeof deviceSessions } | null) => {
        if (json?.sessions) setDeviceSessions(json.sessions);
      })
      .catch(() => {
        // Non-fatal
      });
  }, [isAuthenticated, apiBase, session?.access_token]);

  useEffect(() => {
    if (profile) setDisplayName(profile.display_name);
    if (preferences) {
      setTranslation(preferences.default_translation);
      setTopics(preferences.preferred_topics);
      setTimezone(preferences.timezone);
      setReminderTime(preferences.daily_reminder_time?.slice(0, 5) ?? '');
    }
  }, [profile, preferences]);

  const themeOptions: ThemeMode[] = ['light', 'dark', 'sepia'];

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    setPrefError(null);
    setPrefStatus(null);
    if (!isValidDisplayName(displayName)) {
      setPrefError('Display name must be between 1 and 80 characters.');
      return;
    }
    if (!isValidIanaTimezone(timezone)) {
      setPrefError('Enter a valid IANA timezone (e.g. Africa/Addis_Ababa, UTC).');
      return;
    }
    if (reminderTime && !isValidTimeHHMM(reminderTime)) {
      setPrefError('Reminder time must be in HH:MM format.');
      return;
    }
    const res = await savePreferences({
      displayName,
      default_translation: translation,
      preferred_topics: topics,
      timezone: timezone.trim(),
      daily_reminder_time: reminderTime || null,
    });
    if (res.error) setPrefError(res.error);
    else setPrefStatus('Preferences saved.');
  };

  const handleExport = async (format: 'json' | 'md') => {
    setAccountErr(null);
    setAccountMsg(null);
    const res = await exportMyData();
    if (res.error || !res.data) {
      setAccountErr(res.error ?? 'Export failed.');
      return;
    }
    const content = format === 'md' ? exportBundleToMarkdown(res.data) : JSON.stringify(res.data, null, 2);
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json';
    const ext = format === 'md' ? 'md' : 'json';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `christian-hub-export-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    setAccountMsg(`Personal data export downloaded (${ext.toUpperCase()}).`);
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    setAccountErr(null);
    if (!deleteAck || !isValidDeletionConfirmation(deletePhrase)) {
      setAccountErr(`Check the confirmation box and type ${DELETION_CONFIRMATION_PHRASE}.`);
      return;
    }
    if (isEmailPasswordUser) {
      const reauth = await reauthenticateWithPassword(deletePassword);
      if (reauth.error) {
        setAccountErr(reauth.error);
        return;
      }
    }
    const res = await requestAccountDeletion();
    if (res.error) {
      setAccountErr(res.error);
      return;
    }
    navigate('/', { replace: true });
  };

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold tracking-tight">{t('settings.title')}</h2>

      {/* Reading Theme */}
      <section className="rounded-xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold">{t('settings.theme')}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {themeOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setTheme(opt)}
              aria-pressed={theme === opt}
              className={`rounded-lg border px-4 py-2 text-sm font-medium ${
                theme === opt
                  ? 'border-accent bg-accent text-white'
                  : 'border-border bg-canvas text-primary'
              }`}
            >
              {t(`settings.${opt}`)}
            </button>
          ))}
        </div>
      </section>

      {/* Account Status */}
      <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Account &amp; Role</h3>
          <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold uppercase text-accent">
            {role}
          </span>
        </div>

        {!configured ? (
          <p className="text-sm text-secondary">
            Supabase not configured yet — copy <code>.env.example</code> to{' '}
            <code>apps/web/.env.local</code> to enable live Auth &amp; sync.
          </p>
        ) : !isAuthenticated ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-secondary">Browsing as Guest.</p>
            <Link to="/auth" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">
              Sign In / Register
            </Link>
          </div>
        ) : (
          <div className="space-y-1 text-sm text-secondary">
            <p>
              <strong className="text-primary">{profile?.display_name ?? authUser?.email}</strong>
            </p>
            <p>
              Email: {authUser?.email}{' '}
              <span className={isEmailVerified ? 'text-answered' : 'text-warning'}>
                ({isEmailVerified ? 'Verified' : 'Pending verification'})
              </span>
            </p>
            {session?.expires_at && (
              <p className="text-xs">
                Current session expires: {new Date(session.expires_at * 1000).toLocaleString()}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Preferences (authenticated) */}
      {isAuthenticated && (
        <form onSubmit={handleSavePrefs} className="space-y-4 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold">Devotion Preferences</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Default Translation</span>
              <select
                value={translation}
                onChange={(e) => setTranslation(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              >
                <option value="WEB">WEB (World English Bible)</option>
                <option value="KJV">KJV (King James Version)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Timezone (IANA)</span>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Daily Reminder Time</span>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            {DEVOTIONAL_TOPICS.map((topic) => {
              const selected = topics.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setTopics((prev) =>
                      prev.includes(topic) ? prev.filter((item) => item !== topic) : [...prev, topic]
                    )
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    selected ? 'border-accent bg-accent text-white' : 'border-border text-secondary'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>

          {prefError && <p className="text-xs text-danger">{prefError}</p>}
          {prefStatus && <p className="text-xs text-answered">{prefStatus}</p>}
          <button type="submit" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">
            Save Preferences
          </button>
        </form>
      )}

      {/* Session Controls & Data Export */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold">Sessions &amp; Data Export</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExport('json')}
            className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium"
          >
            Export My Data (JSON)
          </button>
          <button
            type="button"
            onClick={() => void handleExport('md')}
            className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium"
          >
            Export My Data (Markdown)
          </button>
          {isAuthenticated && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const res = await signOut('others');
                  setAccountMsg(res.error ? null : 'Signed out of all other devices.');
                  setAccountErr(res.error);
                }}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium"
              >
                Revoke Other Sessions
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOut('local');
                  navigate('/');
                }}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium"
              >
                Sign Out
              </button>
            </>
          )}
        </div>
        {deviceSessions.length > 0 ? (
          <div className="space-y-1.5 pt-1 text-xs">
            <p className="font-semibold text-secondary">Active Sessions ({deviceSessions.length})</p>
            {deviceSessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2">
                <span className="truncate font-medium text-primary">{s.user_agent ?? 'Unknown device'}</span>
                <span className="text-secondary">
                  {s.ip ?? '—'} · {new Date(s.updated_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-secondary">
            Full per-device session listing connects via <code>/api/v1/me/sessions</code> once the
            backend API service is deployed.
          </p>
        )}
        {accountMsg && <p className="text-xs text-answered">{accountMsg}</p>}
        {accountErr && <p className="text-xs text-danger">{accountErr}</p>}
      </section>

      {/* Danger Zone: Account Deletion (FR-AUTH-06) */}
      {isAuthenticated && (
        <form onSubmit={handleDelete} className="space-y-3 rounded-xl border border-danger/40 bg-danger/5 p-5">
          <h3 className="text-sm font-semibold text-danger">Delete Account</h3>
          <p className="text-xs text-secondary">
            Immediately wipes your private notes, highlights, progress, and notifications, and
            schedules full account removal within 30 days.
          </p>
          <label className="flex items-start gap-2 text-xs text-secondary">
            <input
              type="checkbox"
              checked={deleteAck}
              onChange={(e) => setDeleteAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-danger"
            />
            <span>I understand my private notes and highlights cannot be recovered.</span>
          </label>
          {isEmailPasswordUser && (
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Re-enter current password to confirm"
              autoComplete="current-password"
              className="w-full max-w-xs rounded-lg border border-danger/40 bg-surface px-3 py-2 text-sm text-primary"
            />
          )}
          <input
            type="text"
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            placeholder={`Type ${DELETION_CONFIRMATION_PHRASE} to confirm`}
            className="w-full max-w-xs rounded-lg border border-danger/40 bg-surface px-3 py-2 text-sm text-primary"
          />
          <div>
            <button
              type="submit"
              className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white"
            >
              Permanently Delete My Account
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
