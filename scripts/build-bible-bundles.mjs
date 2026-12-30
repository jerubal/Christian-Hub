import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'apps', 'web', 'public', 'bible');

const BOOK_DEFS = [
  ['GEN', 'Genesis', 'genesis'],
  ['EXO', 'Exodus', 'exodus'],
  ['LEV', 'Leviticus', 'leviticus'],
  ['NUM', 'Numbers', 'numbers'],
  ['DEU', 'Deuteronomy', 'deuteronomy'],
  ['JOS', 'Joshua', 'joshua'],
  ['JDG', 'Judges', 'judges'],
  ['RUT', 'Ruth', 'ruth'],
  ['1SA', '1 Samuel', '1samuel'],
  ['2SA', '2 Samuel', '2samuel'],
  ['1KI', '1 Kings', '1kings'],
  ['2KI', '2 Kings', '2kings'],
  ['1CH', '1 Chronicles', '1chronicles'],
  ['2CH', '2 Chronicles', '2chronicles'],
  ['EZR', 'Ezra', 'ezra'],
  ['NEH', 'Nehemiah', 'nehemiah'],
  ['EST', 'Esther', 'esther'],
  ['JOB', 'Job', 'job'],
  ['PSA', 'Psalms', 'psalms'],
  ['PRO', 'Proverbs', 'proverbs'],
  ['ECC', 'Ecclesiastes', 'ecclesiastes'],
  ['SNG', 'Song of Solomon', 'songofsolomon'],
  ['ISA', 'Isaiah', 'isaiah'],
  ['JER', 'Jeremiah', 'jeremiah'],
  ['LAM', 'Lamentations', 'lamentations'],
  ['EZK', 'Ezekiel', 'ezekiel'],
  ['DAN', 'Daniel', 'daniel'],
  ['HOS', 'Hosea', 'hosea'],
  ['JOL', 'Joel', 'joel'],
  ['AMO', 'Amos', 'amos'],
  ['OBA', 'Obadiah', 'obadiah'],
  ['JON', 'Jonah', 'jonah'],
  ['MIC', 'Micah', 'micah'],
  ['NAM', 'Nahum', 'nahum'],
  ['HAB', 'Habakkuk', 'habakkuk'],
  ['ZEP', 'Zephaniah', 'zephaniah'],
  ['HAG', 'Haggai', 'haggai'],
  ['ZEC', 'Zechariah', 'zechariah'],
  ['MAL', 'Malachi', 'malachi'],
  ['MAT', 'Matthew', 'matthew'],
  ['MRK', 'Mark', 'mark'],
  ['LUK', 'Luke', 'luke'],
  ['JHN', 'John', 'john'],
  ['ACT', 'Acts', 'acts'],
  ['ROM', 'Romans', 'romans'],
  ['1CO', '1 Corinthians', '1corinthians'],
  ['2CO', '2 Corinthians', '2corinthians'],
  ['GAL', 'Galatians', 'galatians'],
  ['EPH', 'Ephesians', 'ephesians'],
  ['PHP', 'Philippians', 'philippians'],
  ['COL', 'Colossians', 'colossians'],
  ['1TH', '1 Thessalonians', '1thessalonians'],
  ['2TH', '2 Thessalonians', '2thessalonians'],
  ['1TI', '1 Timothy', '1timothy'],
  ['2TI', '2 Timothy', '2timothy'],
  ['TIT', 'Titus', 'titus'],
  ['PHM', 'Philemon', 'philemon'],
  ['HEB', 'Hebrews', 'hebrews'],
  ['JAS', 'James', 'james'],
  ['1PE', '1 Peter', '1peter'],
  ['2PE', '2 Peter', '2peter'],
  ['1JN', '1 John', '1john'],
  ['2JN', '2 John', '2john'],
  ['3JN', '3 John', '3john'],
  ['JUD', 'Jude', 'jude'],
  ['REV', 'Revelation', 'revelation'],
];

const KJV_ALIASES = new Map([
  ['song of songs', 'SNG'],
  ['song of solomon', 'SNG'],
  ['canticles', 'SNG'],
  ['i samuel', '1SA'],
  ['ii samuel', '2SA'],
  ['i kings', '1KI'],
  ['ii kings', '2KI'],
  ['i chronicles', '1CH'],
  ['ii chronicles', '2CH'],
  ['i corinthians', '1CO'],
  ['ii corinthians', '2CO'],
  ['i thessalonians', '1TH'],
  ['ii thessalonians', '2TH'],
  ['i timothy', '1TI'],
  ['ii timothy', '2TI'],
  ['i peter', '1PE'],
  ['ii peter', '2PE'],
  ['i john', '1JN'],
  ['ii john', '2JN'],
  ['iii john', '3JN'],
  ['psalm', 'PSA'],
  ['revelation of john', 'REV'],
]);

for (const [osis, display] of BOOK_DEFS) {
  KJV_ALIASES.set(display.toLowerCase(), osis);
}

