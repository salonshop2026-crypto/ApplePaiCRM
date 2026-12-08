import { salonV2 } from '@/lib/salonV2';
import type { HeroBanner } from '@/contexts/HeroBannersContext';
import type { DirectorContent, PromotionalBanner, SalonSpace } from '@/contexts/HomepageContentContext';
import type { SalonService } from '@/contexts/ServicesContext';
import type { StyleItem } from '@/contexts/StylesContext';
import type { StoreProduct } from '@/contexts/StoreContext';
import {
  mapSalonV2Director,
  mapSalonV2HeroBanner,
  mapSalonV2PromotionalBanner,
  mapSalonV2SalonSpace,
  mapSalonV2Service,
  mapSalonV2StoreProduct,
  mapSalonV2Style,
} from '@/services/salonV2PublicAdapters';

const requireData = <T>(data: T | null, error: { message?: string } | null, operation: string): T => {
  if (error) throw new Error(`${operation}: ${error.message || 'database request failed'}`);
  if (data == null) throw new Error(`${operation}: no data returned`);
  return data;
};

export type SalonV2PublicHomepage = {
  activeBranchCount: number;
  heroBanners: HeroBanner[];
  promotionalBanners: PromotionalBanner[];
  salonSpaces: SalonSpace[];
  director: DirectorContent | null;
};

export async function loadSalonV2PublicHomepage(): Promise<SalonV2PublicHomepage> {
  const [branches, heroes, promotions, spaces, directors] = await Promise.all([
    salonV2.from('branches').select('id', { count: 'exact' }).eq('is_active', true).eq('is_publicly_visible', true),
    salonV2.from('hero_banners').select('*').order('display_order'),
    salonV2.from('promotional_banners').select('*').order('display_order'),
    salonV2.from('salon_spaces').select('*').order('display_order'),
    salonV2.from('director_profiles').select('*').eq('is_active', true).order('display_order').limit(1),
  ]);
  if (branches.error) throw new Error(`branches: ${branches.error.message}`);
  return {
    activeBranchCount: branches.count ?? 0,
    heroBanners: requireData(heroes.data, heroes.error, 'hero_banners').map(mapSalonV2HeroBanner),
    promotionalBanners: requireData(promotions.data, promotions.error, 'promotional_banners').map(mapSalonV2PromotionalBanner),
    salonSpaces: requireData(spaces.data, spaces.error, 'salon_spaces').map(mapSalonV2SalonSpace),
    director: directors.error
      ? (() => { throw new Error(`director_profiles: ${directors.error.message}`); })()
      : directors.data?.[0] ? mapSalonV2Director(directors.data[0]) : null,
  };
}

export async function resolveSalonV2PublicBranchId(): Promise<string> {
  const { data, error } = await salonV2
    .from('business_settings')
    .select('public_catalog_branch_id')
    .eq('singleton', true)
    .single();
  const branchId = data?.public_catalog_branch_id;
  if (error || typeof branchId !== 'string' || !branchId) {
    throw new Error(`Public catalog branch is unavailable${error?.message ? `: ${error.message}` : '.'}`);
  }
  return branchId;
}

export async function loadSalonV2PublicServices(branchId?: string): Promise<SalonService[]> {
  const resolvedBranchId = branchId || await resolveSalonV2PublicBranchId();
  const { data, error } = await salonV2
    .from('services')
    .select('*,service_variants(*,branch_service_prices(*))')
    .eq('is_active', true)
    .order('display_order');
  return requireData(data, error, 'services').map(row => mapSalonV2Service(row, resolvedBranchId));
}

export async function loadSalonV2PublicStyles(branchId?: string): Promise<StyleItem[]> {
  const resolvedBranchId = branchId || await resolveSalonV2PublicBranchId();
  const { data, error } = await salonV2
    .from('style_showcase_items')
    .select('*')
    .eq('branch_id', resolvedBranchId)
    .eq('is_published', true)
    .order('display_order')
    .order('created_at', { ascending: false });
  return requireData(data, error, 'style_showcase_items').map(mapSalonV2Style);
}

