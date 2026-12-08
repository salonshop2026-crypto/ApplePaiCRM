import type { HeroBanner } from '@/contexts/HeroBannersContext';
import type { DirectorContent, PromotionalBanner, SalonSpace } from '@/contexts/HomepageContentContext';
import type { PriceType, SalonService } from '@/contexts/ServicesContext';
import type { StyleItem, StyleUploadFormat } from '@/contexts/StylesContext';
import type { StoreProduct } from '@/contexts/StoreContext';

type JsonRecord = Record<string, unknown>;

const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const number = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const bool = (value: unknown, fallback = false) => typeof value === 'boolean' ? value : fallback;

export function mapSalonV2HeroBanner(row: JsonRecord): HeroBanner {
  const endsAt = text(row.ends_at);
  return {
    id: text(row.id),
    src: text(row.desktop_image_url),
    mobileSrc: text(row.mobile_image_url) || undefined,
    durationType: endsAt ? 'specific_date' : 'permanent',
    endDate: endsAt || undefined,
    isActive: bool(row.is_active),
    order: number(row.display_order),
    createdAt: text(row.created_at) || undefined,
    title: text(row.title) || undefined,
    headline: text(row.headline) || undefined,
    subtitle: text(row.subtitle) || undefined,
    tag: text(row.badge_text) || undefined,
    ctaText: text(row.call_to_action_text) || undefined,
    to: text(row.call_to_action_url) || undefined,
  };
}
export function mapSalonV2PromotionalBanner(row: JsonRecord): PromotionalBanner {
  return {
    id: text(row.id),
    imageUrl: text(row.image_url),
    title: text(row.title),
    order: number(row.display_order),
    isActive: bool(row.is_active),
    createdAt: text(row.created_at) || undefined,
    updatedAt: text(row.updated_at) || undefined,
  };
}

export function mapSalonV2SalonSpace(row: JsonRecord): SalonSpace {
  return {
    id: text(row.id),
    title: text(row.name),
    subtitle: text(row.description),
    imageUrl: text(row.cover_image_url),
    iconName: text(row.icon_code, 'Scissors'),
    order: number(row.display_order),
    isActive: bool(row.is_active),
    createdAt: text(row.created_at) || undefined,
    updatedAt: text(row.updated_at) || undefined,
  };
}

export function mapSalonV2Director(row: JsonRecord): DirectorContent {
  const statistics = Array.isArray(row.statistics_json) ? row.statistics_json as JsonRecord[] : [];
  const statistic = (index: number, field: 'value' | 'label', fallback: string) =>
    text(statistics[index]?.[field], fallback);
  return {
    photoUrl: text(row.profile_image_url),
    tag: text(row.tag_text),
    directorName: text(row.full_name),
    designation: text(row.designation),
    experienceLabel: text(row.experience_label),
    bio: text(row.biography),
    whatsappUrl: text(row.whatsapp_url),
    instagramUrl: text(row.instagram_url),
    facebookUrl: text(row.facebook_url),
    youtubeUrl: text(row.youtube_url),
    statExperienceValue: statistic(0, 'value', ''),
    statExperienceLabel: statistic(0, 'label', 'Years of experience'),
    statRatingValue: statistic(1, 'value', ''),
    statRatingLabel: statistic(1, 'label', 'Client rating'),
    statLocationsValue: statistic(2, 'value', 'dynamic'),
    statLocationsLabel: statistic(2, 'label', 'Salon locations'),
    statCertifiedValue: statistic(3, 'value', ''),
    statCertifiedLabel: statistic(3, 'label', 'Certified'),
    updatedAt: text(row.updated_at) || undefined,
  };
}

