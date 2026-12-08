import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { seedBranchBookingCatalog } from '@/services/branchBookingCatalog';

export interface HomepageSalonBranch {
  id: string;
  branchName: string;
  managerName: string;
  address: string;
  city: string;
  phoneNumber: string;
  mapUrl: string;
  order: number;
  isActive: boolean;
}

interface ShopBranchRow {
  id: string | number;
  shop_name: string;
  manager_name?: string | null;
  address?: string | null;
  phone_number?: string | null;
  map_url?: string | null;
  is_available?: boolean | null;
}

const generatedMapUrl = (row: ShopBranchRow) => {
  const destination = String(row.address || row.shop_name || '').trim();
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
};

const mapBranch = (row: ShopBranchRow, index: number): HomepageSalonBranch => ({
  id: String(row.id),
  branchName: row.shop_name,
  managerName: row.manager_name || '',
  address: row.address || '',
  city: '',
  phoneNumber: row.phone_number || '',
  mapUrl: row.map_url || generatedMapUrl(row),
  order: index,
  isActive: row.is_available !== false,
});

export const isSafeMapUrl = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export async function loadHomepageLocations(includeInactive = false) {
  if (!isSupabaseConfigured || !supabase) return { mainShopMapUrl: '', branches: [] as HomepageSalonBranch[] };
  let shopsQuery = supabase.from('shops').select('*').order('id');
  if (!includeInactive) shopsQuery = shopsQuery.eq('is_available', true);
  const [locationResponse, shopsResponse] = await Promise.all([
    supabase.from('homepage_location_settings').select('main_shop_map_url').eq('singleton', true).maybeSingle(),
    shopsQuery,
  ]);
  if (shopsResponse.error) throw shopsResponse.error;
  return {
    mainShopMapUrl: locationResponse.data?.main_shop_map_url || '',
    branches: ((shopsResponse.data || []) as ShopBranchRow[]).map(mapBranch),
  };
}

export async function saveMainShopMapUrl(mapUrl: string) {
  if (!isSafeMapUrl(mapUrl)) throw new Error('Enter a valid HTTPS Google Maps location or direction URL.');
  const { error } = await supabase.from('homepage_location_settings').upsert({
    singleton: true,
    main_shop_map_url: mapUrl.trim(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'singleton' });
  if (error) throw error;
}

export async function saveHomepageBranch(branch: Omit<HomepageSalonBranch, 'id'> & { id?: string }) {
  if (!isSafeMapUrl(branch.mapUrl)) throw new Error('Enter a valid HTTPS map URL for this shop.');
  const payload = {
    shop_name: branch.branchName.trim(),
    manager_name: branch.managerName.trim(),
    address: [branch.address.trim(), branch.city.trim()].filter(Boolean).join(', '),
    phone_number: branch.phoneNumber.trim(),
    map_url: branch.mapUrl.trim(),
    is_available: true,
    updated_at: new Date().toISOString(),
  };
  const response = branch.id
    ? await supabase.from('shops').update(payload).eq('id', Number(branch.id)).select('id, shop_name, manager_name, address, phone_number, map_url, is_available').single()
    : await supabase.from('shops').insert({
        ...payload,
        owner_name: null,
        email: '',
        opening_hours: '09:00 - 00:00',
      }).select('id, shop_name, manager_name, address, phone_number, map_url, is_available').single();
  if (response.error) throw response.error;
  if (!branch.id) {
    try {
      await seedBranchBookingCatalog(Number(response.data.id));
    } catch (catalogError) {
      throw new Error(`Branch was created, but its booking services could not be added: ${catalogError instanceof Error ? catalogError.message : 'Unknown error'}`);
    }
  }
  return mapBranch(response.data as ShopBranchRow, branch.order);
}

export async function deleteHomepageBranch(id: string) {
  // Archive instead of physically deleting a CRM shop with linked staff,
  // appointments, billing and inventory. Archived shops disappear publicly.
  const { error } = await supabase.from('shops').update({ is_available: false, updated_at: new Date().toISOString() }).eq('id', Number(id));
  if (error) throw error;
}
