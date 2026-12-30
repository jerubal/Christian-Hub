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
  const purgeResult = await runPurge(supabaseUrl, serviceKey);
  console.log(JSON.stringify({ mode: 'live', purge: purgeResult }, null, 2));
}

main().catch((err) => {
  console.error('[housekeeping] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
