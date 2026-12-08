import fs from 'node:fs/promises';

const envText = await fs.readFile(new URL('../.env', import.meta.url), 'utf8');
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => {
      const separator = line.indexOf('=');
      const key = line.slice(0, separator).trim();
      const value = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
      return [key, value];
    }),
);

if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
  throw new Error('Local public Supabase configuration is unavailable.');
}

const response = await fetch(`${env.VITE_SUPABASE_URL.replace(/\/$/, '')}/rest/v1/business_profile?select=singleton&limit=1`, {
  headers: {
    apikey: env.VITE_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`,
    'Accept-Profile': 'salon_v2',
  },
  signal: AbortSignal.timeout(10_000),
});
const body = await response.text();

if (!response.ok) {
  console.log(`salon_v2 API probe: unavailable (HTTP ${response.status}: ${body.slice(0, 500)})`);
  process.exitCode = 2;
} else {
  const rows = JSON.parse(body);
  console.log(`salon_v2 API probe: available (${Array.isArray(rows) ? rows.length : 0} public business profile row)`);
}
