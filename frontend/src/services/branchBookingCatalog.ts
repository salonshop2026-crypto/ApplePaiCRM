import { supabase } from '@/lib/supabase';

/** Seed a newly created branch with its own booking service IDs. */
export async function seedBranchBookingCatalog(shopId: number): Promise<void> {
  if (!Number.isSafeInteger(shopId) || shopId <= 0) throw new Error('Invalid branch ID.');

  const { data: settings, error: settingsError } = await supabase.from('app_settings')
    .select('public_catalog_shop_id').eq('singleton', true).single();
  if (settingsError || !settings?.public_catalog_shop_id) {
    throw settingsError || new Error('The source salon catalog is not configured.');
  }
  const sourceId = Number(settings.public_catalog_shop_id);
  if (sourceId === shopId) return;

  const { data: source, error: sourceError } = await supabase.from('services')
    .select('service_name, category, description, total_price, duration_minutes, gender_applicable, photo_url, is_active, is_featured, display_order, badge, price_max, price_type, price_notes, variants')
    .eq('shop_id', sourceId).eq('is_active', true);
  if (sourceError || !source?.length) throw sourceError || new Error('No salon services are available to seed this branch.');

  const { error } = await supabase.from('services')
    .upsert(source.map(service => ({ ...service, shop_id: shopId })),
      { onConflict: 'shop_id,service_name,gender_applicable', ignoreDuplicates: true });
  if (error) throw error;
}
