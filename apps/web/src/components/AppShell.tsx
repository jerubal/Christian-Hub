import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Headphones,
  Home,
  Library,
  MessageSquareHeart,
  NotebookPen,
  Settings,
  ShieldCheck,
  UserCircle2,
  WifiOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { hasMinRole } from '@christian-hub/shared';
import { FullAudioPlayerDrawer } from './FullAudioPlayerDrawer';
import { MiniPlayer } from './MiniPlayer';
import { useAuth } from '../context/AuthContext';
import { useMediaFocus } from '../context/MediaFocusContext';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  getUnreadNotificationCount,
} from '../lib/notifications-store';

const PRIMARY_TABS = [
  { to: '/', labelKey: 'nav.home', icon: Home },
  { to: '/bible', labelKey: 'nav.bible', icon: BookOpen },
  { to: '/media', labelKey: 'nav.media', icon: Headphones },
  { to: '/library', labelKey: 'nav.library', icon: Library },
  { to: '/community', labelKey: 'nav.community', icon: MessageSquareHeart },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { authUser, isAuthenticated, isEmailVerified, profile, role } = useAuth();
  const { notice, clearNotice, expanded, currentTrack } = useMediaFocus();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [unreadCount, setUnreadCount] = useState(0);
  const canModerate = hasMinRole(role, 'moderator');

  useEffect(() => {
    const refreshUnread = () => {
      void getUnreadNotificationCount(authUser?.id).then(setUnreadCount);
    };
    refreshUnread();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshUnread);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshUnread);
  }, [authUser?.id]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div className="flex min-h-full bg-canvas text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
      >
        {t('app.skipToContent')}
      </a>

      {/* Desktop sticky left navigation rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface lg:sticky lg:top-0 lg:flex lg:h-screen"
      >
        <div className="border-b border-border px-5 py-5">
          <h1 className="text-base font-bold tracking-tight text-primary">{t('app.name')}</h1>
          <p className="mt-0.5 text-[11px] text-secondary">Read · Listen · Reflect · Pray</p>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {PRIMARY_TABS.map(({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent/15 text-accent font-semibold'
                    : 'text-secondary hover:bg-elevated hover:text-primary'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {t(labelKey)}
            </NavLink>
          ))}
          <hr className="my-3 border-border" />
          <NavLink
            to="/notebook"
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-accent/15 text-accent font-semibold'
                  : 'text-secondary hover:bg-elevated hover:text-primary'
              }`
            }
          >
            <NotebookPen className="h-4 w-4" />
            {t('nav.notebook')}
          </NavLink>
          <NavLink
            to="/notifications"
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-accent/15 text-accent font-semibold'
                  : 'text-secondary hover:bg-elevated hover:text-primary'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Bell className="h-4 w-4" />
              Notifications
            </span>
            {unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread`}
                className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink tabular-nums"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-accent/15 text-accent font-semibold'
                  : 'text-secondary hover:bg-elevated hover:text-primary'
              }`
            }
          >
            <Settings className="h-4 w-4" />
            {t('nav.settings')}
          </NavLink>
          {canModerate && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent/15 text-accent font-semibold'
                    : 'text-secondary hover:bg-elevated hover:text-primary'
                }`
              }
            >
              <ShieldCheck className="h-4 w-4" />
              {t('nav.admin')}
            </NavLink>
          )}
        </nav>
      </aside>

      {/* Main content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border/80 bg-canvas/90 px-4 backdrop-blur-md lg:px-6">
          <span className="text-sm font-bold tracking-tight lg:hidden">{t('app.shortName')}</span>
          <span className="hidden text-xs font-medium text-secondary lg:inline">
            Quiet daily devotion &amp; fellowship
          </span>
          <div className="flex items-center gap-1">
            {isAuthenticated ? (
              <NavLink
                to="/settings"
                aria-label="Account profile"
                className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-primary hover:bg-elevated sm:flex"
              >
                <UserCircle2 className="h-4 w-4 text-accent" />
                <span className="max-w-[120px] truncate">{profile?.display_name ?? 'Member'}</span>
              </NavLink>
            ) : (
              <NavLink
                to="/auth"
                className="rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-ink transition-opacity hover:opacity-90"
              >
                {t('nav.signIn')}
              </NavLink>
            )}
            <NavLink
              to="/notifications"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-elevated"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-ink tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </NavLink>
            <NavLink
              to="/notebook"
              aria-label={t('nav.notebook')}
              className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-elevated"
            >
              <NotebookPen className="h-5 w-5" />
            </NavLink>
            <NavLink
              to="/settings"
              aria-label={t('nav.settings')}
              className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-elevated lg:hidden"
            >
              <Settings className="h-5 w-5" />
            </NavLink>
          </div>
        </header>

        {isAuthenticated && !isEmailVerified && (
          <div
            role="status"
            aria-live="polite"
            className="bg-warning/15 px-4 py-2 text-xs font-medium text-warning"
          >
            Please verify your email address to unlock posting, cloud sync, and private notebooks.
          </div>
        )}

        {!online && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 bg-warning/15 px-4 py-2 text-xs font-medium text-warning"
          >
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t('app.offlineBanner')}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between bg-accent/10 px-4 py-2 text-xs font-medium text-accent"
          >
            <span>{notice}</span>
            <button type="button" onClick={clearNotice} className="underline">
              Dismiss
            </button>
          </div>
        )}

        <main
          id="main-content"
          className={`mx-auto w-full max-w-5xl flex-1 px-4 py-5 lg:px-8 lg:py-7 ${
            currentTrack ? 'pb-48 lg:pb-32' : 'pb-24 lg:pb-10'
          }`}
        >
          {children}
        </main>

        {/* Persistent floating mini-player + mobile 5-tab bar */}
        <div className="fixed bottom-0 left-0 right-0 z-30 lg:left-60">
          <div className="px-2 pb-2 lg:mx-auto lg:max-w-5xl lg:px-8">
            <MiniPlayer />
          </div>
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-5 border-t border-border bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
          >
            {PRIMARY_TABS.map(({ to, labelKey, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                    isActive ? 'text-accent' : 'text-secondary hover:text-primary'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                        isActive ? 'bg-accent/15' : ''
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className={isActive ? 'font-semibold' : ''}>{t(labelKey)}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      {expanded && <FullAudioPlayerDrawer />}
    </div>
  );
}
