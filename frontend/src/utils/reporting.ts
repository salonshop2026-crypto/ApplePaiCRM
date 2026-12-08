import {buildCustomerLookupIndex,matchCustomerFromIndex} from '@/utils/customerMatching';
import type {TallyItem} from '@/data/mockData';
import type {StoreOrder} from '@/contexts/StoreContext';
import type {Customer} from '@/contexts/CustomersContext';
import type {Appointment} from '@/contexts/AppointmentsContext';

/** Calendar dates stay dates; instants are converted to the salon's business timezone. */
export function businessDay(value?:string|null):string {
  if(!value)return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const date=new Date(value+'T00:00:00Z');return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?value:'';
  }
  if(!/(Z|[+-]\d{2}:?\d{2})$/i.test(value))return ''; // Do not guess the timezone of imported timestamps.
  const date=new Date(value);if(!Number.isFinite(+date))return '';
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(key=>parts.find(p=>p.type===key)?.value).join('-');
}
export const money=(value:unknown)=>{const amount=Number(value);return Number.isFinite(amount)&&amount>=0?Math.round((amount+Number.EPSILON)*100)/100:0;};
export const sameBranch=(row:{shopId?:string|number;shop_id?:string|number},branch:string|number)=>Number(row.shopId??row.shop_id)>0&&Number(row.shopId??row.shop_id)===Number(branch);
export const inPeriod=(value:string|undefined,period:string)=>!!businessDay(value)&&!!period&&businessDay(value).startsWith(period);
export function collectionDay(item:Pick<TallyItem,'paymentDate'|'date'>){return businessDay(item.paymentDate||item.date);}
export function storeCollectionDay(order:StoreOrder){return businessDay(order.paymentCollectedAt||order.inventoryDeductedAt);}
export function collectedReceipts(tally:TallyItem[],orders:StoreOrder[],branch:number){
  const receipts=tally.filter(tx=>sameBranch(tx,branch)&&tx.paymentStatus==='completed'&&collectionDay(tx)).map(tx=>({...tx,date:collectionDay(tx),totalCost:money(tx.totalCost),kind:'appointment' as const}));
  return [...receipts,...orders.filter(order=>sameBranch(order,branch)&&order.paymentStatus==='completed'&&order.orderStatus!=='cancelled'&&storeCollectionDay(order)).map(order=>({id:order.id,shopId:String(branch),date:storeCollectionDay(order),time:order.paymentCollectedAt||order.inventoryDeductedAt||'',totalCost:money(order.totalAmount),paymentMethod:order.paymentMethod,paymentStatus:'completed' as const,staffName:'',services:[],customerName:order.customerName,kind:'store' as const}))];
}
/** Allocate each actual receipt, not the full invoice, using recorded service weights. */
export function allocateServices(tx:Pick<TallyItem,'services'|'totalCost'>):Array<{name:string;revenue:number}>{
  const cents=Math.round(money(tx.totalCost)*100);const weights=tx.services.map(s=>money(s.price)),total=weights.reduce((a,b)=>a+b,0);
  if(!total)return [{name:'Unallocated appointment collection',revenue:cents/100}];
  let allocated=0;return tx.services.map((service,index)=>{const share=index===weights.length-1?cents-allocated:Math.floor(cents*weights[index]/total);allocated+=share;return{name:service.name,revenue:share/100};});
}
export function customerMetrics(customers:Customer[],appointments:Appointment[],branch:number,day:string){
  const datesCache=new Map<string,string>();const dayOf=(value?:string)=>{if(!value)return '';let day=datesCache.get(value);if(day===undefined){day=businessDay(value);datesCache.set(value,day);}return day;};
  const scoped=customers.filter(c=>sameBranch(c,branch));const visits=new Map<string,string[]>();const index=buildCustomerLookupIndex(scoped,branch);
  for(const apt of appointments){if(!sameBranch(apt,branch)||apt.status!=='completed')continue;const visitDay=dayOf(apt.date);if(!visitDay||(day&&visitDay>day))continue;const customer=matchCustomerFromIndex(apt,index,branch);if(!customer)continue;const list=visits.get(customer.id)||[];list.push(visitDay);visits.set(customer.id,list);}
  let visited=0,returning=0,gaps=0,intervals=0;
  for(const customer of scoped){const dates=(visits.get(customer.id)||[]).sort();if(dates.length)visited++;if(dates.length>1)returning++;for(let i=1;i<dates.length;i++){gaps+=(Date.parse(dates[i])-Date.parse(dates[i-1]))/86400000;intervals++;}}
  return {total:scoped.length,newCustomers:scoped.filter(c=>dayOf(c.createdAt)===day).length,returning,visited,retention:visited?Math.round(returning/visited*100):0,averageInterval:intervals?Math.round(gaps/intervals):null};
}
export interface RecordedExpense{amount:number|string;expense_type:string;expense_date:string;}
export function recordedExpenses(rows:RecordedExpense[],period:string){
  const result={salaries:0,electricity:0,shopRent:0,materialCost:0,miscCost:0,totalExpenses:0};
  const keys={salary:'salaries',electricity:'electricity',rent:'shopRent',material:'materialCost',misc:'miscCost'} as const;
  for(const row of rows){if(!inPeriod(row.expense_date,period))continue;const key=keys[row.expense_type as keyof typeof keys];if(key)result[key]+=Math.round(money(row.amount)*100);}
  for(const key of Object.keys(result) as Array<keyof typeof result>)result[key]/=100;
  result.totalExpenses=money(result.salaries+result.electricity+result.shopRent+result.materialCost+result.miscCost);return result;
}

/** Quote every CSV field and neutralize spreadsheet formulas in user-entered text. */
export function csvRow(values:unknown[]):string{return values.map(value=>{let text=String(value??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}).join(',');}

/** A local calendar value representing the current India business day, for date pickers. */
export function businessCalendarDate(instant=new Date()):Date{const [year,month,day]=businessDay(instant.toISOString()).split('-').map(Number);return new Date(year,month-1,day,12);}
