import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createHash } from 'node:crypto';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const backupDirectory = process.argv[2]
  ? path.resolve(process.argv[2])
  : (() => { throw new Error('Pass the verified Step 3 backup directory.'); })();

const businessSlug = process.env.CLOUDINARY_BUSINESS_SLUG || 'g_spirit_salon';
const environment = process.env.CLOUDINARY_ENVIRONMENT || 'production';
const references = JSON.parse(await fs.readFile(path.join(backupDirectory, 'supabase_image_references.json'), 'utf8'));
const assets = JSON.parse(await fs.readFile(path.join(backupDirectory, 'cloudinary', 'all_assets.json'), 'utf8'));
const assetPublicIds = new Set(assets.map((asset) => asset.public_id));

function stableUuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ['8', '9', 'a', 'b'][Number.parseInt(hex[16], 16) % 4];
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

function cloudinaryPublicIdFromUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'res.cloudinary.com') return null;
    const segments = url.pathname.split('/').filter(Boolean);
    const deliveryIndex = segments.findIndex((segment) => ['upload', 'authenticated', 'private'].includes(segment));
    if (deliveryIndex < 0) return null;
    let assetSegments = segments.slice(deliveryIndex + 1);
    const versionIndex = assetSegments.findIndex((segment) => /^v\d+$/.test(segment));
    if (versionIndex >= 0) assetSegments = assetSegments.slice(versionIndex + 1);
    if (!assetSegments.length) return null;
    const last = assetSegments.at(-1).replace(/\.[a-z0-9]+$/i, '');
    return [...assetSegments.slice(0, -1), last].join('/');
  } catch {
    return null;
  }
}

function targetFor(reference) {
  const id = reference.record_id;
  if (reference.table === 'hero_banners' && reference.column === 'image_url') return { table: 'hero_banners', recordId: id, role: 'desktop' };
  if (reference.table === 'homepage_director_content' && reference.column === 'photo_url') return { table: 'director_profiles', recordId: stableUuid('homepage_director_content:singleton'), role: 'profile' };
  if (reference.table === 'homepage_promotional_banners' && reference.column === 'image_url') return { table: 'promotional_banners', recordId: id, role: 'image' };
  if (reference.table === 'homepage_salon_spaces' && reference.column === 'image_url') return { table: 'salon_spaces', recordId: id, role: 'cover' };
  if (reference.table === 'inventory_items' && reference.column === 'image') return { table: 'inventory_items', recordId: id, role: 'item' };
  if (reference.table === 'services' && reference.column === 'photo_url') return { table: 'services', recordId: stableUuid(`services:${id}`), role: 'cover', legacyId: id };
  if (reference.table === 'staff_members' && reference.column === 'photo') return { table: 'staff_members', recordId: id, role: 'profile' };
  if (reference.table === 'store_products' && reference.column === 'image') return { table: 'store_products', recordId: id, role: 'primary' };
  if (reference.table === 'store_products' && reference.column === 'images' && reference.index === 0) return { skip: 'duplicates_primary_product_image' };
  if (reference.table === 'store_order_items' && reference.column === 'product_image') return { skip: 'historical_snapshot_reference' };
  if (reference.table === 'styles_showcase' && reference.column === 'before_image') return { table: 'style_showcase_items', recordId: id, role: 'before' };
  if (reference.table === 'styles_showcase' && reference.column === 'after_image') return { table: 'style_showcase_items', recordId: id, role: 'after' };
  if (reference.table === 'styles_showcase' && reference.column === 'video_url') return { skip: 'external_video_url' };
  return { manualReview: 'no_mapping_rule' };
}

const planned = [];
const skipped = [];
const manualReview = [];

for (const reference of references) {
  const target = targetFor(reference);
  if (target.skip) {
    skipped.push({ ...reference, reason: target.skip });
    continue;
  }
  if (target.manualReview) {
    manualReview.push({ ...reference, reason: target.manualReview });
    continue;
  }
  const sourcePublicId = cloudinaryPublicIdFromUrl(reference.url);
  const sourceType = sourcePublicId && assetPublicIds.has(sourcePublicId)
    ? 'existing_cloudinary_asset'
    : new URL(reference.url).hostname.endsWith('.supabase.co')
      ? 'supabase_storage_url'
      : sourcePublicId
        ? 'unresolved_cloudinary_url'
        : 'external_image_url';
  const sourceHash = createHash('sha256').update(reference.url).digest('hex').slice(0, 10);
  const basename = `${target.recordId}_${target.role}_${sourceHash}`;
  const folder = `${businessSlug}/${environment}/${target.table}/${target.recordId}/${target.role}`;
  planned.push({
    source_table: reference.table,
    source_record_id: reference.record_id,
    source_column: reference.column,
    source_url: reference.url,
    source_type: sourceType,
    source_public_id: sourcePublicId,
    target_table: target.table,
    target_record_id: target.recordId,
    target_role: target.role,
    target_folder: folder,
    target_public_id: `${folder}/${basename}`,
    legacy_id: target.legacyId ?? null,
  });
}

const duplicateTargets = Object.entries(Object.groupBy(planned, (item) => item.target_public_id))
  .filter(([, items]) => items.length > 1)
  .map(([target_public_id, items]) => ({ target_public_id, count: items.length }));

const plan = {
  generated_at: new Date().toISOString(),
  source_backup_directory: backupDirectory,
  business_slug: businessSlug,
  environment,
  planned_asset_copies: planned.length,
  skipped_references: skipped.length,
  manual_review_references: manualReview.length,
  duplicate_target_public_ids: duplicateTargets,
  source_type_counts: Object.fromEntries(Object.entries(Object.groupBy(planned, (item) => item.source_type)).map(([key, items]) => [key, items.length])),
  planned,
  skipped,
  manual_review: manualReview,
};

const outputPath = path.join(backupDirectory, 'media_migration_plan.json');
await fs.writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  output_file: outputPath,
  planned_asset_copies: plan.planned_asset_copies,
  skipped_references: plan.skipped_references,
  manual_review_references: plan.manual_review_references,
  duplicate_target_public_ids: plan.duplicate_target_public_ids.length,
  source_type_counts: plan.source_type_counts,
}, null, 2));
