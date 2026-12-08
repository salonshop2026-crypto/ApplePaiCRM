import React,{useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {useInventory} from '@/contexts/InventoryContext';
import {useAuth} from '@/contexts/AuthContext-Loginpage';
import {type AppointmentMaterialUsage} from '@/contexts/AppointmentsContext';
import {createId} from '@/services/salonDataService';
import {toast} from 'sonner';
interface MaterialSelectionModalProps {
  open:boolean; onOpenChange:(open:boolean)=>void; appointmentId:string; customerName?:string; stylistName?:string;
  initialMaterials?:AppointmentMaterialUsage[];initialRevision?:number;requiresReview?:boolean;
}
type Selection={materialId:string;quantity:number;source:'available'|'in_use'};
export function MaterialSelectionModal({open,onOpenChange,appointmentId,customerName='Customer',stylistName='Staff',initialMaterials=[],initialRevision=0,requiresReview=false}:MaterialSelectionModalProps){
  const {items,recordAppointmentMaterialUsage,reviewMaterialUsage}=useInventory();const {user}=useAuth();
  const [selected,setSelected]=useState<Selection[]>([]),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false);
  const initialized=useRef(''),request=useRef(createId()),revision=useRef(0),pending=useRef(false),historical=useRef(false);
  useEffect(()=>{
    if(!open){initialized.current='';return;}
    if(initialized.current===appointmentId)return;
    initialized.current=appointmentId;request.current=createId();revision.current=initialRevision;historical.current=requiresReview;
    setSelected(initialMaterials.map(m=>({materialId:m.materialId,quantity:m.quantity,source:m.source||'available'})));setSearch('');setNote('');setConfirmed(false);
  },[open,appointmentId,initialRevision,requiresReview,initialMaterials]);
  const save=async()=>{
    if(pending.current)return;
    if(selected.some(line=>!Number.isFinite(line.quantity)||line.quantity<=0)){toast.error('Enter a positive quantity for each selected material.');return;}
    if(historical.current&&(user?.role!=='ADMIN'||note.trim().length<10||!confirmed)){toast.error('Administrator verification and a review note are required.');return;}
    if(!historical.current&&initialMaterials.some(old=>!selected.some(line=>line.materialId===old.materialId)||selected.some(line=>line.materialId===old.materialId&&line.quantity<old.quantity))&&!window.confirm('This corrects a mistaken usage entry and restores its quantity to stock. Confirm that the removed quantity was not actually consumed.'))return;
    pending.current=true;setBusy(true);
    try{
      if(historical.current){await reviewMaterialUsage(appointmentId,selected,note,{requestId:request.current,expectedVersion:revision.current});toast.success('Historical usage baseline saved without moving stock.');}
      else{await recordAppointmentMaterialUsage(appointmentId,selected,initialMaterials,stylistName,{requestId:request.current,expectedVersion:revision.current});toast.success('Material quantities saved.');}
      onOpenChange(false);
    }catch(error){toast.error(error instanceof Error?error.message:'Material usage could not be saved.');}finally{pending.current=false;setBusy(false);}
  };
  const visible=items.filter(item=>[item.name,item.brand,item.sku,item.category].some(value=>value?.toLowerCase().includes(search.toLowerCase())));
  const missing=selected.filter(line=>!items.some(item=>item.id===line.materialId));
  return <Dialog open={open} onOpenChange={value=>{if(!pending.current)onOpenChange(value);}}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Materials used</DialogTitle><DialogDescription>{customerName} · {stylistName}. Enter quantities in each product’s inventory unit. Add new products through Inventory.</DialogDescription></DialogHeader>
    {historical.current&&<div className="rounded border border-amber-500 p-3 space-y-2"><p>Historical usage needs review. Confirm the original quantities against the verified physical stock baseline. Saving this baseline does not deduct or restore stock.</p>{user?.role==='ADMIN'?<><Label>Review note<Input value={note} onChange={e=>setNote(e.target.value)} minLength={10}/></Label><Label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I verified these entries against the stock baseline and original records.</Label></>:<p>An administrator must complete this review.</p>}</div>}
    <Input placeholder="Search name, brand, SKU or category" value={search} onChange={e=>setSearch(e.target.value)}/>
    {missing.map(line=><div key={line.materialId} className="border p-2">Unavailable historical material: {line.materialId}<Button variant="outline" onClick={()=>setSelected(prev=>prev.filter(row=>row.materialId!==line.materialId))}>Remove unverified entry</Button></div>)}
    <div className="space-y-3">{visible.map(item=>{const line=selected.find(row=>row.materialId===item.id);return <div key={item.id} className="rounded border p-3 space-y-2"><Label className="flex gap-2"><input type="checkbox" checked={!!line} disabled={busy||!!item.stockReviewRequired} onChange={e=>setSelected(prev=>e.target.checked?[...prev,{materialId:item.id,quantity:1,source:'available'}]:prev.filter(row=>row.materialId!==item.id))}/>{item.name} ({item.unit})</Label><p className="text-xs">Available: {item.stock} · Opened: {item.inUseStock}{item.stockReviewRequired?' · Physical stock review required':''}</p>{line&&<div className="flex gap-3"><Label>Quantity<Input type="number" min="0.001" step="0.001" disabled={busy} value={line.quantity} onChange={e=>setSelected(prev=>prev.map(row=>row.materialId===item.id?{...row,quantity:Number(e.target.value)}:row))}/></Label><Label>Stock source<select className="block border rounded p-2" disabled={busy} value={line.source} onChange={e=>setSelected(prev=>prev.map(row=>row.materialId===item.id?{...row,source:e.target.value as Selection['source']}:row))}><option value="available">Available stock</option><option value="in_use">Opened stock</option></select></Label></div>}</div>;})}</div>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>onOpenChange(false)}>Cancel</Button><Button disabled={busy||(historical.current&&(user?.role!=='ADMIN'||!confirmed||note.trim().length<10))} onClick={()=>void save()}>{busy?'Saving…':historical.current?'Verify historical usage':'Save quantities'}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
