import { useMemo, useRef, useState } from 'react';
import type { Appointment } from '@/contexts/AppointmentsContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useTally } from '@/contexts/TallyContext';
import { createId } from '@/services/salonDataService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';

export function HistoricalPaymentReview({ appointment }: { appointment: Appointment }) {
  const { user } = useAuth();
  const { tallyItems, reconcileAppointmentPayment } = useTally();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestIds = useRef(new Map<string, string>());
  const submitting = useRef(false);
  const receipts = useMemo(() => tallyItems.filter(item => !item.appointmentId && item.paymentStatus === 'completed'
    && Number(item.shopId) === Number(appointment.shopId)), [tallyItems, appointment.shopId]);
  const total = receipts.filter(item => selected.includes(item.id)).reduce((sum, item) => sum + item.totalCost, 0);
  if (!appointment.paymentReconciliationRequired) return null;
  return <div className="rounded-lg border border-amber-400 p-3 text-xs space-y-2">
    <p>Historical payment needs review. Further collection is blocked until an administrator verifies the original receipts.</p>
    {user?.role === 'ADMIN' && <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Review historical payment</Button>}
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Review historical payment</DialogTitle>
          <DialogDescription>Select only receipts verified against this appointment. Nothing is selected automatically. This records a review, not a new payment.</DialogDescription></DialogHeader>
        <p className="text-sm">Invoice: ₹{appointment.total.toLocaleString('en-IN')} · {appointment.customerName || appointment.customerId} · {appointment.date} {appointment.time}</p>
        <div className="max-h-60 overflow-auto space-y-2">
          {receipts.map(receipt => <label key={receipt.id} className="flex gap-2 border rounded p-2 text-xs">
            <input type="checkbox" disabled={busy} checked={selected.includes(receipt.id)} onChange={event => setSelected(prev => event.target.checked ? [...prev, receipt.id] : prev.filter(id => id !== receipt.id))} />
            <span>{receipt.customerName} · ₹{receipt.totalCost.toLocaleString('en-IN')} · {receipt.date} {receipt.time} · {receipt.staffName}<br />Receipt ID: {receipt.id}</span>
          </label>)}
          {!receipts.length && <p className="text-xs">No unlinked paid receipts are loaded for this branch. Check historical records before confirming an unpaid balance.</p>}
        </div>
        <p className="text-sm">Verified paid: ₹{total.toLocaleString('en-IN')} · Outstanding: ₹{Math.max(0, appointment.total - total).toLocaleString('en-IN')}</p>
        <Input disabled={busy} value={note} onChange={event => setNote(event.target.value)} placeholder="Explain how you verified the historical payment (10+ characters)" />
        <label className="flex gap-2 text-xs"><input type="checkbox" disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I verified these receipts, or independently confirmed that no payment was collected when selecting none.</label>
        <Button disabled={busy || !confirmed || note.trim().length < 10 || total > appointment.total} onClick={async () => {
          if (submitting.current) return;
          submitting.current = true; setBusy(true);
          const key = [appointment.id, [...selected].sort().join(','), note.trim()].join('|');
          const requestId = requestIds.current.get(key) || createId(); requestIds.current.set(key, requestId);
          try {
            await reconcileAppointmentPayment(appointment.id, selected, note.trim(), requestId);
            toast.success('Historical payment review saved. No new revenue was added.'); setOpen(false);
          } catch (error) { toast.error(error instanceof Error ? error.message : 'Review was not confirmed.'); }
          finally { submitting.current = false; setBusy(false); }
        }}>{busy ? 'Saving review…' : selected.length ? 'Link verified receipts' : 'Confirm unpaid invoice'}</Button>
      </DialogContent>
    </Dialog>
  </div>;
}
