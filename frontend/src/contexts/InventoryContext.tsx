import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { createId, getActiveShopIdSync, subscribeToActiveShop, reportPersistenceError } from '@/services/salonDataService';
import { useAppointments, type AppointmentMaterialUsage } from '@/contexts/AppointmentsContext';
import { saveInventoryOperation, type InventoryOperationOptions } from '@/services/inventoryOperations';
export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  brand: string;
  sku?: string;
  unit?: string;          // ml, g, pcs, bottle, tube, kit, etc.
  stock: number;          // Unopened / Available stock
  inUseStock: number;     // Currently opened & in-use at workstation
  minThreshold: number;   // Low stock threshold limit
  price: number;          // Unit selling price / MRP
  cost?: number;          // Unit purchase cost
  sellingPrice?: number;
  image: string;          // Cloudinary URL only
  description?: string;
  supplier?: string;
  lastUpdated?: string;
  shopId?: string;
  stockVersion?: number;
  stockReviewRequired?: boolean;
}

export interface InUseRecord {
  id: string;
  itemId: string;
  itemName: string;
  itemImage: string;
  quantity: number;
  assignedStation?: string;
  openedDate: string;
  notes?: string;
}

interface InventoryRow {
  stock_version?: number; stock_review_required?: boolean;
  id: string; name: string; category?: string; brand?: string; sku?: string; unit?: string;
  stock?: number | string; in_use_stock?: number | string; min_threshold?: number | string;
  price?: number | string; cost?: number | string; image?: string; description?: string;
  supplier?: string; updated_at?: string; shop_id?: string | number;
}

interface InventoryUsageRow {
  id: string; item_id: string;
  shop_id?: number | string; quantity?: number | string; assigned_station?: string; opened_date?: string; notes?: string;
}

export interface StockMovement {
  id: string;
  materialId: string;
  materialName: string;
  appointmentId?: string;
  type: string;
  quantity: number; // positive = added/restored, negative = consumed
  unit: string;
  previousStock: number;
  newStock: number;
  recordedBy?: string;
  notes?: string;
  timestamp: string;
}

interface InventoryContextType {
  items: InventoryItem[]; inUseRecords: InUseRecord[]; stockMovements: StockMovement[];
  addItem: (item: Omit<InventoryItem,'id'|'inUseStock'|'lastUpdated'>, options?: InventoryOperationOptions) => Promise<InventoryItem>;
  updateItem: (id: string, updates: Partial<InventoryItem> & { reason?: string }, options?: InventoryOperationOptions) => Promise<void>;
  deleteItem: (id: string, options?: InventoryOperationOptions) => Promise<void>;
  moveToInUse: (id: string, qty: number, station?: string, notes?: string, options?: InventoryOperationOptions) => Promise<void>;
  returnToStock: (id: string, qty?: number, options?: InventoryOperationOptions) => Promise<void>;
  markFinishedInUse: (id: string, qty: number, options?: InventoryOperationOptions) => Promise<void>;
  sendSupply: (target: number, lines: Array<{ itemId: string; quantity: number }>, options?: InventoryOperationOptions) => Promise<void>;
  recordAppointmentMaterialUsage: (id: string, lines: Array<{ materialId: string; quantity: number; source?: 'available'|'in_use' }>, previous?: AppointmentMaterialUsage[], by?: string, options?: InventoryOperationOptions) => Promise<{ success: boolean; materialsUsed: AppointmentMaterialUsage[]; error?: string }>;
  reverseAppointmentMaterialUsage: (id: string, previous: AppointmentMaterialUsage[], by?: string, options?: InventoryOperationOptions) => Promise<{ success: boolean }>;
  reviewItemStock: (id: string, stock: number, inUse: number, note: string, options?: InventoryOperationOptions) => Promise<void>;
  reviewMaterialUsage: (id: string, lines: Array<{ materialId: string; quantity: number; source?: 'available'|'in_use' }>, note: string, options?: InventoryOperationOptions) => Promise<void>;
}