export async function loadSalonV2PublicStoreProducts(branchId?: string): Promise<StoreProduct[]> {
  const resolvedBranchId = branchId || await resolveSalonV2PublicBranchId();
  const { data, error } = await salonV2
    .from('store_products')
    .select('*,store_product_images(*),inventory_items(branch_inventory_balances(*))')
    .eq('status_code', 'active')
    .order('display_order')
    .order('created_at', { ascending: false });
  return requireData(data, error, 'store_products').map(row => mapSalonV2StoreProduct({
    ...row,
    branch_inventory_balances: (row.inventory_items?.branch_inventory_balances || [])
      .filter((balance: { branch_id?: string }) => balance.branch_id === resolvedBranchId),
  }));
}

export type CreateSalonV2AppointmentInput = {
  requestKey: string;
  branchId: string;
  customerFullName: string;
  customerPhoneNumber: string;
  appointmentStartAt: string;
  serviceVariantIds: string[];
  primaryStaffMemberId?: string | null;
  customerNotes?: string | null;
};

export async function createSalonV2Appointment(input: CreateSalonV2AppointmentInput) {
  const { data, error } = await salonV2.rpc('create_public_appointment', {
    p_request_key: input.requestKey,
    p_branch_id: input.branchId,
    p_customer_full_name: input.customerFullName,
    p_customer_phone_number: input.customerPhoneNumber,
    p_appointment_start_at: input.appointmentStartAt,
    p_service_variant_ids: input.serviceVariantIds,
    p_primary_staff_member_id: input.primaryStaffMemberId || null,
    p_customer_notes: input.customerNotes || null,
  });
  return requireData(data, error, 'create_public_appointment');
}

export type CreateSalonV2StoreOrderInput = {
  requestKey: string;
  branchId: string;
  customerFullName: string;
  customerPhoneNumber: string;
  deliveryType: 'pickup' | 'delivery';
  deliveryAddress?: Record<string, unknown> | null;
  paymentMethod: 'cash' | 'cash_on_delivery' | 'upi' | 'card' | 'bank_transfer' | 'wallet' | 'other';
  items: Array<{ product_id: string; quantity: number }>;
  customerNotes?: string | null;
};

export async function createSalonV2StoreOrder(input: CreateSalonV2StoreOrderInput) {
  const { data, error } = await salonV2.rpc('create_public_store_order', {
    p_request_key: input.requestKey,
    p_branch_id: input.branchId,
    p_customer_full_name: input.customerFullName,
    p_customer_phone_number: input.customerPhoneNumber,
    p_delivery_type_code: input.deliveryType,
    p_delivery_address_json: input.deliveryAddress || null,
    p_payment_method_code: input.paymentMethod,
    p_items: input.items,
    p_customer_notes: input.customerNotes || null,
  });
  return requireData(data, error, 'create_public_store_order');
}

export async function applySalonV2InventoryAdjustment(input: {
  requestKey: string;
  branchId: string;
  inventoryItemId: string;
  quantityDelta: number;
  expectedVersion: number;
  notes?: string | null;
}) {
  const { data, error } = await salonV2.rpc('apply_inventory_adjustment', {
    p_request_key: input.requestKey,
    p_branch_id: input.branchId,
    p_inventory_item_id: input.inventoryItemId,
    p_quantity_delta: input.quantityDelta,
    p_expected_version: input.expectedVersion,
    p_notes: input.notes || null,
  });
  return requireData(data, error, 'apply_inventory_adjustment');
}

export async function recordSalonV2StaffPunch(input: {
  requestKey: string;
  branchId: string;
  action: 'punch_in' | 'punch_out';
  notes?: string | null;
}) {
  const { data, error } = await salonV2.rpc('record_staff_punch', {
    p_request_key: input.requestKey,
    p_branch_id: input.branchId,
    p_action: input.action,
    p_notes: input.notes || null,
  });
  return requireData(data, error, 'record_staff_punch');
}