export function mapSalonV2Style(row: JsonRecord): StyleItem {
  const mode = text(row.media_type_code, 'single_image') as 'single_image' | 'before_after' | 'video';
  const imageMode: StyleUploadFormat = mode === 'single_image' ? 'single' : mode;
  const primary = text(row.primary_image_url);
  const before = text(row.before_image_url) || primary;
  const after = text(row.after_image_url) || primary || before;
  return {
    id: text(row.id),
    title: text(row.title),
    category: text(row.category_code),
    price: number(row.price_amount),
    serviceId: text(row.service_id) || undefined,
    imageMode,
    beforeImage: before,
    afterImage: after,
    videoUrl: text(row.video_url) || undefined,
    description: text(row.description),
    is_published: bool(row.is_published),
    created_at: text(row.created_at) || undefined,
  };
}

type SalonV2Variant = JsonRecord & { branch_service_prices?: JsonRecord[] };

export function mapSalonV2Service(row: JsonRecord, branchId: string): SalonService {
  const variants = (Array.isArray(row.service_variants) ? row.service_variants : []) as SalonV2Variant[];
  const variant = variants.find(item =>
    Array.isArray(item.branch_service_prices)
    && item.branch_service_prices.some(price => text(price.branch_id) === branchId && bool(price.is_available, true))
  ) || variants[0] || {};
  const branchPrice = (variant.branch_service_prices || []).find(price => text(price.branch_id) === branchId);
  const priceTypeCode = text(variant.price_type_code, 'fixed');
  const priceType: PriceType = priceTypeCode === 'starting_from'
    ? 'starting'
    : priceTypeCode === 'range'
      ? 'range'
      : 'fixed';
  const gender = text(row.gender_applicability_code, 'all');
  return {
    id: text(row.id),
    name: text(row.name),
    duration: number(branchPrice?.duration_minutes ?? variant.duration_minutes ?? row.default_duration_minutes, 30),
    price: number(branchPrice?.price_amount ?? variant.default_price_amount),
    priceMax: number(branchPrice?.maximum_price_amount ?? variant.maximum_price_amount) || undefined,
    priceType,
    priceNotes: text(variant.price_notes) || undefined,
    variants: variants.map(item => ({ name: text(item.name), price: number(item.default_price_amount) })),
    category: text(row.category_code),
    description: text(row.description),
    isActive: bool(row.is_active, true) && bool(variant.is_active, true) && bool(branchPrice?.is_available, true),
    imageUrl: text(row.cover_image_url),
    genderApplicable: gender === 'women' ? 'Women' : gender === 'men' ? 'Men' : 'Unisex',
    isFeatured: bool(row.is_featured),
    displayOrder: number(row.display_order),
    badge: text(row.badge_text) || undefined,
  };
}

export function mapSalonV2StoreProduct(row: JsonRecord): StoreProduct {
  const imageRows = (Array.isArray(row.store_product_images) ? row.store_product_images : []) as JsonRecord[];
  const images = imageRows
    .sort((a, b) => number(a.display_order) - number(b.display_order))
    .map(image => text(image.image_url))
    .filter(Boolean);
  const primary = text(row.primary_image_url) || images[0] || '';
  const balances = (Array.isArray(row.branch_inventory_balances) ? row.branch_inventory_balances : []) as JsonRecord[];
  const stock = balances.reduce((sum, balance) => sum + number(balance.available_quantity), 0);
  const statusCode = text(row.status_code, 'draft');
  const status: StoreProduct['status'] = statusCode === 'active' || statusCode === 'out_of_stock' ? statusCode : 'draft';
  return {
    id: text(row.id),
    name: text(row.name),
    category: text(row.category_code),
    brand: text(row.brand_name),
    price: number(row.selling_price_amount),
    stock,
    image: primary,
    images: images.length ? images : primary ? [primary] : [],
    description: text(row.description),
    status,
    createdDate: (text(row.created_at) || new Date(0).toISOString()).split('T')[0],
    cashback: number(row.selling_price_amount) > 3000 ? 3000 : number(row.selling_price_amount),
    inventoryItemId: text(row.inventory_item_id) || null,
  };
}
