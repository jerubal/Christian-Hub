import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatOsisDisplay } from '@christian-hub/shared';
import { useMediaFocus } from '../context/MediaFocusContext';
import { SAMPLE_AUDIO_TRACKS, SAMPLE_YOUTUBE_VIDEOS } from '../lib/media-store';

const DEMO_TRACK = SAMPLE_AUDIO_TRACKS[0]!;
const FEATURED_VIDEO = SAMPLE_YOUTUBE_VIDEOS[0]!;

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
        <p className="mt-2 text-sm text-secondary">
          <Link to="/bible/WEB/PHP.4.6" className="text-accent underline">
            {formatOsisDisplay('PHP.4.6')} (WEB)
          </Link>
        </p>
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
          <p className="mt-1 text-sm text-secondary">{FEATURED_VIDEO.title}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link
              to={`/video/${encodeURIComponent(FEATURED_VIDEO.id)}`}
              className="text-sm font-medium text-accent underline"
            >
              Watch &amp; Take Notes
            </Link>
            <Link to="/media" className="text-sm font-medium text-secondary underline">
              Browse All Media
            </Link>
          </div>
        </section>
      </div>
    </div>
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
