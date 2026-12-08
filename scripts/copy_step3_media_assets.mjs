import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import dotenv from '../frontend/node_modules/dotenv/lib/main.js';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
dotenv.config({ path: path.join(repositoryRoot, 'backend', '.env') });

const planPath = process.argv[2] ? path.resolve(process.argv[2]) : null;
const apply = process.argv.includes('--apply');
if (!planPath) throw new Error('Pass media_migration_plan.json as the first argument.');

for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

const plan = JSON.parse(await fs.readFile(planPath, 'utf8'));
if (plan.manual_review_references !== 0) throw new Error('Migration plan still has manual-review references.');
if ((plan.duplicate_target_public_ids ?? []).length !== 0) throw new Error('Migration plan contains duplicate target public IDs.');
if (!Array.isArray(plan.planned) || plan.planned.length !== plan.planned_asset_copies) throw new Error('Migration plan counts are inconsistent.');

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const basicAuth = Buffer.from(`${process.env.CLOUDINARY_API_KEY}:${process.env.CLOUDINARY_API_SECRET}`).toString('base64');
const resultPath = path.join(path.dirname(planPath), 'media_copy_results.json');
let results = [];
try { results = JSON.parse(await fs.readFile(resultPath, 'utf8')); } catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const completed = new Map(results.filter((item) => item.status === 'copied' || item.status === 'already_exists').map((item) => [item.target_public_id, item]));

async function persist() {
  const temporaryPath = `${resultPath}.tmp`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  await fs.rename(temporaryPath, resultPath);
}

async function findTarget(publicId) {
  const url = new URL(`https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload`);
  url.searchParams.set('public_ids[]', publicId);
  const response = await fetch(url, { headers: { Authorization: `Basic ${basicAuth}` } });
  if (!response.ok) throw new Error(`Cloudinary target preflight failed (${response.status}): ${await response.text()}`);
  const payload = await response.json();
  return payload.resources?.[0] ?? null;
}

async function copyAsset(item) {
  const existing = await findTarget(item.target_public_id);
  if (existing) return { status: 'already_exists', secure_url: existing.secure_url, asset_id: existing.asset_id, bytes: existing.bytes };

  const slash = item.target_public_id.lastIndexOf('/');
  const folder = item.target_public_id.slice(0, slash);
  const basename = item.target_public_id.slice(slash + 1);
  const body = new FormData();
  body.set('file', item.source_url);
  body.set('folder', folder);
  body.set('public_id', basename);
  body.set('resource_type', 'image');
  body.set('overwrite', 'false');
  body.set('unique_filename', 'false');
  body.set('use_filename', 'false');

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basicAuth}` },
    body,
  });
  if (!response.ok) throw new Error(`Copy failed for ${item.target_public_id} (${response.status}): ${await response.text()}`);
  const payload = await response.json();
  if (payload.public_id !== item.target_public_id || typeof payload.secure_url !== 'string') {
    throw new Error(`Cloudinary returned an unexpected target for ${item.target_public_id}`);
  }
  return { status: 'copied', secure_url: payload.secure_url, asset_id: payload.asset_id, bytes: payload.bytes, width: payload.width, height: payload.height, format: payload.format };
}

if (!apply) {
  console.log(JSON.stringify({
    mode: 'dry-run',
    plan_file: planPath,
    target_cloud: cloudName,
    planned_asset_copies: plan.planned.length,
    already_recorded_complete: completed.size,
    pending: plan.planned.length - completed.size,
    destructive_actions: 0,
  }, null, 2));
  process.exit(0);
}

for (const [index, item] of plan.planned.entries()) {
  if (completed.has(item.target_public_id)) continue;
  let result;
  try {
    const copied = await copyAsset(item);
    result = { ...item, ...copied, completed_at: new Date().toISOString() };
    completed.set(item.target_public_id, result);
    console.log(`[${index + 1}/${plan.planned.length}] ${copied.status}: ${item.target_public_id}`);
  } catch (error) {
    result = { ...item, status: 'failed', error: error instanceof Error ? error.message : String(error), completed_at: new Date().toISOString() };
    console.error(`[${index + 1}/${plan.planned.length}] failed: ${item.target_public_id}`);
  }
  results = results.filter((candidate) => candidate.target_public_id !== item.target_public_id);
  results.push(result);
  await persist();
}

const verificationFailures = [];
for (const item of plan.planned) {
  const target = await findTarget(item.target_public_id);
  if (!target) verificationFailures.push({ target_public_id: item.target_public_id, reason: 'not_found_after_copy' });
}

await fs.writeFile(path.join(path.dirname(planPath), 'media_copy_verification.json'), `${JSON.stringify({
  verified_at: new Date().toISOString(),
  expected: plan.planned.length,
  found: plan.planned.length - verificationFailures.length,
  failures: verificationFailures,
}, null, 2)}\n`, 'utf8');

console.log(JSON.stringify({
  mode: 'apply-complete',
  expected: plan.planned.length,
  copied_or_already_existing: completed.size,
  verification_failures: verificationFailures.length,
  result_file: resultPath,
  destructive_actions: 0,
}, null, 2));
if (verificationFailures.length) process.exitCode = 1;
