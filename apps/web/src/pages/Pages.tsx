import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatOsisDisplay, type ThemeMode } from '@christian-hub/shared';
import { useMediaFocus } from '../context/MediaFocusContext';
import { useTheme } from '../context/ThemeContext';
import { isSupabaseConfigured } from '../lib/supabase';

const DEMO_TRACK = {
  id: 'demo-sermon-1',
  title: 'Abiding Peace in Anxious Seasons',
  speaker_or_artist: 'Sample Teaching (Hosted Audio Demo)',
  category: 'sermon',
  duration_sec: 1840,
  stream_url: '',
};

export function HomePage() {
  const { t } = useTranslation();
  const { playHostedTrack } = useMediaFocus();
  const [quickPrayerOpen, setQuickPrayerOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">{t('home.title')}</h2>
        <button
          type="button"
          onClick={() => setQuickPrayerOpen((v) => !v)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white"
        >
          {t('home.quickPrayer')}
        </button>
      </div>

      {quickPrayerOpen && (
        <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
          <h3 className="text-sm font-semibold">{t('home.quickPrayer')}</h3>
          <p className="mt-1 text-xs text-secondary">{t('home.anonymousHint')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/notebook" className="rounded-lg border border-border px-3 py-2 text-sm font-medium">
              {t('home.privateJournal')}
            </Link>
            <Link to="/community" className="rounded-lg bg-accent/10 px-3 py-2 text-sm font-medium text-accent">
              {t('home.publicPrayerRoom')}
            </Link>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-border bg-surface p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">{t('home.verseOfDay')}</p>
        <blockquote className="mt-2 font-serif text-lg leading-relaxed">
          “In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let
          your requests be made known to God.”
        </blockquote>
        <p className="mt-2 text-sm text-secondary">{formatOsisDisplay('PHP.4.6')} (WEB)</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold">{t('home.continueListening')}</h3>
          <p className="mt-1 text-sm text-secondary">{DEMO_TRACK.title}</p>
          <button
            type="button"
            onClick={() => playHostedTrack(DEMO_TRACK, 240)}
            className="mt-3 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white"
          >
            Test Mini-Player (04:00)
          </button>
        </section>
        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold">{t('home.featuredPreaching')}</h3>
          <p className="mt-1 text-sm text-secondary">
            Synced via scheduled YouTube worker (`search.list` forbidden).
          </p>
          <Link to="/media" className="mt-3 inline-block text-sm font-medium text-accent underline">
            Open Media Hub
          </Link>
        </section>
      </div>
    </div>
  );
}

export function BiblePage() {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold tracking-tight">Bible Reader</h2>
      <p className="text-sm text-secondary">
        Sprint 2 will load bundled offline public-domain translations (KJV &amp; WEB) into IndexedDB
        with OSIS canonical IDs such as <code>{formatOsisDisplay('JHN.3.16')}</code>.
      </p>
    </section>
  );
}

export function MediaPage() {
  const { t } = useTranslation();
  const { focusState, playHostedTrack, notifyYouTubePlaying, notifyYouTubePaused } = useMediaFocus();

  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold tracking-tight">Media Hub</h2>
      <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
        <p className="text-sm font-semibold">
          Audio-Focus State: <span className="text-accent">{focusState}</span>
        </p>
        <p className="text-xs text-secondary">{t('player.screenOffNotice')}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => playHostedTrack(DEMO_TRACK, 0)}
            className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white"
          >
            Play Hosted Audio
          </button>
          <button
            type="button"
            onClick={notifyYouTubePlaying}
            className="rounded-lg border border-border px-3 py-2 text-sm font-medium"
          >
            Simulate YouTube Play
          </button>
          <button
            type="button"
            onClick={notifyYouTubePaused}
            className="rounded-lg border border-border px-3 py-2 text-sm font-medium"
          >
            Simulate YouTube Pause
          </button>
        </div>
      </div>
    </section>
  );
}

export function LibraryPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold tracking-tight">PDF Bookstore &amp; Library</h2>
      <p className="text-sm text-secondary">
        Free Classics stream via Cloudflare R2 byte-range requests in Phase 1; Paid Bookstore
        signed URLs and Chapa/Stripe dual-rail checkout arrive in Phase 3 (`OD-03`).
      </p>
    </section>
  );
}

export function CommunityPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold tracking-tight">Community Fellowship</h2>
      <p className="text-sm text-secondary">
        Public rooms (`#prayer-requests`, `#bible-study`, `#testimonies`, `#worship-shares`) run on
        Supabase Realtime Broadcast channels with database-enforced anonymous identity masking
        (`chat_messages_public`).
      </p>
    </section>
  );
}

export function NotebookPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold tracking-tight">Spiritual Notebook &amp; Diary</h2>
      <p className="text-sm text-secondary">
        Supports four templates (Sermon Notes, Prayer Journal, SOAP Devotion, Free Diary), strict
        owner-only RLS, and normalized multi-reference linking (`note_references`).
      </p>
    </section>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const options: ThemeMode[] = ['light', 'dark', 'sepia'];

  return (
    <section className="space-y-5">
      <h2 className="text-2xl font-bold tracking-tight">{t('settings.title')}</h2>

      <div className="rounded-xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold">{t('settings.theme')}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((opt) => (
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
      </div>

      <div className="rounded-xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold">{t('settings.supabaseStatus')}</h3>
        <p className="mt-1 text-sm text-secondary">
          {isSupabaseConfigured
            ? 'Supabase environment variables detected.'
            : 'Not configured yet — copy .env.example to apps/web/.env.local to connect live Auth & DB.'}
        </p>
      </div>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold">Page not found</h2>
      <Link to="/" className="text-sm font-medium text-accent underline">
        Return to Today
      </Link>
    </section>
  );
}