function normalizeSpace(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function countVerses(books) {
  let count = 0;
  for (const chMap of Object.values(books)) {
    for (const arr of Object.values(chMap)) {
      count += arr.filter(Boolean).length;
    }
  }
  return count;
}

async function fetchJsonWithRetry(url, label, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt === retries) throw err;
      console.log(`  Retry ${attempt}/${retries} for ${label}: ${err instanceof Error ? err.message : err}`);
    }
  }
}

async function buildKjv() {
  console.log('Fetching public-domain KJV...');
  const url = 'https://raw.githubusercontent.com/scrollmapper/bible_databases/master/formats/json/KJV.json';
  const raw = await fetchJsonWithRetry(url, 'KJV.json');
  console.log('  Downloaded KJV.json, normalizing...');

  const books = {};
  for (const book of raw.books) {
    const key = String(book.name ?? '').toLowerCase().trim();
    const osis = KJV_ALIASES.get(key);
    if (!osis) {
      throw new Error(`Unmapped KJV book name: "${book.name}"`);
    }
    const chMap = {};
    for (const ch of book.chapters) {
      const chNum = String(ch.chapter);
      const sorted = [...ch.verses].sort((a, b) => a.verse - b.verse);
      const verses = [];
      for (const v of sorted) {
        verses[v.verse - 1] = normalizeSpace(String(v.text ?? ''));
      }
      chMap[chNum] = verses;
    }
    books[osis] = chMap;
  }

  const total = countVerses(books);
  const bookCount = Object.keys(books).length;
  if (bookCount !== 66 || total < 31000) {
    throw new Error(`KJV integrity check failed: books=${bookCount}, verses=${total}`);
  }

  return {
    translation: 'KJV',
    name: 'King James Version',
    version: '1.0.0',
    license: 'public_domain',
    source: 'scrollmapper/bible_databases (public domain KJV)',
    books,
  };
}

async function fetchWebBook(osis, slug) {
  const url = `https://raw.githubusercontent.com/TehShrike/world-english-bible/master/json/${slug}.json`;
  const entries = await fetchJsonWithRetry(url, `WEB/${slug}.json`);

  const chMap = {};
  for (const item of entries) {
    if (
      (item.type === 'paragraph text' || item.type === 'line text') &&
      item.chapterNumber &&
      item.verseNumber &&
      typeof item.value === 'string'
    ) {
      const chKey = String(item.chapterNumber);
      if (!chMap[chKey]) chMap[chKey] = [];
      const idx = item.verseNumber - 1;
      const chunk = normalizeSpace(item.value);
      if (!chunk) continue;
      chMap[chKey][idx] = chMap[chKey][idx] ? `${chMap[chKey][idx]} ${chunk}` : chunk;
    }
  }
  return [osis, chMap];
}

async function buildWeb() {
  console.log('Fetching public-domain WEB (66 books)...');
  const books = {};
  const batchSize = 4;
  for (let i = 0; i < BOOK_DEFS.length; i += batchSize) {
    const slice = BOOK_DEFS.slice(i, i + batchSize);
    const results = await Promise.all(slice.map(([osis, , slug]) => fetchWebBook(osis, slug)));
    for (const [osis, chMap] of results) {
      books[osis] = chMap;
    }
    console.log(`  WEB progress: ${Math.min(i + batchSize, BOOK_DEFS.length)}/${BOOK_DEFS.length} books`);
  }

  const total = countVerses(books);
  const bookCount = Object.keys(books).length;
  if (bookCount !== 66 || total < 31000) {
    throw new Error(`WEB integrity check failed: books=${bookCount}, verses=${total}`);
  }

  return {
    translation: 'WEB',
    name: 'World English Bible',
    version: '1.0.0',
    license: 'public_domain',
    source: 'TehShrike/world-english-bible (public domain WEB / eBible.org)',
    books,
  };
}

function spotCheck(bundle) {
  const checks = [
    ['GEN', '1', 1],
    ['PSA', '23', 1],
    ['JHN', '3', 16],
    ['PHP', '4', 6],
    ['REV', '22', 21],
  ];
  console.log(`\n[${bundle.translation}] books=${Object.keys(bundle.books).length} verses=${countVerses(bundle.books)}`);
  for (const [b, c, v] of checks) {
    const text = bundle.books[b]?.[c]?.[v - 1];
    if (!text) throw new Error(`Missing spot-check verse ${bundle.translation} ${b}.${c}.${v}`);
    console.log(`  ${b}.${c}.${v}: ${text}`);
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const [kjv, web] = await Promise.all([buildKjv(), buildWeb()]);
  spotCheck(kjv);
  spotCheck(web);

  await Promise.all([
    writeFile(join(OUT_DIR, 'kjv-v1.json'), JSON.stringify(kjv), 'utf8'),
    writeFile(join(OUT_DIR, 'web-v1.json'), JSON.stringify(web), 'utf8'),
  ]);
  console.log('\nWrote apps/web/public/bible/kjv-v1.json and web-v1.json cleanly.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
