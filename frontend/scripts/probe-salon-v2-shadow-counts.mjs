import fs from 'node:fs/promises';

const envText = await fs.readFile(new URL('../.env', import.meta.url), 'utf8');
const env = Object.fromEntries(
  envText.split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => {
      const separator = line.indexOf('=');
      return [
        line.slice(0, separator).trim(),
        line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, ''),
      ];
    }),
);

const baseUrl = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const anonKey = env.VITE_SUPABASE_ANON_KEY;
if (!baseUrl || !anonKey) throw new Error('Local public Supabase configuration is unavailable.');

const pairs = [
  ['shops', 'branches'],
  ['services', 'services'],
  ['hero_banners', 'hero_banners'],
  ['homepage_promotional_banners', 'promotional_banners'],
  ['homepage_salon_spaces', 'salon_spaces'],
  ['homepage_director_content', 'director_profiles'],
  ['styles_showcase', 'style_showcase_items'],
  ['store_products', 'store_products'],
];

async function count(table, schema) {
  const response = await fetch(`${baseUrl}/rest/v1/${table}?select=*`, {
    method: 'HEAD',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Prefer: 'count=exact',
      'Accept-Profile': schema,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${schema}.${table}: HTTP ${response.status} ${await response.text()}`);
  const range = response.headers.get('content-range') || '';
  const value = Number(range.split('/')[1]);
  if (!Number.isFinite(value)) throw new Error(`${schema}.${table}: count missing (${range})`);
  return value;
}

let matches = true;
for (const [legacyTable, targetTable] of pairs) {
  const [legacyCount, targetCount] = await Promise.all([
    count(legacyTable, 'public'),
    count(targetTable, 'salon_v2'),
  ]);
  const pairMatches = legacyCount === targetCount;
  matches &&= pairMatches;
  console.log(`${pairMatches ? 'OK' : 'MISMATCH'} public.${legacyTable}=${legacyCount} salon_v2.${targetTable}=${targetCount}`);
}

if (!matches) {
  console.error('salon_v2 shadow-count gate failed. Cutover must remain disabled.');
  process.exitCode = 2;
} else {
  console.log('salon_v2 shadow-count gate passed.');
}
