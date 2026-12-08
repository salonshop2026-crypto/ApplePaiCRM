import React, { createContext,useContext,useState,useEffect,useCallback,useRef,ReactNode } from 'react';
import { supabase,isSupabaseConfigured } from '@/lib/supabase';
import { createId,getActiveShopIdSync,subscribeToActiveShop,reportPersistenceError } from '@/services/salonDataService';
import { saveInventoryOperation,type InventoryOperationOptions } from '@/services/inventoryOperations';
export interface PurchaseItem {
  id: string;
  productName: string;
  inventoryItemId?: string;
  unit?: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface PurchasePayment {
  id: string;
  date: string;
  amount: number;
  method: string;
  notes?: string;
}

export type PaymentStatus = 'Paid' | 'Partially Paid' | 'Pending';

export interface Purchase {
  id: string;
  shopId?: number;
  stockVersion?: number;
  stockReviewRequired?: boolean;
  invoiceNumber: string;
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierAddress?: string;
  purchaseDate: string; // YYYY-MM-DD
  items: PurchaseItem[];
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  paymentMode: string;
  paymentHistory: PurchasePayment[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
  inventoryReceivedAt?: string;
}

interface PurchaseRow {
  shop_id?: number; stock_version?: number; stock_review_required?: boolean;
  id: string; invoice_number: string; supplier_name: string; supplier_phone?: string;
  supplier_email?: string; supplier_address?: string; purchase_date: string;
  items?: PurchaseItem[]; total_amount?: number | string; paid_amount?: number | string;
  balance_amount?: number | string; payment_status?: PaymentStatus; payment_mode?: string;
  payment_history?: PurchasePayment[]; notes?: string; inventory_received_at?: string; created_at?: string; updated_at?: string;
}

export interface PurchasesContextType {
  purchases: Purchase[];
  addPurchase: (data: Omit<Purchase,'id'|'createdAt'|'updatedAt'|'balanceAmount'|'paymentStatus'>,options?:InventoryOperationOptions) => Promise<Purchase>;
  updatePurchase: (id:string,updates:Partial<Omit<Purchase,'id'|'createdAt'>>,options?:InventoryOperationOptions) => Promise<void>;
  recordPayment: (id:string,amount:number,method:string,note?:string,options?:InventoryOperationOptions) => Promise<void>;
  deletePurchase: (id:string,options?:InventoryOperationOptions) => Promise<void>;
  reviewPurchase: (id:string,alreadyReceived:boolean,note:string,options?:InventoryOperationOptions) => Promise<void>;
}

const PurchasesContext=createContext<PurchasesContextType|undefined>(undefined);
const mapPurchase=(row:PurchaseRow):Purchase=>({ id:row.id,shopId:Number(row.shop_id),stockVersion:Number(row.stock_version||0),stockReviewRequired:row.stock_review_required!==false,
  invoiceNumber:row.invoice_number,supplierName:row.supplier_name,supplierPhone:row.supplier_phone||'',supplierEmail:row.supplier_email||'',supplierAddress:row.supplier_address||'',
  purchaseDate:row.purchase_date,items:row.items||[],totalAmount:Number(row.total_amount||0),paidAmount:Number(row.paid_amount||0),balanceAmount:Number(row.balance_amount||0),
  paymentStatus:row.payment_status||'Pending',paymentMode:row.payment_mode||'Cash',paymentHistory:row.payment_history||[],notes:row.notes||'',
  inventoryReceivedAt:row.inventory_received_at||undefined,createdAt:row.created_at||'',updatedAt:row.updated_at||'',
});
export const PurchasesProvider:React.FC<{children:ReactNode}>=({children})=>{
  const [purchases,setPurchases]=useState<Purchase[]>(()=>[]);
  const [activeShopId,setActiveShopId]=useState(getActiveShopIdSync);
  const version=useRef(0),requests=useRef(new Map<string,string>());
  useEffect(()=>subscribeToActiveShop(shop=>{++version.current;setPurchases([]);setActiveShopId(shop);}),[]);
  const reload=useCallback(async()=>{
    if(!isSupabaseConfigured)return;
    const request=++version.current;
    const {data,error}=await supabase.from('purchases').select('*').eq('shop_id',activeShopId).eq('is_archived',false).order('purchase_date',{ascending:false});
    if(error)throw error;
    if(request===version.current&&getActiveShopIdSync()===activeShopId)setPurchases((data||[]).map(mapPurchase));
  },[activeShopId]);
  useEffect(()=>{
    const refresh=()=>{void reload().catch(error=>reportPersistenceError('purchases.load',error));};refresh();
    window.addEventListener('saloniq_inventory_committed',refresh);window.addEventListener('focus',refresh);
    const interval=setInterval(()=>{if(document.visibilityState==='visible')refresh();},60000);
    const channel=isSupabaseConfigured?supabase.channel('purchases-atomic-'+activeShopId).on('postgres_changes',{event:'*',schema:'public',table:'purchases',filter:'shop_id=eq.'+activeShopId},refresh).subscribe():null;
    return()=>{++version.current;clearInterval(interval);window.removeEventListener('saloniq_inventory_committed',refresh);window.removeEventListener('focus',refresh);if(channel)void supabase.removeChannel(channel);};
  },[activeShopId,reload]);
  const find=(id:string)=>{const invoice=purchases.find(p=>p.id===id);if(!invoice)throw new Error('Reload the invoice for this branch.');return invoice;};
  const run=async(action:string,payload:Record<string,unknown>,options?:InventoryOperationOptions)=>{
    const key=JSON.stringify([activeShopId,action,payload]);const requestId=options?.requestId||requests.current.get(key)||createId();requests.current.set(key,requestId);
    const result=await saveInventoryOperation(activeShopId,action,payload,requestId);
    requests.current.delete(key);
    const invoice=result.purchase?mapPurchase(result.purchase as PurchaseRow):null;
    if(invoice&&getActiveShopIdSync()===activeShopId)setPurchases(prev=>{const existing=prev.find(row=>row.id===invoice.id);if(existing&&(existing.stockVersion||0)>(invoice.stockVersion||0))return prev;return [invoice,...prev.filter(row=>row.id!==invoice.id)];});
    try{await reload();}catch(error){reportPersistenceError('purchases.refreshAfterSave',error);}
    return invoice;
  };
  const addPurchase:PurchasesContextType['addPurchase']=async(data,options)=>{
    const {invoiceNumber,supplierName,supplierPhone,supplierEmail,supplierAddress,purchaseDate,items,paidAmount,paymentMode,notes}=data;
    const result=await run('purchase_create',{invoiceNumber,supplierName,supplierPhone,supplierEmail:supplierEmail||'',supplierAddress:supplierAddress||'',purchaseDate,items,paidAmount,paymentMode,notes:notes||''},options);
    if(!result)throw new Error('Purchase confirmation was incomplete.');return result;
  };
  const updatePurchase:PurchasesContextType['updatePurchase']=async(id,updates,options)=>{
    if(updates.paidAmount!==undefined||updates.inventoryReceivedAt!==undefined||updates.paymentHistory!==undefined)throw new Error('Use the purchase payment or receipt-review operation.');
    await run('purchase_edit',{...updates,purchaseId:id,expectedVersion:options?.expectedVersion??find(id).stockVersion},options);
  };
  const recordPayment:PurchasesContextType['recordPayment']=async(id,amount,method,note,options)=>{
    await run('purchase_pay',{purchaseId:id,amount,method,note:note||'',expectedVersion:options?.expectedVersion??find(id).stockVersion},options);
  };
  const deletePurchase:PurchasesContextType['deletePurchase']=async(id,options)=>{await run('purchase_archive',{purchaseId:id,expectedVersion:options?.expectedVersion??find(id).stockVersion},options);};
  const reviewPurchase:PurchasesContextType['reviewPurchase']=async(id,alreadyReceived,note,options)=>{await run('review_purchase',{purchaseId:id,alreadyReceived,note,expectedVersion:options?.expectedVersion??find(id).stockVersion},options);};
  return <PurchasesContext.Provider value={{purchases,addPurchase,updatePurchase,recordPayment,deletePurchase,reviewPurchase}}>{children}</PurchasesContext.Provider>;
};
export const usePurchases=()=>{const context=useContext(PurchasesContext);if(!context)throw new Error('usePurchases must be used within PurchasesProvider');return context;};
