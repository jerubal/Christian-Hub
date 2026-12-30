import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  CURRENT_TERMS_VERSION,
  type UserPreferencesRecord,
  type UserProfileRecord,
  type UserRole,
} from '@christian-hub/shared';
import { localDb } from '../lib/db';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthResult {
  error: string | null;
  needsEmailVerification?: boolean;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  authUser: User | null;
  profile: UserProfileRecord | null;
  preferences: UserPreferencesRecord | null;
  role: UserRole;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  needsOnboarding: boolean;
  signUpWithEmail: (input: {
    email: string;
    password: string;
    displayName: string;
  }) => Promise<AuthResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  reauthenticateWithPassword: (password: string) => Promise<AuthResult>;
  signOut: (scope?: 'local' | 'others' | 'global') => Promise<AuthResult>;
  updateProfile: (displayName: string) => Promise<AuthResult>;
  savePreferences: (prefs: {
    displayName?: string;
    acceptTerms?: boolean;
    default_translation: string;
    preferred_topics: string[];
    timezone: string;
    daily_reminder_time: string | null;
  }) => Promise<AuthResult>;
  exportMyData: () => Promise<{ data: Record<string, unknown> | null; error: string | null }>;
  requestAccountDeletion: () => Promise<AuthResult>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function detectTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [preferences, setPreferences] = useState<UserPreferencesRecord | null>(null);

  const loadAccountRows = useCallback(async (userId: string) => {
    if (!supabase) return;
    const [profileRes, prefsRes] = await Promise.all([
      supabase
        .from('users')
        .select('id, display_name, avatar_url, role, terms_version, terms_accepted_at, created_at, deleted_at')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('user_preferences')
        .select('user_id, default_translation, preferred_topics, timezone, daily_reminder_time, locale, notification_settings')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    if (!profileRes.error && profileRes.data) {
      setProfile(profileRes.data as UserProfileRecord);
    }
    if (!prefsRes.error && prefsRes.data) {
      setPreferences(prefsRes.data as UserPreferencesRecord);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadAccountRows(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        void loadAccountRows(nextSession.user.id);
      } else {
        setProfile(null);
        setPreferences(null);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadAccountRows]);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadAccountRows(session.user.id);
    }
  }, [session, loadAccountRows]);

  const signUpWithEmail = useCallback(
    async ({ email, password, displayName }: { email: string; password: string; displayName: string }): Promise<AuthResult> => {
      if (!supabase) return { error: 'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/onboarding`,
          data: {
            display_name: displayName.trim(),
            terms_version: CURRENT_TERMS_VERSION,
            timezone: detectTimezone(),
          },
        },
      });
      if (error) return { error: error.message };
      return { error: null, needsEmailVerification: !data.session };
    },
    []
  );

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error: error ? error.message : null };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/onboarding` },
    });
    return { error: error ? error.message : null };
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured yet.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured yet.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? error.message : null };
  }, []);

  const reauthenticateWithPassword = useCallback(
    async (password: string): Promise<AuthResult> => {
      if (!supabase || !session?.user?.email) {
        return { error: 'No email/password session active.' };
      }
      if (!password) return { error: 'Enter your current password to confirm.' };
      const { error } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password,
      });
      return { error: error ? 'Current password verification failed.' : null };
    },
    [session]
  );

  const signOut = useCallback(async (scope: 'local' | 'others' | 'global' = 'local'): Promise<AuthResult> => {
    if (!supabase) return { error: null };
    const { error } = await supabase.auth.signOut({ scope });
    if (!error && scope !== 'others') {
      setSession(null);
      setProfile(null);
      setPreferences(null);
    }
    return { error: error ? error.message : null };
  }, []);

  const updateProfile = useCallback(
    async (displayName: string): Promise<AuthResult> => {
      if (!supabase || !session?.user) return { error: 'You must be signed in.' };
      const { error } = await supabase
        .from('users')
        .update({ display_name: displayName.trim() })
        .eq('id', session.user.id);
      if (error) return { error: error.message };
      await loadAccountRows(session.user.id);
      return { error: null };
    },
    [session, loadAccountRows]
  );

  const savePreferences = useCallback(
    async (prefs: {
      displayName?: string;
      acceptTerms?: boolean;
      default_translation: string;
      preferred_topics: string[];
      timezone: string;
      daily_reminder_time: string | null;
    }): Promise<AuthResult> => {
      if (!supabase || !session?.user) return { error: 'You must be signed in.' };
      const uid = session.user.id;

      if (prefs.acceptTerms) {
        const termsRes = await supabase.rpc('accept_terms', { p_version: CURRENT_TERMS_VERSION });
        if (termsRes.error) return { error: termsRes.error.message };
      }

      if (prefs.displayName && prefs.displayName.trim().length > 0) {
        const nameRes = await supabase
          .from('users')
          .update({ display_name: prefs.displayName.trim() })
          .eq('id', uid);
        if (nameRes.error) return { error: nameRes.error.message };
      }

      const { error } = await supabase.from('user_preferences').upsert(
        {
          user_id: uid,
          default_translation: prefs.default_translation,
          preferred_topics: prefs.preferred_topics,
          timezone: prefs.timezone,
          daily_reminder_time: prefs.daily_reminder_time || null,
        },
        { onConflict: 'user_id' }
      );
      if (error) return { error: error.message };
      await loadAccountRows(uid);
      return { error: null };
    },
    [session, loadAccountRows]
  );

  const exportMyData = useCallback(async () => {
    if (!supabase || !session?.user) {
      // Honest offline/local fallback exporting only local IndexedDB records
      const [notes, meta] = await Promise.all([
        localDb.notes_cache.toArray(),
        localDb.meta.toArray(),
      ]);
      return {
        data: {
          mode: 'local_offline_only',
          exported_at: new Date().toISOString(),
          notes,
          meta,
        },
        error: null,
      };
    }

    const { data, error } = await supabase.rpc('export_my_data');
    if (error) return { data: null, error: error.message };
    return { data: (data ?? {}) as Record<string, unknown>, error: null };
  }, [session]);

  const requestAccountDeletion = useCallback(async (): Promise<AuthResult> => {
    if (!supabase || !session?.user) return { error: 'You must be signed in.' };
    const { error } = await supabase.rpc('request_account_deletion');
    if (error) return { error: error.message };

    // Wipe local private caches immediately before signing out
    await Promise.all([
      localDb.notes_cache.clear(),
      localDb.outbox.clear(),
      localDb.meta.clear(),
    ]);
    await supabase.auth.signOut({ scope: 'global' });
    setSession(null);
    setProfile(null);
    setPreferences(null);
    return { error: null };
  }, [session]);

  const authUser = session?.user ?? null;
  const role: UserRole = authUser ? (profile?.role ?? 'member') : 'guest';
  const isEmailVerified = Boolean(authUser?.email_confirmed_at);
  const needsOnboarding = Boolean(authUser && (!profile?.terms_accepted_at || !preferences));

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        session,
        authUser,
        profile,
        preferences,
        role,
        isAuthenticated: Boolean(authUser),
        isEmailVerified,
        needsOnboarding,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        requestPasswordReset,
        updatePassword,
        reauthenticateWithPassword,
        signOut,
        updateProfile,
        savePreferences,
        exportMyData,
        requestAccountDeletion,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
