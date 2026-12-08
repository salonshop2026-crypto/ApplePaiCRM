import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid, getActiveShopIdSync } from '@/services/salonDataService';
import { readAllRows } from '@/services/paginatedRead';
import { subscribeTableRefresh } from '@/services/realtimeRefresh';
export interface StaffDailyExpense {
  id: string;
  shopId: number | string;
  staffId: string;
  staffName?: string;
  date: string; // YYYY-MM-DD
  amount: number;
  category: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
  deferredToMonth?: string;
}

interface StaffExpenseRow {
  id: string; shop_id: string | number; staff_id: string | number; staff_name?: string;
  expense_date: string; amount: string | number; category?: string; note?: string;
  created_at: string; updated_at?: string; deferred_to_month?: string;
}


function requireDatabase() { if (!isSupabaseConfigured) throw new Error('Staff expenses require a database connection.'); }
function branch(value: number | string): number { const id=Number(value); if (!Number.isSafeInteger(id)||id<=0) throw new Error('Select a valid branch.'); return id; }
function mapped(row: StaffExpenseRow): StaffDailyExpense { return {id:row.id,shopId:Number(row.shop_id),staffId:String(row.staff_id),staffName:row.staff_name,date:row.expense_date,amount:Number(row.amount),category:row.category||'General',note:row.note,createdAt:row.created_at,updatedAt:row.updated_at,deferredToMonth:row.deferred_to_month}; }
function notify() { if (typeof window!=='undefined') window.dispatchEvent(new CustomEvent('saloniq_staff_expenses_updated')); }
function validate(expense: Partial<StaffDailyExpense>) {
  if(expense.amount!==undefined&&(!Number.isFinite(expense.amount)||expense.amount<=0||Math.abs(expense.amount*100-Math.round(expense.amount*100))>0.000001)) throw new Error('Enter a positive expense amount with at most two decimal places.');
  if(expense.date!==undefined) { const date=new Date(expense.date+'T00:00:00Z'); if(!/^\d{4}-\d{2}-\d{2}$/.test(expense.date)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==expense.date) throw new Error('Enter a valid expense date.'); }
}
export async function fetchStaffExpenses(shopId:number|string,staffId?:string,monthYear?:string,_staffName?:string):Promise<StaffDailyExpense[]> {
  requireDatabase();let query=supabase.from('staff_expenses').select('*',{count:'exact'}).eq('shop_id',branch(shopId)).order('expense_date',{ascending:true}).order('id',{ascending:true});
  if(staffId) query=query.eq('staff_id',staffId);
  if(monthYear) { if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthYear)) throw new Error('Select a valid month.'); const [year,month]=monthYear.split('-').map(Number);const start=monthYear+'-01';const next=new Date(Date.UTC(year,month,1)).toISOString().slice(0,10);query=query.or(`and(deferred_to_month.is.null,expense_date.gte.${start},expense_date.lt.${next}),deferred_to_month.eq.${start}`); }
  const {data,error}=await readAllRows<StaffExpenseRow>(query);if(error)throw new Error(error.message);return (data||[]).map(mapped);
}
export async function createStaffExpense(expense:Omit<StaffDailyExpense,'id'>):Promise<StaffDailyExpense> {
  requireDatabase();validate(expense);if(!isUuid(expense.staffId))throw new Error('Select a saved staff member.');
  const {data,error}=await supabase.from('staff_expenses').insert({id:createId(),shop_id:branch(expense.shopId),staff_id:expense.staffId,staff_name:expense.staffName||null,expense_date:expense.date,amount:expense.amount,category:expense.category,note:expense.note||null}).select('*').single();
  if(error)throw new Error(error.message);if(!data)throw new Error('Expense save was not confirmed. Reload before retrying.');const saved=mapped(data);notify();return saved;
}
export async function updateStaffExpense(id:string,updates:Partial<StaffDailyExpense>,shopId:number|string=getActiveShopIdSync()):Promise<StaffDailyExpense> {
  requireDatabase();if(!isUuid(id))throw new Error('Only saved expenses can be updated.');validate(updates);
  if(updates.shopId!==undefined&&branch(updates.shopId)!==branch(shopId))throw new Error('Expenses cannot be moved between branches.');
  const payload:Record<string,unknown>={updated_at:new Date().toISOString()};
  for(const [source,target] of [['amount','amount'],['category','category'],['note','note'],['date','expense_date'],['staffName','staff_name']] as const)if(updates[source]!==undefined)payload[target]=updates[source];
  const {data,error}=await supabase.from('staff_expenses').update(payload).eq('id',id).eq('shop_id',branch(shopId)).select('*').single();
  if(error)throw new Error(error.message);if(!data)throw new Error('Expense update was not confirmed.');const saved=mapped(data);notify();return saved;
}
export async function deleteStaffExpense(id:string,shopId:number|string=getActiveShopIdSync()):Promise<boolean> {
  requireDatabase();if(!isUuid(id))throw new Error('Only saved expenses can be deleted.');
  const {data,error}=await supabase.from('staff_expenses').delete().eq('id',id).eq('shop_id',branch(shopId)).select('id').single();
  if(error)throw new Error(error.message);if(!data)throw new Error('Expense deletion was not confirmed.');notify();return true;
}
export function subscribeToStaffExpenses(callback:()=>void):()=>void {
  if(typeof window==='undefined')return()=>{};
  const handler=()=>callback();window.addEventListener('saloniq_staff_expenses_updated',handler);
  const unsubscribe=subscribeTableRefresh(['staff_expenses'],handler,{ pollIntervalMs: 60_000 });
  return()=>{window.removeEventListener('saloniq_staff_expenses_updated',handler);unsubscribe();};
}
