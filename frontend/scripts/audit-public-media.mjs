import fs from 'node:fs/promises';

const envText = await fs.readFile(new URL('../.env', import.meta.url), 'utf8');
const env = Object.fromEntries(envText.split(/\r?\n/)
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#') && line.includes('='))
  .map(line => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '')];
  }));

const baseUrl = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const anonKey = env.VITE_SUPABASE_ANON_KEY;
if (!baseUrl || !anonKey) throw new Error('Local public Supabase configuration is unavailable.');

const tables = {
  public: ['hero_banners', 'homepage_promotional_banners', 'homepage_salon_spaces',
    'homepage_director_content', 'site_image_assets', 'styles_showcase', 'store_products', 'services'],
  salon_v2: ['business_profile', 'site_assets', 'hero_banners', 'promotional_banners',
    'salon_spaces', 'director_profiles', 'style_showcase_items', 'store_products',
    'store_product_images', 'services'],
};
const urlRows = [];
let failures = 0;

function collect(value, table, column) {
  if (typeof value === 'string' && value.trim()) {
    urlRows.push({ table, column, value: value.trim() });
  } else if (Array.isArray(value)) {
    for (const item of value) collect(item, table, column);
  }
}

for (const [schema, names] of Object.entries(tables)) {
  for (const table of names) {
    const response = await fetch(`${baseUrl}/rest/v1/${table}?select=*&limit=1000`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Accept-Profile': schema },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      console.log(`${schema}.${table}: unavailable (HTTP ${response.status})`);
      failures += 1;
      continue;
    }
    const rows = await response.json();
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        if (/(^|_)(image|images|photo|logo|favicon|banner|cover|avatar|media)(_|$)/i.test(column)
          && !/(public_id|asset_id|alt|type|mode|mime|width|height|size)/i.test(column)) {
          collect(value, `${schema}.${table}`, column);
        }
      }
    }
    console.log(`${schema}.${table}: ${rows.length} readable rows`);
  }
}

const references = urlRows.filter(row => !/^\{/.test(row.value));
const cloudinary = references.filter(row => /^https:\/\/res\.cloudinary\.com\/wnxreq2w\//.test(row.value));
const base64 = references.filter(row => /^data:|^[A-Za-z0-9+/]{200,}={0,2}$/.test(row.value));
const other = references.filter(row => !cloudinary.includes(row) && !base64.includes(row));
console.log(`Image references: ${references.length}; Cloudinary ${cloudinary.length}; Base64 ${base64.length}; other ${other.length}`);
for (const row of other.slice(0, 20)) console.log(`NON_CLOUDINARY ${row.table}.${row.column}: ${row.value.slice(0, 100)}`);

const legacyStorageUrls = [...new Set(other.filter(row => row.value.includes('/storage/v1/object/')).map(row => row.value))];
let legacyStorageBytes = 0;
let sizedStorageObjects = 0;
for (const url of legacyStorageUrls) {
  try {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) });
    const length = response.headers.get('content-length');
    const size = Number(length);
    if (response.ok && length !== null && Number.isFinite(size) && size >= 0) { legacyStorageBytes += size; sizedStorageObjects += 1; }
  } catch { /* A failed HEAD remains an unresolved reference. */ }
}
console.log(`Legacy Supabase Storage: ${legacyStorageUrls.length} unique public URLs; ${sizedStorageObjects} sized by HEAD; ${legacyStorageBytes} reported bytes`);

const unique = [...new Set(cloudinary.map(row => row.value))];
let ok = 0;
const broken = [];
for (let i = 0; i < unique.length; i += 6) {
  await Promise.all(unique.slice(i, i + 6).map(async url => {
    try {
      const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) });
      if (response.ok) ok += 1;
      else broken.push(`${response.status} ${url}`);
    } catch (error) {
      broken.push(`${error.name} ${url}`);
    }
  }));
}
console.log(`Cloudinary delivery: ${ok}/${unique.length} unique public URLs reachable`);
for (const item of broken.slice(0, 20)) console.log(`BROKEN ${item}`);
if (failures || base64.length || other.length || broken.length) process.exitCode = 2;
