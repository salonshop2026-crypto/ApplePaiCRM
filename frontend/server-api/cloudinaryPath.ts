import { randomUUID } from 'node:crypto';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

export const cloudinaryAssetRoles = {
  business_profile: ['logo', 'favicon'],
  site_assets: ['image'],
  branches: ['cover'],
  user_profiles: ['profile'],
  staff_members: ['profile'],
  customers: ['profile'],
  private_documents: ['aadhaar', 'pan', 'passport', 'driving_license', 'tax_registration', 'business_license', 'other'],
  services: ['cover'],
  expense_receipts: ['receipt'],
  hero_banners: ['desktop', 'mobile'],
  promotional_banners: ['image'],
  salon_spaces: ['cover'],
  director_profiles: ['profile'],
  style_showcase_items: ['primary', 'before', 'after'],
  notifications: ['notification'],
  inventory_items: ['item'],
  purchase_orders: ['invoice'],
  purchase_payments: ['receipt'],
  appointment_payments: ['receipt'],
  store_products: ['primary'],
  store_product_images: ['gallery'],
  store_order_payments: ['receipt'],
} as const;

export type CloudinaryTableName = keyof typeof cloudinaryAssetRoles;

export interface StructuredCloudinaryTarget {
  tableName: string;
  recordId: string;
  assetRole: string;
}

export interface BuiltCloudinaryTarget {
  folder: string;
  publicId: string;
  tableName: CloudinaryTableName;
  recordId: string;
  assetRole: string;
}

function trustedBusinessSlug(): string {
  const value = (process.env.CLOUDINARY_BUSINESS_SLUG || '').trim();
  if (!slugPattern.test(value)) throw new Error('CLOUDINARY_BUSINESS_SLUG is missing or invalid.');
  return value;
}

function trustedEnvironment(): string {
  const value = (process.env.CLOUDINARY_ENVIRONMENT || '').trim();
  if (!['production', 'staging', 'development'].includes(value)) throw new Error('CLOUDINARY_ENVIRONMENT is missing or invalid.');
  return value;
}

export function buildStructuredCloudinaryTarget(target: StructuredCloudinaryTarget): BuiltCloudinaryTarget {
  const tableName = target.tableName as CloudinaryTableName;
  const roles = cloudinaryAssetRoles[tableName] as readonly string[] | undefined;
  if (!roles) throw new Error('Cloudinary table is not allowlisted.');
  if (!roles.includes(target.assetRole)) throw new Error('Cloudinary asset role is not allowlisted for this table.');
  if (tableName === 'business_profile') {
    if (target.recordId !== 'singleton') throw new Error('Business profile media must use the singleton record ID.');
  } else if (!uuidPattern.test(target.recordId)) {
    throw new Error('Cloudinary record ID must be a valid UUID.');
  }

  const folder = `${trustedBusinessSlug()}/${trustedEnvironment()}/${tableName}/${target.recordId}/${target.assetRole}`;
  const publicId = `${target.recordId}_${target.assetRole}_${randomUUID()}`;
  return { folder, publicId, tableName, recordId: target.recordId, assetRole: target.assetRole };
}
