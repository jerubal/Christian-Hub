import { buildBatchedPrayerNotification, shouldDispatchDailyReminder } from './scheduler.js';

async function runPurge(supabaseUrl: string, serviceKey: string) {
  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/purge_expired_deletions`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) {
    throw new Error(`purge_expired_deletions failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

async function countDueReminderCandidates(supabaseUrl: string, serviceKey: string): Promise<number> {
  try {
    const url = new URL(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/user_preferences`);
    url.searchParams.set('select', 'user_id,timezone,daily_reminder_time');
    url.searchParams.set('daily_reminder_time', 'not.is.null');
    url.searchParams.set('limit', '500');
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!res.ok) return 0;
    const rows = (await res.json()) as Array<{ user_id: string; timezone: string; daily_reminder_time: string }>;
    const now = new Date();
    return rows.filter((r) =>
      shouldDispatchDailyReminder({
        timeZone: r.timezone || 'UTC',
        reminderHHMM: String(r.daily_reminder_time).slice(0, 5),
        quietStart: '22:00',
        quietEnd: '06:30',
        now,
      })
    ).length;
  } catch {
    return 0;
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    const sampleReminder = shouldDispatchDailyReminder({
      timeZone: 'Africa/Addis_Ababa',
      reminderHHMM: '07:00',
      quietStart: '22:00',
      quietEnd: '06:30',
      now: new Date('2026-12-30T04:05:00Z'), // 07:05 EAT
    });
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          purge_simulated: { purged_users: 0, purged_invites: 0 },
          sample_reminder_due: sampleReminder,
          sample_batched_prayer: buildBatchedPrayerNotification(4),
          push_transport_note: 'Configure VAPID_PRIVATE_KEY + web-push transport to dispatch encrypted Web Push payloads.',
        },
        null,
        2
      )
    );
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  }
  const [purgeResult, dueReminders] = await Promise.all([
    runPurge(supabaseUrl, serviceKey),
    countDueReminderCandidates(supabaseUrl, serviceKey),
  ]);
  console.log(
    JSON.stringify(
      {
        mode: 'live',
        purge: purgeResult,
        due_reminder_candidates: dueReminders,
        push_dispatched: 0,
        note: 'Web Push HTTP encryption requires VAPID_PRIVATE_KEY + web-push transport.',
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[housekeeping] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
