import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, Library, Search } from 'lucide-react';

/**
 * Shared Media shell: Listen / Watch switch stays at the top; Listen exposes
 * Home, Search, and Your Library (SRS §4.1 & §4.3 responsive layout).
 */
export function MediaShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isWatch = pathname.startsWith('/media/videos');
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const listenNav = [
    { to: '/media', label: 'Home', icon: Home, end: true },
    { to: '/media/search', label: 'Search', icon: Search, end: false },
    { to: '/media/library', label: 'Your Library', icon: Library, end: false },
  ] as const;

  return (
    <div className="space-y-5">
      {/* Top Listen / Watch segmented switch (SRS §4.1) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl font-bold tracking-tight text-primary">Media</h2>
        <div
          role="tablist"
          aria-label="Media mode"
          className="grid w-full max-w-[260px] grid-cols-2 rounded-full border border-border bg-surface p-1"
        >
          <NavLink
            to="/media"
            role="tab"
            aria-selected={!isWatch}
            className={`flex min-h-[38px] items-center justify-center rounded-full text-sm font-semibold transition-all ${
              !isWatch ? 'bg-accent text-accent-ink shadow-sm' : 'text-secondary hover:text-primary'
            }`}
          >
            Listen
          </NavLink>
          <NavLink
            to="/media/videos"
            role="tab"
            aria-selected={isWatch}
            className={`flex min-h-[38px] items-center justify-center rounded-full text-sm font-semibold transition-all ${
              isWatch ? 'bg-accent text-accent-ink shadow-sm' : 'text-secondary hover:text-primary'
            }`}
          >
            Watch
          </NavLink>
        </div>
      </div>

      {/* Sub-navigation: pill tabs on mobile/tablet; crisp left sidebar on >= 1024px (SRS §4.3) */}
      {!isWatch && (
        <nav aria-label="Listen sections" className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-surface p-1.5 lg:hidden">
          {listenNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  isActive ? 'bg-elevated text-accent' : 'text-secondary hover:text-primary'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}

      {isOffline && (
        <p role="status" className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-2 text-xs text-warning">
          You&apos;re offline. Downloaded audio stays ready in Your Library.
        </p>
      )}

      {isWatch ? (
        <div>{children}</div>
      ) : (
        <div className="lg:grid lg:grid-cols-[190px,1fr] lg:gap-6 lg:items-start">
          <aside className="hidden space-y-1 rounded-2xl border border-border bg-surface p-2 lg:sticky lg:top-20 lg:block">
            {listenNav.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-accent/15 font-semibold text-accent'
                      : 'text-secondary hover:bg-elevated hover:text-primary'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </aside>
          <div className="min-w-0">{children}</div>
        </div>
      )}
    </div>
  );
}