const InventoryContext = createContext<InventoryContextType | undefined>(undefined);
const mapInventoryItem = (row: InventoryRow): InventoryItem => ({
  id: row.id, name: row.name, category: row.category || '', brand: row.brand || '', sku: row.sku || '', unit: row.unit || 'pcs',
  stock: Number(row.stock || 0), inUseStock: Number(row.in_use_stock || 0), minThreshold: Number(row.min_threshold || 0),
  price: Number(row.price || 0), cost: Number(row.cost ?? 0), image: row.image || '', description: row.description || '',
  supplier: row.supplier || '', lastUpdated: row.updated_at?.split('T')[0], shopId: String(row.shop_id),
  stockVersion: Number(row.stock_version || 0), stockReviewRequired: row.stock_review_required === true,
});
export const InventoryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [activeShopId,setActiveShopId] = useState(getActiveShopIdSync);
  const [items,setItems] = useState<InventoryItem[]>(() => []);
  const [inUseRecords,setInUseRecords] = useState<InUseRecord[]>(() => []);
  const [stockMovements,setStockMovements] = useState<StockMovement[]>([]);
  const { appointments } = useAppointments();
  const revision = useRef(0);
  const requests = useRef(new Map<string,string>());
  useEffect(() => subscribeToActiveShop(shop => {
    ++revision.current; setItems([]); setInUseRecords([]); setStockMovements([]); setActiveShopId(shop);
  }), []);
  const reload = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const request = ++revision.current;
    const [inventory,usage,ledger] = await Promise.all([
      supabase.from('inventory_items').select('*').eq('shop_id',activeShopId).eq('is_archived',false).order('created_at',{ascending:false}),
      supabase.from('inventory_in_use').select('*').eq('shop_id',activeShopId).is('closed_at',null).order('opened_date',{ascending:false}),
      supabase.from('inventory_stock_ledger').select('*').eq('shop_id',activeShopId).order('created_at',{ascending:false}).limit(200),
    ]);
    for (const response of [inventory,usage]) if (response.error) throw response.error;
    if (request !== revision.current || getActiveShopIdSync() !== activeShopId) return;
    const branchItems = (inventory.data || []).map(mapInventoryItem);
    const itemById = new Map(branchItems.map(item => [item.id, item]));
    setItems(branchItems);
    setInUseRecords((usage.data || []).map((row: InventoryUsageRow) => ({ id: row.id, itemId: row.item_id,
      itemName: itemById.get(row.item_id)?.name || '', itemImage: itemById.get(row.item_id)?.image || '', quantity: Number(row.quantity),
      assignedStation: row.assigned_station, openedDate: row.opened_date || '', notes: row.notes })));
    if (ledger.error) reportPersistenceError('inventory.ledger.load', ledger.error);
    setStockMovements((ledger.data || []).map(row => ({ id: row.id, materialId: row.item_id, materialName: row.item_name,
      type: row.action, quantity: Number(row.available_after)-Number(row.available_before), unit: row.unit || 'pcs',
      previousStock: Number(row.available_before), newStock: Number(row.available_after), recordedBy: row.actor || 'System',
      notes: row.note || '', timestamp: row.created_at })));
  },[activeShopId]);
  useEffect(() => {
    const refresh = () => { void reload().catch(error => reportPersistenceError('inventory.load',error)); };
    refresh(); window.addEventListener('saloniq_inventory_committed',refresh); window.addEventListener('focus',refresh); window.addEventListener('saloniq_order_status_updated',refresh);
    const interval = setInterval(() => { if (document.visibilityState === 'visible') refresh(); },60000);
    const channel = isSupabaseConfigured ? supabase.channel('inventory-atomic-'+activeShopId)
      .on('postgres_changes',{event:'*',schema:'public',table:'inventory_items',filter:'shop_id=eq.'+activeShopId},refresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'inventory_in_use',filter:'shop_id=eq.'+activeShopId},refresh).subscribe() : null;
    return () => { ++revision.current; clearInterval(interval); window.removeEventListener('saloniq_inventory_committed',refresh); window.removeEventListener('focus',refresh); window.removeEventListener('saloniq_order_status_updated',refresh); if(channel) void supabase.removeChannel(channel); };
  },[activeShopId,reload]);
  const run = async (action: string,payload: Record<string,unknown>,options?: InventoryOperationOptions) => {
    const key=JSON.stringify([activeShopId,action,payload]); const requestId=options?.requestId || requests.current.get(key) || createId();
    requests.current.set(key,requestId);
    const result=await saveInventoryOperation(activeShopId,action,payload,requestId);
    requests.current.delete(key);
    try { await reload(); } catch(error) { reportPersistenceError('inventory.refreshAfterSave',error); }
    return result;
  };
  const item = (id: string) => { const row=items.find(i=>i.id===id); if(!row) throw new Error('Reload this branch inventory before saving.'); return row; };
  const addItem: InventoryContextType['addItem'] = async (data,options) => {
    requireSalonCloudinaryUrl(data.image || '', 'Inventory image');
    const result=await run('create_item',{...data,stock:data.stock ?? 0},options);
    return mapInventoryItem(result.item as InventoryRow);
  };
  const updateItem: InventoryContextType['updateItem'] = async (id,updates,options) => {
    if (updates.image !== undefined) requireSalonCloudinaryUrl(updates.image, 'Inventory image');
    const current = item(id);
    const stockChanged = updates.stock !== undefined && Number.isFinite(updates.stock) && updates.stock !== current.stock;
    const stockReason = stockChanged
      ? `Stock count corrected from ${current.stock} to ${updates.stock}${updates.reason?.trim() ? `; ${updates.reason.trim()}` : ''}`
      : updates.reason?.trim();
    await run('edit_item',{...updates,reason:stockReason,itemId:id,expectedVersion:options?.expectedVersion ?? current.stockVersion},options);
  };
  const deleteItem: InventoryContextType['deleteItem'] = async (id,options) => { await run('archive_item',{itemId:id},options); };
  const moveToInUse: InventoryContextType['moveToInUse'] = async (id,quantity,station,note,options) => {
    await run('open',{itemId:id,quantity,station:station||'General Station',note:note||'',expectedVersion:options?.expectedVersion ?? item(id).stockVersion},options);
  };
  const changeBatch = async (action:string,id:string,quantity:number|undefined,options?:InventoryOperationOptions) => {
    const batch=inUseRecords.find(row=>row.id===id); if(!batch) throw new Error('Reload the opened stock before continuing.');
    await run(action,{recordId:id,quantity:quantity ?? batch.quantity,expectedQuantity:batch.quantity},options);
  };
  const returnToStock: InventoryContextType['returnToStock'] = (id,quantity,options) => changeBatch('return',id,quantity,options);
  const markFinishedInUse: InventoryContextType['markFinishedInUse'] = (id,quantity,options) => changeBatch('finish_units',id,quantity,options);
  const sendSupply: InventoryContextType['sendSupply'] = async (targetShopId,lines,options) => { await run('transfer',{targetShopId,lines},options); };
  const recordAppointmentMaterialUsage: InventoryContextType['recordAppointmentMaterialUsage'] = async (id,lines,_previous,_by,options) => {
    const appointment=appointments.find(row=>row.id===id); if(!appointment) throw new Error('Reload this appointment before editing usage.');
    const result=await run('usage',{appointmentId:id,items:lines,expectedVersion:options?.expectedVersion ?? appointment.materialsRevision,reason:'Corrected appointment material entry'},options);
    return {success:true,materialsUsed:result.materials as AppointmentMaterialUsage[]};
  };
  const reverseAppointmentMaterialUsage: InventoryContextType['reverseAppointmentMaterialUsage'] = async (id,previous,by,options) => {
    await recordAppointmentMaterialUsage(id,[],previous,by,options); return {success:true};
  };
  const reviewItemStock: InventoryContextType['reviewItemStock'] = async (id,stock,inUseStock,note,options) => {
    await run('review_item',{itemId:id,stock,inUseStock,note,expectedVersion:options?.expectedVersion ?? item(id).stockVersion},options);
  };
  const reviewMaterialUsage: InventoryContextType['reviewMaterialUsage'] = async (id,lines,note,options) => {
    const appointment=appointments.find(row=>row.id===id); if(!appointment) throw new Error('Reload this appointment.');
    await run('review_usage',{appointmentId:id,items:lines,note,expectedVersion:options?.expectedVersion ?? appointment.materialsRevision},options);
  };
  return <InventoryContext.Provider value={{items,inUseRecords,stockMovements,addItem,updateItem,deleteItem,moveToInUse,returnToStock,
    markFinishedInUse,sendSupply,recordAppointmentMaterialUsage,reverseAppointmentMaterialUsage,reviewItemStock,reviewMaterialUsage}}>{children}</InventoryContext.Provider>;
};
export const useInventory = () => { const context=useContext(InventoryContext); if(!context) throw new Error('useInventory must be used within InventoryProvider'); return context; };
