import { useState, useEffect, useRef } from 'react';
import { createId } from '@/services/salonDataService';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { format, addDays } from 'date-fns';
import { 
  Loader2, 
  CreditCard, 
  Wallet, 
  Smartphone, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  AlertTriangle,
  CalendarPlus,
  Calendar as CalendarIcon,
  Sparkles,
  ChevronLeft,
  Search,
  X
} from 'lucide-react';
import { PaymentMethod } from '@/contexts/TallyContext';
import { useStaff } from '@/contexts/StaffContext';
import { useServices } from '@/contexts/ServicesContext';
import { useAppointments } from '@/contexts/AppointmentsContext';
import { isStaffSlotBooked } from '@/utils/staffAvailability';
import { toast } from 'sonner';

export type ExtendedPaymentMethod = PaymentMethod | 'cancel' | 'pending' | 'book_next';

export interface NextAppointmentData {
  customerId: string;
  date: string;
  time: string;
  serviceIds: string[];
  employeeId: string;
  total: number;
  notes?: string;
}

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  amount: number;
  appointmentTotal?: number;
  originalTotal?: number;
  alreadyPaid?: number;
  onAdjustFinalPrice?: (finalTotal: number, reason: string) => Promise<void>;
  customerPhone: string;
  customerId?: string;
  customerName?: string;
  currentServiceIds?: string[];
  currentEmployeeId?: string;
  onPaymentComplete: (method: PaymentMethod | 'pending', upiTransactionId?: string, pendingAmount?: number, requestId?: string, collectedAmount?: number) => Promise<void>;
  onCancelAppointment?: () => Promise<void>;
  onBookNextAppointment?: (data: NextAppointmentData) => Promise<void> | void;
}

const DEFAULT_TIME_SLOTS = [
  '09:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '01:00 PM',
  '02:00 PM',
  '03:00 PM',
  '04:00 PM',
  '05:00 PM',
  '06:00 PM',
  '07:00 PM',
  '08:00 PM'
];

