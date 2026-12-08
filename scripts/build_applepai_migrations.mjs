import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const migrationDir = new URL('supabase/migrations/', root);
const oldCloud = 'wnxreq2w';
const applePaiCloud = 'vqe277lt';

// These scripts load G-Spirit records, restore its media, or expose a dormant schema.
const excluded = new Set([
  '20261027_real_gspirit_branches_and_staff.sql',
  '20261029_seed_default_styles_showcase.sql',
  '20261114_restore_homepage_cloudinary_content.sql',
  '20261123_step3_gspirit_data_seed.sql',
  '20261127_step3_expose_salon_v2_api.sql',
  '20261128_restore_public_site_assets.sql',
]);

function prepare(name, sql) {
  if (name === '20261026_customer_registration_sync.sql') {
    // The live-data backfill must skip an empty Auth project. Runtime checks stay intact.
    sql = sql.replace('  target_shop := public.resolve_public_catalog_shop_id();',
      '  if not exists (select 1 from auth.users) then return; end if;\n  target_shop := public.resolve_public_catalog_shop_id();');
  }
  if (name === '20261025_homepage_content_management.sql') {
    sql = sql.replace(/-- Seed[^\n]*\ninsert into public\.homepage_director_content[\s\S]*?on conflict \(singleton\) do nothing;/i, '');
    sql = sql.replace(/-- Seed[^\n]*\ndo \$\$[\s\S]*?end \$\$;/gi, '');
    sql = sql.replace(/^(\s*(?:photo_url|director_name|experience_label|bio) text not null default )'[^']*'/gmi, "$1''");
    sql = sql.replace(/^(\s*(?:whatsapp_url|instagram_url|facebook_url|youtube_url|stat_\w+_value) text) default '[^']*'/gmi, '$1');
  }
  if (name === '20261115_site_image_assets.sql') {
    sql = sql.slice(0, sql.indexOf('insert into public.site_image_assets'));
  }
  if (name === '20261116_homepage_reset_templates.sql') {
    sql = sql.slice(0, sql.indexOf('insert into public.homepage_reset_templates'));
  }
  if (name === '20261125_step3_legacy_change_capture.sql') {
    // The backup export expects the queue table. This project does not mirror legacy rows.
    sql = sql.slice(0, sql.indexOf('create or replace function salon_v2.capture_legacy_public_change'));
  }
  if (name === '20261222_financial_year_retention.sql') {
    // Keep the backup and receipt functions without scheduling deletion or attaching a capture trigger.
    sql = sql.slice(0, sql.indexOf('-- Supabase Cron'));
    sql = sql.replace(/-- Retention deletes[\s\S]*?(?=-- One archive)/, '');
  }
  sql = sql.replaceAll(`res[.]cloudinary[.]com/${oldCloud}/`, `res[.]cloudinary[.]com/${applePaiCloud}/`);
  if (sql.includes(oldCloud)) throw new Error(`G-Spirit Cloudinary reference remains in ${name}`);
  // The generated bundle runs as one transaction. Indented PL/pgSQL blocks are kept.
  return sql.replace(/^(?:begin|commit);\s*$/gmi, '').trim();
}

export async function applePaiMigrations() {
  const migrations = new Map();
  for (const name of (await readdir(migrationDir)).sort()) {
    if (!name.endsWith('.sql') || excluded.has(name)) continue;
    migrations.set(name, prepare(name, await readFile(new URL(name, migrationDir), 'utf8')));
  }
  return migrations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const migrations = await applePaiMigrations();
  process.stdout.write(`begin;\n${[...migrations].map(([name, sql]) => `\n-- ${name}\n${sql}`).join('\n')}\ncommit;\n`);
}
