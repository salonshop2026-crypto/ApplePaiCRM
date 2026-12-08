import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export interface InventoryOperationOptions {
  requestId?: string;
  expectedVersion?: number;
}

export async function saveInventoryOperation(shopId: number, action: string, payload: Record<string, unknown>, requestId: string): Promise<Record<string, unknown>> {
  if (!isSupabaseConfigured) throw new Error('Inventory changes require a database connection.');
  if (!Number.isSafeInteger(shopId) || shopId <= 0 || !requestId) throw new Error('Refresh the assigned branch before saving inventory.');
  const { data, error } = action === 'finish_units'
    ? await supabase.rpc('finish_inventory_in_use_units', {
        p_request_id: requestId,
        p_shop_id: shopId,
        p_record_id: payload.recordId as string,
        p_quantity: payload.quantity as number,
        p_expected_quantity: payload.expectedQuantity as number,
      })
    : await supabase.rpc('inventory_operation', {
        p_request_id: requestId, p_shop_id: shopId, p_action: action, p_payload: payload,
      });
  if (error) throw new Error(error.message || 'Inventory change was not confirmed. Retry the same request.');
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || (action.startsWith('purchase_') || action === 'review_purchase') && (!data.purchase || typeof data.purchase !== 'object')
    || (action === 'usage' || action === 'review_usage') && !Array.isArray(data.materials)
    || ['create_item','edit_item','archive_item','review_item','open','return','finish','finish_units'].includes(action) && (!data.item || typeof data.item !== 'object')
    || action === 'transfer' && data.success !== true) throw new Error('Inventory confirmation was incomplete. Reload before trying another change.');
  window.dispatchEvent(new CustomEvent('saloniq_inventory_committed', { detail: { shopId } }));
  if (action === 'usage' || action === 'review_usage') window.dispatchEvent(new CustomEvent('saloniq_appointment_updated'));
  return data;
}
