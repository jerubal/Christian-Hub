import {
  DEFAULT_NOTIFICATION_PREFS,
  type NotificationCategory,
  type NotificationItem,
  type NotificationPrefs,
} from '@christian-hub/shared';
import { supabase } from './supabase';

const LOCAL_NOTIFS_KEY = 'chub-notifications';
const LOCAL_PREFS_KEY = 'chub-notification-prefs';

function readLocalNotifications(): NotificationItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_NOTIFS_KEY);
    if (raw) return JSON.parse(raw) as NotificationItem[];
  } catch {
    // Ignore storage errors
  }
  return [
    {
      id: 'welcome-notif-1',
      type: 'daily_reminder',
      title: 'Welcome to Christian Society Hub',
      body: 'Configure your daily devotional reminder time and notification preferences here.',
      target_url: '/settings',
      read_at: null,
      created_at: new Date().toISOString(),
    },
  ];
}

function writeLocalNotifications(items: NotificationItem[]): void {
  try {
    localStorage.setItem(LOCAL_NOTIFS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export async function loadNotifications(userId?: string | null): Promise<NotificationItem[]> {
  if (supabase && userId) {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, payload, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && data) {
      return data.map((row) => {
        const p = (row.payload ?? {}) as { title?: string; body?: string; target_url?: string };
        return {
          id: String(row.id),
          type: (row.type as NotificationCategory) ?? 'daily_reminder',
          title: p.title ?? 'Notification',
          body: p.body ?? '',
          target_url: p.target_url,
          read_at: row.read_at ? String(row.read_at) : null,
          created_at: String(row.created_at),
        };
      });
    }
  }
  return readLocalNotifications();
}

export const NOTIFICATIONS_CHANGED_EVENT = 'chub:notifications-changed';

function emitNotificationsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_CHANGED_EVENT));
  }
}

export async function getUnreadNotificationCount(userId?: string | null): Promise<number> {
  if (supabase && userId) {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null);
    if (!error && typeof count === 'number') return count;
  }
  return readLocalNotifications().filter((n) => !n.read_at).length;
}

export async function markNotificationRead(id: string, userId?: string | null): Promise<void> {
  const now = new Date().toISOString();
  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(id)) {
    await supabase.from('notifications').update({ read_at: now }).eq('id', id).eq('user_id', userId);
    emitNotificationsChanged();
    return;
  }
  writeLocalNotifications(
    readLocalNotifications().map((n) => (n.id === id ? { ...n, read_at: now } : n))
  );
  emitNotificationsChanged();
}

export async function markAllNotificationsRead(userId?: string | null): Promise<void> {
  const now = new Date().toISOString();
  if (supabase && userId) {
    await supabase
      .from('notifications')
      .update({ read_at: now })
      .eq('user_id', userId)
      .is('read_at', null);
    emitNotificationsChanged();
    return;
  }
  writeLocalNotifications(readLocalNotifications().map((n) => ({ ...n, read_at: n.read_at ?? now })));
  emitNotificationsChanged();
}

export function loadNotificationPrefs(remotePrefs?: Record<string, unknown> | null): NotificationPrefs {
  if (remotePrefs && Object.keys(remotePrefs).length > 0) {
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(remotePrefs as Partial<NotificationPrefs>),
      in_app: {
        ...DEFAULT_NOTIFICATION_PREFS.in_app,
        ...((remotePrefs as Partial<NotificationPrefs>).in_app ?? {}),
      },
      push: {
        ...DEFAULT_NOTIFICATION_PREFS.push,
        ...((remotePrefs as Partial<NotificationPrefs>).push ?? {}),
      },
    };
  }
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (raw) return JSON.parse(raw) as NotificationPrefs;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_NOTIFICATION_PREFS;
}

export async function saveNotificationPrefs(
  prefs: NotificationPrefs,
  userId?: string | null
): Promise<{ error: string | null }> {
  try {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
  if (supabase && userId) {
    const { error } = await supabase
      .from('user_preferences')
      .update({ notification_settings: prefs })
      .eq('user_id', userId);
    return { error: error ? error.message : null };
  }
  return { error: null };
}

export async function requestWebPushPermission(): Promise<{
  status: 'granted' | 'denied' | 'unsupported' | 'missing_vapid';
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { status: 'unsupported', message: 'Web Push is not supported in this browser.' };
  }
  const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { status: 'denied', message: 'Push notification permission was denied.' };
  }
  if (!vapid) {
    return {
      status: 'missing_vapid',
      message: 'Permission granted. Add VITE_VAPID_PUBLIC_KEY in production to complete push registration.',
    };
  }
  return { status: 'granted', message: 'Push notifications enabled for this device.' };
}
