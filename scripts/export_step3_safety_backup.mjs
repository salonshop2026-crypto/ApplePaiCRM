import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createHash } from 'node:crypto';
import dotenv from '../frontend/node_modules/dotenv/lib/main.js';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
dotenv.config({ path: path.join(repositoryRoot, 'backend', '.env') });
dotenv.config({ path: path.join(repositoryRoot, 'frontend', '.env'), override: false });

const required = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
];

for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

const supabaseUrl = process.env.VITE_SUPABASE_URL;
if (!supabaseUrl) throw new Error('Missing VITE_SUPABASE_URL');

const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const outputDirectory = path.join(repositoryRoot, 'step3_safety_backups', timestamp);
const supabaseDirectory = path.join(outputDirectory, 'supabase');
const cloudinaryDirectory = path.join(outputDirectory, 'cloudinary');
await fs.mkdir(supabaseDirectory, { recursive: true });
await fs.mkdir(cloudinaryDirectory, { recursive: true });

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

async function writeJson(filePath, value) {
  const body = json(value);
  await fs.writeFile(filePath, body, 'utf8');
  return { file: path.relative(outputDirectory, filePath).replaceAll('\\', '/'), bytes: Buffer.byteLength(body), sha256: sha256(body) };
}

const supabaseHeaders = {
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
};

const openApiResponse = await fetch(`${supabaseUrl}/rest/v1/`, { headers: supabaseHeaders });
if (!openApiResponse.ok) throw new Error(`Supabase OpenAPI export failed: ${openApiResponse.status}`);
const openApiText = await openApiResponse.text();
const openApi = JSON.parse(openApiText);
const openApiFile = path.join(supabaseDirectory, 'openapi.json');
await fs.writeFile(openApiFile, `${openApiText}\n`, 'utf8');

const tableNames = Object.keys(openApi.definitions ?? {}).sort();
const supabaseTables = [];
const manifestFiles = [{ file: 'supabase/openapi.json', bytes: Buffer.byteLength(openApiText) + 1, sha256: sha256(`${openApiText}\n`) }];

for (const tableName of tableNames) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${encodeURIComponent(tableName)}?select=*`, {
      headers: { ...supabaseHeaders, Range: `${offset}-${offset + pageSize - 1}` },
    });
    if (!response.ok) throw new Error(`Supabase export failed for ${tableName}: ${response.status} ${await response.text()}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  const file = await writeJson(path.join(supabaseDirectory, `${tableName}.json`), rows);
  manifestFiles.push(file);
  supabaseTables.push({ table: tableName, row_count: rows.length, file: file.file });
}

const authUsers = [];
for (let page = 1; ; page += 1) {
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: supabaseHeaders });
  if (!response.ok) throw new Error(`Supabase Auth export failed: ${response.status} ${await response.text()}`);
  const payload = await response.json();
  const users = payload.users ?? [];
  authUsers.push(...users);
  if (users.length < 1000) break;
}
manifestFiles.push(await writeJson(path.join(supabaseDirectory, 'auth_users.json'), authUsers));

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const basicAuth = Buffer.from(`${process.env.CLOUDINARY_API_KEY}:${process.env.CLOUDINARY_API_SECRET}`).toString('base64');
const cloudinaryAssets = [];

for (const resourceType of ['image', 'video', 'raw']) {
  for (const deliveryType of ['upload', 'authenticated', 'private']) {
    let nextCursor;
    do {
      const url = new URL(`https://api.cloudinary.com/v1_1/${cloudName}/resources/${resourceType}/${deliveryType}`);
      url.searchParams.set('max_results', '500');
      url.searchParams.set('context', 'true');
      url.searchParams.set('tags', 'true');
      if (nextCursor) url.searchParams.set('next_cursor', nextCursor);
      const response = await fetch(url, { headers: { Authorization: `Basic ${basicAuth}` } });
      if (!response.ok) throw new Error(`Cloudinary ${resourceType}/${deliveryType} export failed: ${response.status} ${await response.text()}`);
      const payload = await response.json();
      cloudinaryAssets.push(...(payload.resources ?? []));
      nextCursor = payload.next_cursor;
    } while (nextCursor);
  }
}

