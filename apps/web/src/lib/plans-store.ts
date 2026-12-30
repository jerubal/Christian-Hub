import {
  computeNextStreak,
  formatDateInTimezone,
} from '@christian-hub/shared';
import { supabase } from './supabase';

export interface LocalPlanProgress {
  plan_id: string;
  completed_days: number[];
  current_streak: number;
  last_completed_date: string | null;
  grace_enabled: boolean;
  updated_at: string;
}

const STORAGE_KEY = 'chub-plan-progress';

function readMap(): Record<string, LocalPlanProgress> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalPlanProgress>) : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, LocalPlanProgress>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export async function loadAllPlanProgress(userId?: string | null): Promise<Record<string, LocalPlanProgress>> {
  const local = readMap();
  if (supabase && userId) {
    const { data, error } = await supabase
      .from('user_plan_progress')
      .select('plan_id, completed_days, current_streak, last_completed_date, updated_at')
      .eq('owner_id', userId);
    if (!error && data) {
      for (const row of data) {
        const pid = String(row.plan_id);
        local[pid] = {
          plan_id: pid,
          completed_days: (row.completed_days as number[] | null) ?? [],
          current_streak: Number(row.current_streak ?? 0),
          last_completed_date: row.last_completed_date ? String(row.last_completed_date) : null,
          grace_enabled: local[pid]?.grace_enabled ?? true,
          updated_at: String(row.updated_at),
        };
      }
      writeMap(local);
    }
  }
  return local;
}

export async function enrollInPlan(planId: string, userId?: string | null): Promise<LocalPlanProgress> {
  const map = readMap();
  const entry: LocalPlanProgress = map[planId] ?? {
    plan_id: planId,
    completed_days: [],
    current_streak: 0,
    last_completed_date: null,
    grace_enabled: true,
    updated_at: new Date().toISOString(),
  };
  map[planId] = entry;
  writeMap(map);

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(planId)) {
    await supabase.from('user_plan_progress').upsert(
      {
        owner_id: userId,
        plan_id: planId,
        completed_days: entry.completed_days,
        current_streak: entry.current_streak,
        last_completed_date: entry.last_completed_date,
      },
      { onConflict: 'owner_id,plan_id' }
    );
  }
  return entry;
}

export async function togglePlanDayComplete(input: {
  planId: string;
  dayNumber: number;
  timezone: string;
  graceEnabled: boolean;
  userId?: string | null;
}): Promise<{ progress: LocalPlanProgress; usedGrace: boolean }> {
  const map = readMap();
  const current = map[input.planId] ?? {
    plan_id: input.planId,
    completed_days: [],
    current_streak: 0,
    last_completed_date: null,
    grace_enabled: input.graceEnabled,
    updated_at: new Date().toISOString(),
  };

  const alreadyDone = current.completed_days.includes(input.dayNumber);
  let nextDays: number[];
  let nextStreak = current.current_streak;
  let nextLastDate = current.last_completed_date;
  let usedGrace = false;

  if (alreadyDone) {
    nextDays = current.completed_days.filter((d) => d !== input.dayNumber);
  } else {
    nextDays = [...current.completed_days, input.dayNumber].sort((a, b) => a - b);
    const todayLocal = formatDateInTimezone(new Date(), input.timezone || 'UTC');
    const streakRes = computeNextStreak({
      previousStreak: current.current_streak,
      lastCompletedDate: current.last_completed_date,
      todayLocalDate: todayLocal,
      allowGraceFreeze: input.graceEnabled,
    });
    nextStreak = streakRes.streak;
    usedGrace = streakRes.usedGrace;
    nextLastDate = todayLocal;
  }

  const updated: LocalPlanProgress = {
    ...current,
    completed_days: nextDays,
    current_streak: nextStreak,
    last_completed_date: nextLastDate,
    grace_enabled: input.graceEnabled,
    updated_at: new Date().toISOString(),
  };
  map[input.planId] = updated;
  writeMap(map);

  if (supabase && input.userId && /^[0-9a-f-]{36}$/i.test(input.planId)) {
    await supabase.from('user_plan_progress').upsert(
      {
        owner_id: input.userId,
        plan_id: input.planId,
        completed_days: updated.completed_days,
        current_streak: updated.current_streak,
        last_completed_date: updated.last_completed_date,
        updated_at: updated.updated_at,
      },
      { onConflict: 'owner_id,plan_id' }
    );
  }

  return { progress: updated, usedGrace };
}
