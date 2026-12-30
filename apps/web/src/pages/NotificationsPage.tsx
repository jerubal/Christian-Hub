import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import type {
  NotificationCategory,
  NotificationItem,
  NotificationPrefs,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  loadNotificationPrefs,
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  requestWebPushPermission,
  saveNotificationPrefs,
} from '../lib/notifications-store';

const CATEGORY_LABELS: Readonly<Record<NotificationCategory, string>> = {
  daily_reminder: 'Daily Devotional Reminders',
  prayer_updates: '"I Prayed" & Prayer Summaries',
  mentions: 'Chat @mentions',
  group_invites: 'Private Fellowship Group Invites',
  moderation: 'Moderation & Report Outcomes',
};

const CATEGORIES: readonly NotificationCategory[] = [
  'daily_reminder',
  'prayer_updates',
  'mentions',
  'group_invites',
  'moderation',
];

export function NotificationsPage() {
  const { authUser, preferences } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs(preferences?.notification_settings)
  );
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    void loadNotifications(authUser?.id).then(setItems);
  }, [authUser?.id]);

  useEffect(() => {
    if (preferences?.notification_settings) {
      setPrefs(loadNotificationPrefs(preferences.notification_settings));
    }
  }, [preferences?.notification_settings]);

  const unreadCount = items.filter((n) => !n.read_at).length;

  const handleSavePrefs = async (next: NotificationPrefs) => {
    setPrefs(next);
    const res = await saveNotificationPrefs(next, authUser?.id);
    setStatus(res.error ? res.error : 'Notification preferences saved.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Bell className="h-5 w-5 text-accent" /> Notifications &amp; Reminders
          </h2>
          <p className="text-xs text-secondary">
            Daily reminder target: {preferences?.daily_reminder_time?.slice(0, 5) ?? 'Not set'} (
            {preferences?.timezone ?? 'UTC'}) · {unreadCount} unread
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            await markAllNotificationsRead(authUser?.id);
            setItems((prev) =>
              prev.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() }))
            );
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium hover:bg-canvas"
        >
          <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
        </button>
      </div>

      {status && (
        <p role="status" className="rounded-lg bg-accent/10 px-3 py-2 text-xs font-medium text-accent">
          {status}
        </p>
      )}

      {/* Inbox */}
      <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold">Inbox</h3>
        {items.length === 0 ? (
          <p className="py-4 text-xs text-secondary">No notifications right now.</p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-xs ${
                item.read_at ? 'border-border bg-canvas' : 'border-accent/40 bg-accent/5'
              }`}
            >
              <div className="space-y-0.5">
                <p className="font-semibold text-primary">{item.title}</p>
                <p className="text-secondary">{item.body}</p>
                {item.target_url && item.target_url.startsWith('/') && (
                  <Link to={item.target_url} className="inline-block pt-1 text-accent underline">
                    Open
                  </Link>
                )}
              </div>
              {!item.read_at && (
                <button
                  type="button"
                  onClick={async () => {
                    await markNotificationRead(item.id, authUser?.id);
                    setItems((prev) =>
                      prev.map((n) =>
                        n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n
                      )
                    );
                  }}
                  className="text-accent underline"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </section>

      {/* Granular preferences (FR-NTF-03) */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Channel &amp; Category Preferences</h3>
          <button
            type="button"
            onClick={async () => {
              const res = await requestWebPushPermission(authUser?.id);
              setStatus(res.message);
            }}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
          >
            Enable Browser Push
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-secondary">
                <th className="py-2 pr-3 font-medium">Category</th>
                <th className="py-2 px-3 text-center font-medium">In-App</th>
                <th className="py-2 px-3 text-center font-medium">Push</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {CATEGORIES.map((cat) => (
                <tr key={cat}>
                  <td className="py-2.5 pr-3 font-medium">{CATEGORY_LABELS[cat]}</td>
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${CATEGORY_LABELS[cat]} in-app`}
                      checked={prefs.in_app[cat]}
                      onChange={(e) =>
                        void handleSavePrefs({
                          ...prefs,
                          in_app: { ...prefs.in_app, [cat]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-accent"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${CATEGORY_LABELS[cat]} push`}
                      checked={prefs.push[cat]}
                      onChange={(e) =>
                        void handleSavePrefs({
                          ...prefs,
                          push: { ...prefs.push, [cat]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-accent"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 pt-2 sm:grid-cols-3 text-xs">
          <label className="flex items-center gap-2 sm:col-span-3">
            <input
              type="checkbox"
              checked={prefs.email_daily_reminder}
              onChange={(e) =>
                void handleSavePrefs({ ...prefs, email_daily_reminder: e.target.checked })
              }
              className="h-4 w-4 accent-accent"
            />
            Receive daily devotional reminder via email
          </label>
          <label className="block space-y-1">
            <span className="text-secondary">Quiet Hours Start</span>
            <input
              type="time"
              value={prefs.quiet_hours_start}
              onChange={(e) =>
                void handleSavePrefs({ ...prefs, quiet_hours_start: e.target.value })
              }
              className="w-full rounded border border-border bg-canvas px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-secondary">Quiet Hours End</span>
            <input
              type="time"
              value={prefs.quiet_hours_end}
              onChange={(e) =>
                void handleSavePrefs({ ...prefs, quiet_hours_end: e.target.value })
              }
              className="w-full rounded border border-border bg-canvas px-2 py-1.5"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