cloudinaryAssets.sort((a, b) => String(a.public_id).localeCompare(String(b.public_id)));
manifestFiles.push(await writeJson(path.join(cloudinaryDirectory, 'all_assets.json'), cloudinaryAssets));

const folders = [...new Set(cloudinaryAssets.map((asset) => {
  const publicId = String(asset.public_id ?? '');
  const lastSlash = publicId.lastIndexOf('/');
  return lastSlash >= 0 ? publicId.slice(0, lastSlash) : '(root)';
}))].sort();
manifestFiles.push(await writeJson(path.join(cloudinaryDirectory, 'derived_folders.json'), folders));

const imageReferences = [];
for (const table of supabaseTables) {
  const rows = JSON.parse(await fs.readFile(path.join(outputDirectory, table.file), 'utf8'));
  for (const row of rows) {
    for (const [column, value] of Object.entries(row)) {
      if (value && typeof value === 'string' && /(?:image|photo|logo|document|doc|video).*url|(?:image|photo)$/i.test(column)) {
        imageReferences.push({ table: table.table, record_id: row.id ?? null, column, url: value });
      } else if (Array.isArray(value) && /images|image_urls/i.test(column)) {
        value.forEach((url, index) => {
          if (typeof url === 'string' && url) imageReferences.push({ table: table.table, record_id: row.id ?? null, column, index, url });
        });
      }
    }
  }
}
manifestFiles.push(await writeJson(path.join(outputDirectory, 'supabase_image_references.json'), imageReferences));

const cloudinaryUrls = new Set(cloudinaryAssets.flatMap((asset) => [asset.secure_url, asset.url]).filter(Boolean));
const referenceAudit = {
  total_supabase_media_references: imageReferences.length,
  cloudinary_asset_count: cloudinaryAssets.length,
  references_matching_exported_cloudinary_url: imageReferences.filter((ref) => cloudinaryUrls.has(ref.url)).length,
  references_not_matching_exported_cloudinary_url: imageReferences.filter((ref) => !cloudinaryUrls.has(ref.url)),
};
manifestFiles.push(await writeJson(path.join(outputDirectory, 'reference_audit.json'), referenceAudit));

const manifest = {
  created_at: new Date().toISOString(),
  purpose: 'Read-only Step 3 pre-migration safety backup',
  supabase_url_host: new URL(supabaseUrl).host,
  supabase_table_count: supabaseTables.length,
  supabase_tables: supabaseTables,
  supabase_auth_user_count: authUsers.length,
  cloudinary_cloud_name: cloudName,
  cloudinary_asset_count: cloudinaryAssets.length,
  cloudinary_asset_counts_by_resource_type: Object.fromEntries(
    ['image', 'video', 'raw'].map((resourceType) => [resourceType, cloudinaryAssets.filter((asset) => asset.resource_type === resourceType).length]),
  ),
  cloudinary_derived_folder_count: folders.length,
  supabase_media_reference_count: imageReferences.length,
  files: manifestFiles,
};
await writeJson(path.join(outputDirectory, 'manifest.json'), manifest);

console.log(JSON.stringify({
  output_directory: outputDirectory,
  supabase_table_count: manifest.supabase_table_count,
  supabase_row_count: supabaseTables.reduce((sum, item) => sum + item.row_count, 0),
  supabase_auth_user_count: manifest.supabase_auth_user_count,
  cloudinary_asset_count: manifest.cloudinary_asset_count,
  cloudinary_asset_counts_by_resource_type: manifest.cloudinary_asset_counts_by_resource_type,
  cloudinary_derived_folder_count: manifest.cloudinary_derived_folder_count,
  supabase_media_reference_count: manifest.supabase_media_reference_count,
  unmatched_media_reference_count: referenceAudit.references_not_matching_exported_cloudinary_url.length,
}, null, 2));
