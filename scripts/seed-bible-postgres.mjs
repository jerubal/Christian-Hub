import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIBLE_DIR = join(__dirname, '..', 'apps', 'web', 'public', 'bible');

async function seedTranslation(fileName, dryRun, supabaseUrl, serviceKey) {
  const raw = JSON.parse(await readFile(join(BIBLE_DIR, fileName), 'utf8'));
  const rows = [];

  for (const [book, chapters] of Object.entries(raw.books)) {
    for (const [chapterStr, verses] of Object.entries(chapters)) {
      const chapter = Number(chapterStr);
      for (let i = 0; i < verses.length; i += 1) {
        const text = verses[i];
        if (!text) continue;
        const verse = i + 1;
        rows.push({
          translation_code: raw.translation,
          osis_id: `${book}.${chapter}.${verse}`,
          book,
          chapter,
          verse,
          text,
        });
      }
    }
  }

  console.log(`[seed-bible] ${raw.translation}: prepared ${rows.length} rows`);
  if (dryRun) return rows.length;

  const batchSize = 500;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const res = await fetch(
      `${supabaseUrl.replace(/\/$/, '')}/rest/v1/bible_verses?on_conflict=translation_code,osis_id`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(chunk),
      }
    );
    if (!res.ok) {
      throw new Error(`Batch ${i} failed (${res.status}): ${await res.text()}`);
    }
    if ((i / batchSize) % 20 === 0) {
      console.log(`  uploaded ${Math.min(i + batchSize, rows.length)}/${rows.length}`);
    }
  }
  return rows.length;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const supabaseUrl = process.env.SUPABASE_URL ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!dryRun && (!supabaseUrl || !serviceKey)) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required unless --dry-run is passed');
  }
  const webCount = await seedTranslation('web-v1.json', dryRun, supabaseUrl, serviceKey);
  const kjvCount = await seedTranslation('kjv-v1.json', dryRun, supabaseUrl, serviceKey);
  console.log(`[seed-bible] done (${dryRun ? 'dry-run' : 'live'}): total=${webCount + kjvCount}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
