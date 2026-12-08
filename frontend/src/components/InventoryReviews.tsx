import React, {useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext-Loginpage';
import {useInventory,type InventoryItem} from '@/contexts/InventoryContext';
import {usePurchases,type Purchase} from '@/contexts/PurchasesContext';
import {createId} from '@/services/salonDataService';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {toast} from 'sonner';

export function InventoryStockReview({item}:{item:InventoryItem}) {
  const {user}=useAuth(); const {reviewItemStock}=useInventory();
  const [stock,setStock]=useState(item.stock),[opened,setOpened]=useState(item.inUseStock),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
  const request=useRef(createId()), pending=useRef(false), version=useRef(item.stockVersion);
  if(user?.role!=='ADMIN')return <p className="text-sm">{item.name}: administrator physical stock review required.</p>;
  return <form className="border rounded p-3 space-y-2" onSubmit={async e=>{e.preventDefault();if(pending.current||!confirmed||note.trim().length<10)return;pending.current=true;setBusy(true);try{await reviewItemStock(item.id,stock,opened,note,{requestId:request.current,expectedVersion:version.current});toast.success('Physical stock baseline saved.');}catch(error){toast.error(error instanceof Error?error.message:'Review failed.');}finally{pending.current=false;setBusy(false);}}}>
    <p className="font-semibold">{item.name} ({item.unit})</p>
    <Label>Counted available stock<Input type="number" min="0" step="0.001" value={stock} onChange={e=>setStock(Number(e.target.value))}/></Label>
    <Label>Counted opened stock<Input type="number" min="0" step="0.001" value={opened} onChange={e=>setOpened(Number(e.target.value))}/></Label>
    <Label>Review note<Input required minLength={10} value={note} onChange={e=>setNote(e.target.value)}/></Label>
    <Label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I verified these physical counts. Existing opened batches will be replaced by this baseline.</Label>
    <Button disabled={busy||!confirmed||note.trim().length<10}>Save verified counts</Button>
  </form>;
}
export function HistoricalPurchaseReview({purchase}:{purchase:Purchase}) {
  const {user}=useAuth(); const {reviewPurchase}=usePurchases();
  const [choice,setChoice]=useState(''),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
  const request=useRef(createId()),pending=useRef(false),version=useRef(purchase.stockVersion);
  if(user?.role!=='ADMIN')return <p className="text-sm">Invoice {purchase.invoiceNumber}: administrator receipt review required.</p>;
  return <form className="border rounded p-3 space-y-2" onSubmit={async e=>{e.preventDefault();if(pending.current||!confirmed||!choice||note.trim().length<10)return;pending.current=true;setBusy(true);try{await reviewPurchase(purchase.id,choice==='counted',note,{requestId:request.current,expectedVersion:version.current});toast.success('Historical receipt reviewed.');}catch(error){toast.error(error instanceof Error?error.message:'Review failed.');}finally{pending.current=false;setBusy(false);}}}>
    <p className="font-semibold">{purchase.supplierName} — {purchase.invoiceNumber}</p>
    <Label>Were these goods already included in the verified stock count?<select className="block border rounded p-2" required value={choice} onChange={e=>setChoice(e.target.value)}><option value="">Choose after checking records</option><option value="counted">Yes, already counted (do not add again)</option><option value="not-counted">No, not counted (add when fully paid)</option></select></Label>
    <Label>Original invoice / receipt evidence<Input required minLength={10} value={note} onChange={e=>setNote(e.target.value)}/></Label>
    <Label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked this invoice against the physical stock baseline.</Label>
    <Button disabled={busy||!confirmed||!choice||note.trim().length<10}>Confirm receipt review</Button>
  </form>;
}
