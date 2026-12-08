import { supabase } from '@/lib/supabase';

export interface SavedShopSettings {
  shop_id: number;
  shop_name: string;
  phone_number: string | null;
  email: string | null;
  address: string | null;
  updated_at: string;
}

export interface SavedProfileSettings {
  profile_id: string;
  full_name: string;
  phone_number: string | null;
  gender: string | null;
  updated_at: string;
}

function requireConfirmedRow<T>(value: unknown, message: string): T {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== 'object') throw new Error(message);
  return row as T;
}

export async function saveShopSettings(input: {
  shopId: number;
  shopName: string;
  phoneNumber: string;
  email: string;
  address: string;
}): Promise<SavedShopSettings> {
  const { data, error } = await supabase.rpc('save_current_shop_settings', {
    p_shop_id: input.shopId,
    p_shop_name: input.shopName,
    p_phone_number: input.phoneNumber,
    p_email: input.email,
    p_address: input.address,
  });
  if (error) throw error;
  return requireConfirmedRow<SavedShopSettings>(data, 'Shop save was not confirmed by Supabase.');
}

export async function saveOwnProfileSettings(input: {
  fullName: string;
  phoneNumber: string;
  gender: string;
}): Promise<SavedProfileSettings> {
  const { data, error } = await supabase.rpc('save_own_profile_settings', {
    p_full_name: input.fullName,
    p_phone_number: input.phoneNumber,
    p_gender: input.gender || null,
  });
  if (error) throw error;
  return requireConfirmedRow<SavedProfileSettings>(data, 'Account save was not confirmed by Supabase.');
}