export function PaymentDialog({ 
  open, 
  onOpenChange, 
  amount, 
  appointmentTotal,
  originalTotal,
  alreadyPaid = 0,
  onAdjustFinalPrice,
  customerPhone, 
  customerId = '',
  customerName = '',
  currentServiceIds = [],
  currentEmployeeId = '',
  onPaymentComplete,
  onCancelAppointment,
  onBookNextAppointment
}: PaymentDialogProps) {
  const { employees } = useStaff();
  const { services } = useServices();
  const { appointments } = useAppointments();

  const [selectedMethod, setSelectedMethod] = useState<ExtendedPaymentMethod | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'success' | 'cancelled' | 'error' | 'booked_next' | null>(null);
  const [upiId, setUpiId] = useState('');
  const [collectedAmount, setCollectedAmount] = useState(amount);
  const [paymentError, setPaymentError] = useState('');
  const [finalPriceInput, setFinalPriceInput] = useState('');
  const [priceReason, setPriceReason] = useState('');
  const processingRef = useRef(false);
  const paymentRequests = useRef(new Map<string, string>());
  const [pendingAmount, setPendingAmount] = useState<number>(amount);

  // Next Appointment Scheduling State
  const [isBookingNextStep, setIsBookingNextStep] = useState(false);
  const [bookNextAfterPay, setBookNextAfterPay] = useState(false);
  const [nextDate, setNextDate] = useState<Date>(() => addDays(new Date(), 14)); // default 2 weeks ahead
  const [nextTime, setNextTime] = useState<string>('10:00 AM');
  const [nextEmployeeId, setNextEmployeeId] = useState<string>(currentEmployeeId || (employees[0]?.id || '1'));
  const [nextServiceIds, setNextServiceIds] = useState<string[]>(currentServiceIds);
  const [serviceSearch, setServiceSearch] = useState('');
  const [bookedAppointmentInfo, setBookedAppointmentInfo] = useState<{ date: string; time: string } | null>(null);

  useEffect(() => {
    setPendingAmount(amount);
    setCollectedAmount(amount);
    if (currentEmployeeId) setNextEmployeeId(currentEmployeeId);
    if (currentServiceIds && currentServiceIds.length > 0) setNextServiceIds(currentServiceIds);
  }, [amount, currentEmployeeId, currentServiceIds]);

  useEffect(() => {
    if (open) setFinalPriceInput(String(appointmentTotal ?? amount));
  }, [open, appointmentTotal, amount]);

  const handleAdjustFinalPrice = async () => {
    if (!onAdjustFinalPrice || appointmentTotal == null || isProcessing) return;
    const finalPrice = Number(finalPriceInput);
    const servicePrice = originalTotal ?? appointmentTotal;
    if (!finalPriceInput.trim() || !Number.isFinite(finalPrice) || finalPrice <= 0
      || Math.abs(Math.round(finalPrice * 100) - finalPrice * 100) > 0.000001
      || finalPrice > servicePrice || finalPrice < alreadyPaid) {
      toast.error(`Enter a final price from ₹${alreadyPaid} to ₹${servicePrice}, using at most two decimal places.`);
      return;
    }
    if (finalPrice === appointmentTotal) return;
    setIsProcessing(true);
    try {
      await onAdjustFinalPrice(finalPrice, priceReason);
      toast.success(`Final appointment price saved: ₹${finalPrice.toLocaleString('en-IN')}.`);
      if (finalPrice === alreadyPaid) onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Final price could not be saved.');
    } finally {
      setIsProcessing(false);
    }
  };

  const nextServicesData = services.filter(s => nextServiceIds.includes(s.id));
  const nextTotalAmount = nextServicesData.length > 0 
    ? nextServicesData.reduce((sum, s) => sum + (s.price || 0), 0)
    : amount;
  const nextTotalDuration = nextServicesData.reduce((sum, s) => sum + (s.duration || 0), 0);
  const nextServiceNames = nextServicesData.length > 0
    ? nextServicesData.map(s => s.name).join(', ')
    : 'Salon Services';

  const handleConfirmNextAppointment = async () => {
    if (!nextDate) return;

    const formattedDate = format(nextDate, 'yyyy-MM-dd');
    const targetEmployeeId = nextEmployeeId || (employees[0]?.id || '1');

    if (isStaffSlotBooked(appointments, targetEmployeeId, formattedDate, nextTime)) {
      const staffName = employees.find(e => e.id === targetEmployeeId)?.name || 'Stylist';
      toast.error(`${staffName} is already booked at ${nextTime} on ${format(nextDate, 'dd MMM yyyy')}. Please select another time slot.`);
      return;
    }

    try {
      setIsProcessing(true);
      if (onBookNextAppointment) {
        await onBookNextAppointment({
          customerId,
          date: formattedDate,
          time: nextTime,
          serviceIds: nextServiceIds.length > 0 ? nextServiceIds : (currentServiceIds.length > 0 ? currentServiceIds : ['srv-1']),
          employeeId: targetEmployeeId,
          total: nextTotalAmount,
          notes: `Next appointment scheduled during payment for ${customerName || 'customer'}`
        });
      }
      setBookedAppointmentInfo({
        date: format(nextDate, 'EEE, dd MMM yyyy'),
        time: nextTime
      });
      setPaymentStatus('booked_next');
    } catch (err) {
      console.error('Failed to book next appointment:', err);
      setPaymentStatus('error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePayment = async () => {
    if (!selectedMethod || processingRef.current) return;

    if (selectedMethod === 'book_next') {
      setIsBookingNextStep(true);
      return;
    }

    if (onAdjustFinalPrice && appointmentTotal != null && ['cash', 'card', 'upi', 'pending'].includes(selectedMethod)
      && Number(finalPriceInput) !== appointmentTotal) {
      toast.error('Save the final appointment price before recording payment.');
      return;
    }

    processingRef.current = true;
    setPaymentError('');
    try {
      setIsProcessing(true);
      const key = [selectedMethod, collectedAmount, upiId.trim()].join('|');
      const requestId = paymentRequests.current.get(key) || createId();
      paymentRequests.current.set(key, requestId);
      if (['cash', 'card', 'upi'].includes(selectedMethod) && (!Number.isFinite(collectedAmount) || collectedAmount <= 0 || collectedAmount > amount)) {
        throw new Error('Enter the amount actually received, up to the outstanding balance.');
      }

      if (selectedMethod === 'cancel') {
        if (onCancelAppointment) {
          await onCancelAppointment();
        }
        setPaymentStatus('cancelled');
      } else if (selectedMethod === 'pending') {
        const numPending = typeof pendingAmount === 'number' && !isNaN(pendingAmount) ? pendingAmount : amount;
        if (numPending !== amount) throw new Error('The outstanding balance must match the appointment balance.');
        await onPaymentComplete('pending', undefined, numPending, requestId, 0);
        if (bookNextAfterPay) {
          setIsBookingNextStep(true);
          setSelectedMethod('book_next');
        } else {
          setPaymentStatus('success');
        }
      } else if (selectedMethod === 'upi') {
        await onPaymentComplete('upi', upiId.trim() || undefined, undefined, requestId, collectedAmount);
        if (bookNextAfterPay) {
          setIsBookingNextStep(true);
          setSelectedMethod('book_next');
        } else {
          setPaymentStatus('success');
        }
      } else {
        await onPaymentComplete(selectedMethod as PaymentMethod, undefined, undefined, requestId, collectedAmount);
        if (bookNextAfterPay) {
          setIsBookingNextStep(true);
          setSelectedMethod('book_next');
        } else {
          setPaymentStatus('success');
        }
      }
    } catch (error) {
      console.error('Payment / Action failed:', error);
      setPaymentError(error instanceof Error ? error.message : 'Payment was not confirmed. Check the connection before retrying.');
      setPaymentStatus('error');
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    setTimeout(() => {
      setSelectedMethod(null);
      setPaymentStatus(null);
      setUpiId('');
      setPendingAmount(amount);
      setIsBookingNextStep(false);
      setBookNextAfterPay(false);
      setBookedAppointmentInfo(null);
    }, 300);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>Complete Payment & Action</span>
            {isBookingNextStep && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                Book Next Visit
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {!paymentStatus && !isBookingNextStep && (
              <span className="font-medium">
                Customer: <strong className="text-foreground">{customerName || 'Customer'}</strong> ({customerPhone}) • Total amount: <strong className="text-foreground">₹{amount.toLocaleString('en-IN')}</strong>
              </span>
            )}
            {isBookingNextStep && (
              <span>Schedule future appointment for <strong className="text-foreground">{customerName || 'Customer'}</strong></span>
            )}
          </DialogDescription>
        </DialogHeader>

        {!paymentStatus && (
          <div className="space-y-4">
            {onAdjustFinalPrice && appointmentTotal != null && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-3 space-y-2 dark:border-amber-800 dark:bg-amber-950/20">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Original service price</span>
                  <span>₹{(originalTotal ?? appointmentTotal).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Current final price</span>
                  <span>₹{appointmentTotal.toLocaleString('en-IN')}</span>
                </div>
                <Label htmlFor="appointment-final-price">Final price after discount (₹)</Label>
                <Input id="appointment-final-price" type="number" min={Math.max(0.01, alreadyPaid)}
                  max={originalTotal ?? appointmentTotal} step="0.01" inputMode="decimal"
                  value={finalPriceInput} disabled={isProcessing}
                  onChange={event => setFinalPriceInput(event.target.value)} />
                <Input aria-label="Discount reason" placeholder="Discount reason (optional)"
                  maxLength={500} value={priceReason} disabled={isProcessing}
                  onChange={event => setPriceReason(event.target.value)} />
                {Number(finalPriceInput) < (originalTotal ?? appointmentTotal) && Number(finalPriceInput) > 0 && (
                  <p className="text-xs text-amber-800 dark:text-amber-200">
                    Discount: ₹{((originalTotal ?? appointmentTotal) - Number(finalPriceInput)).toLocaleString('en-IN')}
                    {' · '}Already paid: ₹{alreadyPaid.toLocaleString('en-IN')}
                  </p>
                )}
                <Button type="button" variant="outline" className="w-full" disabled={isProcessing || Number(finalPriceInput) === appointmentTotal}
                  onClick={() => void handleAdjustFinalPrice()}>
                  {isProcessing ? 'Saving final price…' : 'Save Final Price Before Payment'}
                </Button>
              </div>
            )}
            {/* 6 Options Grid */}
            <div className="grid grid-cols-3 gap-2.5">
              {/* Cash */}
              <Button
                type="button"
                variant={selectedMethod === 'cash' ? 'default' : 'outline'}
                className="h-20 flex-col gap-1 text-xs cursor-pointer"
                onClick={() => {
                  setSelectedMethod('cash');
                  setIsBookingNextStep(false);
                }}
              >
                <Wallet className="h-5 w-5 text-emerald-500" />
                <span>Cash</span>
              </Button>

              {/* Card */}
              <Button
                type="button"
                variant={selectedMethod === 'card' ? 'default' : 'outline'}
                className="h-20 flex-col gap-1 text-xs cursor-pointer"
                onClick={() => {
                  setSelectedMethod('card');
                  setIsBookingNextStep(false);
                }}
              >
                <CreditCard className="h-5 w-5 text-blue-500" />
                <span>Card</span>
              </Button>

              {/* UPI */}
              <Button
                type="button"
                variant={selectedMethod === 'upi' ? 'default' : 'outline'}
                className="h-20 flex-col gap-1 text-xs cursor-pointer"
                onClick={() => {
                  setSelectedMethod('upi');
                  setIsBookingNextStep(false);
                }}
              >
                <Smartphone className="h-5 w-5 text-purple-500" />
                <span>UPI</span>
              </Button>

              {/* Cancel Appointment Card */}
              <Button
                type="button"
                variant={selectedMethod === 'cancel' ? 'destructive' : 'outline'}
                className={`h-20 flex-col gap-1 text-xs cursor-pointer ${
                  selectedMethod === 'cancel' 
                    ? 'bg-rose-600 text-white' 
                    : 'border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                }`}
                onClick={() => {
                  setSelectedMethod('cancel');
                  setIsBookingNextStep(false);
                }}
              >
                <XCircle className="h-5 w-5 text-rose-500" />
                <span className="text-[11px] font-semibold">Cancel Appt</span>
              </Button>

              {/* Pending Payment Card */}
              <Button
                type="button"
                variant={selectedMethod === 'pending' ? 'default' : 'outline'}
                className={`h-20 flex-col gap-1 text-xs cursor-pointer ${
                  selectedMethod === 'pending'
                    ? 'bg-amber-600 text-white'
                    : 'border-amber-200 dark:border-amber-900 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                }`}
                onClick={() => {
                  setSelectedMethod('pending');
                  setIsBookingNextStep(false);
                }}
              >
                <Clock className="h-5 w-5 text-amber-500" />
                <span className="text-[11px] font-semibold">Pending Payment</span>
              </Button>

              {/* Book Next Appointment Card */}
              <Button
                type="button"
                variant={selectedMethod === 'book_next' ? 'default' : 'outline'}
                className={`h-20 flex-col gap-1 text-xs cursor-pointer transition-all ${
                  selectedMethod === 'book_next'
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md ring-2 ring-indigo-500/30'
                    : 'border-indigo-200 dark:border-indigo-900 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                onClick={() => {
                  setSelectedMethod('book_next');
                  setIsBookingNextStep(true);
                }}
              >
                <CalendarPlus className="h-5 w-5 text-indigo-500" />
                <span className="text-[11px] font-bold">Book Next Appt</span>
              </Button>
            </div>

            {selectedMethod && ['cash', 'card', 'upi'].includes(selectedMethod) && (
              <div className="space-y-2">
                <Label htmlFor="received-amount">Amount actually received</Label>
                <Input id="received-amount" type="number" min="0.01" max={amount} step="0.01"
                  value={collectedAmount} disabled={isProcessing}
                  onChange={event => setCollectedAmount(Number(event.target.value))} />
                <p className="text-xs text-muted-foreground">Record a partial payment or the full outstanding balance. Confirm receipt of funds before recording.</p>
              </div>
            )}
            {/* UPI transaction reference */}
            {selectedMethod === 'upi' && !isBookingNextStep && (
              <div className="space-y-2 bg-muted/40 p-3 rounded-lg border">
                <p className="text-xs text-muted-foreground">
                  Record funds already received through UPI. This screen does not initiate or verify a bank transfer.
                </p>
                <Input
                  placeholder="Actual UPI transaction reference (optional)"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="text-xs"
                />
              </div>
            )}

            {/* Pending Payment Input */}
            {selectedMethod === 'pending' && !isBookingNextStep && (
              <div className="space-y-2 bg-amber-50 dark:bg-amber-950/30 p-3 rounded-lg border border-amber-200 dark:border-amber-800">
                <Label className="text-xs font-bold text-amber-800 dark:text-amber-200">
                  Outstanding Balance (₹)
                </Label>
                <Input
                  type="number"
                  min="1"
                  max={amount}
                  value={pendingAmount}
                  readOnly
                  onChange={(e) => setPendingAmount(Number(e.target.value))}
                  placeholder="Enter pending amount"
                  className="text-sm bg-white dark:bg-gray-900 font-bold"
                />
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  This pending amount will be recorded on the customer's profile card.
                </p>
              </div>
            )}

            {/* Cancel Appointment Warning */}
            {selectedMethod === 'cancel' && !isBookingNextStep && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/30 rounded-lg border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Cancel this appointment?</p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                    The appointment will be marked red and excluded from total revenue statistics.
                  </p>
                </div>
              </div>
            )}

            {/* Book Next Appointment Checkbox for cash/card/upi/pending */}
            {['cash', 'card', 'upi', 'pending'].includes(selectedMethod || '') && !isBookingNextStep && (
              <div className="flex items-center space-x-2 pt-1 pb-1 px-1 bg-indigo-50/50 dark:bg-indigo-950/20 p-2.5 rounded-lg border border-indigo-100 dark:border-indigo-900/50">
                <Checkbox 
                  id="book-next-after-pay" 
                  checked={bookNextAfterPay} 
                  onCheckedChange={(checked) => setBookNextAfterPay(Boolean(checked))}
                />
                <label 
                  htmlFor="book-next-after-pay" 
                  className="text-xs font-medium cursor-pointer flex items-center gap-1.5 text-foreground select-none"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Also schedule next appointment for this customer</span>
                </label>
              </div>
            )}

            {/* Calendar & Next Appointment Form */}
            {(selectedMethod === 'book_next' || isBookingNextStep) && (
              <div className="space-y-4 pt-3 border-t">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400">
                      <CalendarPlus className="h-4 w-4" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold text-foreground">
                        Select Next Appointment Date
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        For {customerName || 'Customer'}
                      </p>
                    </div>
                  </div>
                  {nextDate && (
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      {format(nextDate, 'EEE, dd MMM yyyy')}
                    </span>
                  )}
                </div>

                {/* Calendar Component */}
                <div className="border rounded-xl p-1 bg-card flex justify-center shadow-inner">
                  <Calendar
                    mode="single"
                    selected={nextDate}
                    onSelect={(date) => date && setNextDate(date)}
                    disabled={{ before: new Date() }}
                    initialFocus
                    className="rounded-lg"
                  />
                </div>

                {/* Time Slot Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold flex items-center gap-1 text-foreground">
                      <Clock className="h-3.5 w-3.5 text-amber-500" />
                      Select Time Slot
                    </Label>
                    <span className="text-[10px] text-muted-foreground">Red = Booked</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    {DEFAULT_TIME_SLOTS.map((slot) => {
                      const isSelected = nextTime === slot;
                      const formattedDate = nextDate ? format(nextDate, 'yyyy-MM-dd') : '';
                      const targetEmployeeId = nextEmployeeId || (employees[0]?.id || '1');
                      const isBooked = isStaffSlotBooked(appointments, targetEmployeeId, formattedDate, slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={isBooked || isProcessing}
                          onClick={() => setNextTime(slot)}
                          className={`py-1.5 px-1 text-[11px] rounded-lg border font-semibold transition-all flex flex-col items-center justify-center ${
                            isBooked
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 opacity-80 cursor-not-allowed'
                              : isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm cursor-pointer'
                              : 'bg-muted/40 hover:bg-muted border-border text-foreground cursor-pointer'
                          }`}
                        >
                          <span>{slot}</span>
                          {isBooked && (
                            <span className="text-[8px] font-semibold text-rose-600 dark:text-rose-400">
                              Occupied
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Staff Assignment */}
                <div className="space-y-1 pt-1">
                  <Label className="text-xs font-semibold text-foreground">Assigned Stylist</Label>
                  <Select value={nextEmployeeId} onValueChange={setNextEmployeeId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Select Stylist" />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((emp) => (
                        <SelectItem key={emp.id} value={emp.id} className="text-xs">
                          {emp.name} ({emp.role})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Dynamic Customizable Service Picker */}
                <div className="space-y-2 pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">
                      Custom Services ({nextServicesData.length})
                    </Label>
                    <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      Total: ₹{nextTotalAmount} • {nextTotalDuration} mins
                    </span>
                  </div>

                  {/* Selected Service Chips with remove button */}
                  <div className="flex flex-wrap gap-1 p-1 bg-muted/30 border border-border rounded-lg min-h-[34px] max-h-[75px] overflow-y-auto scrollbar-thin">
                    {nextServicesData.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1 text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 rounded-md px-2 py-0.5"
                      >
                        <span className="truncate max-w-[120px]">{s.name} (₹{s.price})</span>
                        <button
                          type="button"
                          onClick={() => setNextServiceIds(nextServiceIds.filter((id) => id !== s.id))}
                          className="text-indigo-600 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-100 cursor-pointer"
                          title="Remove service"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                    {nextServicesData.length === 0 && (
                      <p className="text-[11px] text-muted-foreground p-1">No services selected.</p>
                    )}
                  </div>

                  {/* Search & Add services list */}
                  <div className="space-y-1">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={serviceSearch}
                        onChange={(e) => setServiceSearch(e.target.value)}
                        placeholder="Search salon catalog to add services..."
                        className="h-7 text-xs pl-8 bg-background"
                      />
                    </div>
                    <div className="max-h-[90px] overflow-y-auto border border-border rounded-lg p-1 space-y-0.5 bg-background scrollbar-thin">
                      {services
                        .filter(
                          (s) =>
                            s.isActive !== false &&
                            (s.name.toLowerCase().includes(serviceSearch.toLowerCase()) ||
                              s.category.toLowerCase().includes(serviceSearch.toLowerCase()))
                        )
                        .slice(0, 15)
                        .map((service) => {
                          const isChecked = nextServiceIds.includes(service.id);
                          return (
                            <label
                              key={service.id}
                              className="flex items-center justify-between text-xs p-1 rounded hover:bg-muted/50 cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setNextServiceIds([...nextServiceIds, service.id]);
                                    } else {
                                      setNextServiceIds(nextServiceIds.filter((id) => id !== service.id));
                                    }
                                  }}
                                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                                />
                                <span className="font-medium text-[11px] text-foreground truncate max-w-[150px]">
                                  {service.name}
                                </span>
                              </div>
                              <span className="font-bold text-[10px] text-muted-foreground shrink-0">
                                ₹{service.price} • {service.duration}m
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                </div>

                {/* Book Next Appointment Confirm Button */}
                <Button
                  type="button"
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-10 shadow-md cursor-pointer mt-2"
                  disabled={!nextDate || isProcessing}
                  onClick={handleConfirmNextAppointment}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Scheduling Appointment...
                    </>
                  ) : (
                    <>
                      <CalendarPlus className="mr-2 h-4 w-4" />
                      Confirm Next Appointment on {nextDate ? format(nextDate, 'dd MMM yyyy') : ''} ({nextTime}) • ₹{nextTotalAmount}
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Standard Payment / Cancellation Submit Button when not in standalone Book Next mode */}
            {selectedMethod && selectedMethod !== 'book_next' && !isBookingNextStep && (
              <Button
                type="button"
                className={`w-full mt-3 font-bold cursor-pointer ${
                  selectedMethod === 'cancel' 
                    ? 'bg-rose-600 hover:bg-rose-700 text-white' 
                    : selectedMethod === 'pending'
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-primary hover:bg-primary/90'
                }`}
                disabled={!selectedMethod || isProcessing}
                onClick={handlePayment}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : selectedMethod === 'cancel' ? (
                  'Confirm Cancellation'
                ) : selectedMethod === 'pending' ? (
                  `Save Pending Payment (₹${(pendingAmount || amount).toLocaleString('en-IN')})`
                ) : (
                  `Record ₹${collectedAmount.toLocaleString('en-IN')}${bookNextAfterPay ? ' & Schedule Next' : ''}`
                )}
              </Button>
            )}
          </div>
        )}

        {/* Status: Booked Next Appointment */}
        {paymentStatus === 'booked_next' && (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <div className="h-12 w-12 rounded-full bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center mb-3">
              <CalendarPlus className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h3 className="text-base font-bold text-foreground">Next Appointment Booked!</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              Successfully scheduled for <strong className="text-foreground">{customerName || 'Customer'}</strong> on{' '}
              <strong className="text-indigo-600 dark:text-indigo-400">{bookedAppointmentInfo?.date}</strong> at{' '}
              <strong className="text-foreground">{bookedAppointmentInfo?.time}</strong>.
            </p>
            <Button className="mt-4 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white" onClick={handleClose}>
              Done
            </Button>
          </div>
        )}

        {/* Status: Success */}
        {paymentStatus === 'success' && (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-500 mb-3" />
            <h3 className="text-base font-bold text-foreground">Payment Recorded!</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {selectedMethod === 'pending'
                ? `Pending payment of ₹${pendingAmount.toLocaleString('en-IN')} added to customer profile.`
                : 'Payment recorded successfully.'}
            </p>
            <div className="flex items-center gap-2 mt-4">
              <Button variant="outline" className="text-xs font-bold" onClick={handleClose}>
                Done
              </Button>
              <Button 
                className="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5"
                onClick={() => {
                  setPaymentStatus(null);
                  setIsBookingNextStep(true);
                  setSelectedMethod('book_next');
                }}
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Book Next Visit
              </Button>
            </div>
          </div>
        )}

        {/* Status: Cancelled */}
        {paymentStatus === 'cancelled' && (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <XCircle className="h-12 w-12 text-rose-500 mb-3" />
            <h3 className="text-base font-bold text-rose-600">Appointment Cancelled</h3>
            <p className="text-xs text-muted-foreground mt-1">
              The appointment has been cancelled and excluded from revenue totals.
            </p>
            <Button className="mt-4 text-xs font-bold" onClick={handleClose}>
              Done
            </Button>
          </div>
        )}

        {/* Status: Error */}
        {paymentStatus === 'error' && (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <XCircle className="h-12 w-12 text-rose-500 mb-3" />
            <h3 className="text-base font-bold text-rose-600">Action Failed</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {paymentError || 'The action was not confirmed. Refresh before collecting more money.'}
            </p>
            <Button variant="outline" className="mt-4 text-xs font-bold" onClick={() => setPaymentStatus(null)}>
              Retry same request
            </Button>
            <Button variant="outline" className="mt-4 text-xs font-bold" onClick={handleClose}>
              Close
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
