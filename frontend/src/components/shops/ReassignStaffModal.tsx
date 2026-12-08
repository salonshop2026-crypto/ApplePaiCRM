import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  ArrowRightLeft,
  Store,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { toast } from 'sonner';
import { ShopRecord, ShopStaff, shopService } from '@/services/shopService';

interface ReassignStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffMember: ShopStaff | null;
  currentShop: ShopRecord;
  allShops: ShopRecord[];
  onSuccess: (updated: ShopStaff) => void;
}

export const ReassignStaffModal: React.FC<ReassignStaffModalProps> = ({
  isOpen,
  onClose,
  staffMember,
  currentShop,
  allShops,
  onSuccess,
}) => {
  const otherShops = allShops.filter(s => String(s.id) !== String(currentShop.id));
  const [targetShopId, setTargetShopId] = useState<string>(otherShops[0]?.id || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!staffMember) return null;

  const targetShop = allShops.find(s => String(s.id) === String(targetShopId));

  const handleReassign = async () => {
    if (!targetShopId) {
      toast.error('Please select a destination shop');
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await shopService.reassignStaffShop(
        staffMember.id,
        currentShop.id,
        targetShopId
      );

      toast.success(
        `${staffMember.name} successfully reassigned from ${currentShop.name} to ${targetShop?.name || 'new shop'}`
      );
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      console.error('Reassign error:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to reassign staff member');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && !isSubmitting && onClose()}>
      <DialogContent className="sm:max-w-md bg-background text-foreground border border-border shadow-xl p-6">
        <DialogHeader className="space-y-2">
          <div className="flex items-center space-x-2 text-primary">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <ArrowRightLeft className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-foreground">
                Reassign Staff Member
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Transfer employee to another predefined shop while preserving all appointment history.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 my-2">
          {/* Employee Info Box */}
          <div className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="h-10 w-10 rounded-full bg-gradient-primary overflow-hidden flex items-center justify-center text-white font-bold text-sm shadow-xs">
                {staffMember.photo ? (
                  <img src={staffMember.photo} alt={staffMember.name} className="h-full w-full object-cover" />
                ) : (
                  staffMember.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-foreground">{staffMember.name}</p>
                <p className="text-xs text-primary font-medium">{staffMember.role}</p>
              </div>
            </div>
            <Badge variant="outline" className="text-[11px] font-semibold">
              Current: {currentShop.name.split('-')[0].trim()}
            </Badge>
          </div>

          {/* Destination Shop Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Select Destination Shop <span className="text-amber-500">*</span>
            </Label>
            <select
              value={targetShopId}
              onChange={e => setTargetShopId(e.target.value)}
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              {otherShops.map(shop => (
                <option key={shop.id} value={shop.id} className="bg-background text-foreground">
                  {shop.name} ({shop.address.split(',')[0]})
                </option>
              ))}
            </select>
          </div>

          {/* Historical Attribution Preservation Assurance */}
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 flex items-start space-x-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
              <span className="font-bold text-emerald-700 dark:text-emerald-300">Data Preservation Guaranteed: </span>
              All completed and past appointments delivered by {staffMember.name} at <strong className="font-extrabold">{currentShop.name}</strong> will remain permanently associated with {currentShop.name}'s revenue and reports.
            </div>
          </div>
        </div>

        <DialogFooter className="pt-2 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="border-slate-300 dark:border-slate-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleReassign}
            disabled={isSubmitting || !targetShopId}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Reassigning...
              </>
            ) : (
              'Confirm Reassignment'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
