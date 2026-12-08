import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Star, Clock, Calendar, Check, User, AlertCircle, ArrowRight } from "lucide-react";
import { format } from 'date-fns';
import { cn } from "@/lib/utils";
import { useSidebarCollapsed, getFloatingBarPositionClasses } from "@/hooks/useSidebarCollapsed";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from "@/components/ui/dialog";
import { useAppointments } from "@/contexts/AppointmentsContext";
import { useStaff } from "@/contexts/StaffContext";
import { useAttendance } from "@/contexts/AttendanceContext";
import { isStaffMarkedAbsent } from "@/utils/attendanceBooking";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import { isStaffSlotBooked } from "@/utils/staffAvailability";
import { getActiveShopIdSync } from "@/services/salonDataService";
import { toast } from "sonner";

const timeSlots = [
  { display: "9-10 AM", start: "9:00 AM" },
  { display: "10-11 AM", start: "10:00 AM" },
  { display: "11-12 PM", start: "11:00 AM" },
  { display: "12-1 PM", start: "12:00 PM" },
  { display: "1-2 PM", start: "1:00 PM" },
  { display: "2-3 PM", start: "2:00 PM" },
  { display: "3-4 PM", start: "3:00 PM" },
  { display: "4-5 PM", start: "4:00 PM" },
  { display: "5-6 PM", start: "5:00 PM" },
  { display: "6-7 PM", start: "6:00 PM" },
  { display: "7-8 PM", start: "7:00 PM" },
  { display: "8-9 PM", start: "8:00 PM" },
  { display: "9-10 PM", start: "9:00 PM" },
  { display: "10-11 PM", start: "10:00 PM" },
  { display: "11-12 AM", start: "11:00 PM" }
];

interface StaffAndTimeSelectorProps {
  selectedEmployee: string | null;
  selectedTime: string | null;
  selectedDate?: Date;
  onEmployeeSelect: (employeeId: string) => void;
  onTimeSelect: (time: string) => void;
  onDateChange?: (date: Date) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StaffAndTimeSelector({
  selectedEmployee,
  selectedTime,
  selectedDate,
  onEmployeeSelect,
  onTimeSelect,
  onDateChange,
  onBack,
  onNext
}: StaffAndTimeSelectorProps) {
  const { appointments } = useAppointments();
  const { employees } = useStaff();
  const { records: attendanceRecords } = useAttendance();
  const { user } = useAuth();
  const isStaff = user?.role === 'STAFF' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
  const isManager = !isStaff && (user?.role === 'MANAGER' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/manager')));
  const targetShopId = isStaff
    ? String(user?.shopId || getActiveShopIdSync() || '1')
    : isManager
      ? String(user?.shopId || getActiveShopIdSync() || '2')
      : String(getActiveShopIdSync() || '1');
  const currentStaffId = isStaff ? user?.staffId || null : null;

  const isSidebarCollapsed = useSidebarCollapsed();
  const [selectedStaff, setSelectedStaff] = useState<string | null>(selectedEmployee);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(selectedTime);
  const [isMobileModalOpen, setIsMobileModalOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth < 768 : false;
  });

  // Track viewport resize to strictly enforce desktop invariance
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileViewport(mobile);
      if (!mobile) {
        setIsMobileModalOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Keep internal selection in sync with parent props
  useEffect(() => {
    setSelectedStaff(selectedEmployee);
  }, [selectedEmployee]);

  useEffect(() => {
    setSelectedSlot(selectedTime);
  }, [selectedTime]);
  
  // Filter to only show available staff. If user is STAFF, restrict exclusively to their own profile. If MANAGER, restrict to assigned shop.
  const availableStaff = employees.filter(emp => {
    if (!emp.available) return false;
    if (isStaff) {
      return Boolean(currentStaffId) && String(emp.id) === String(currentStaffId)
        && String(emp.shopId) === targetShopId;
    }
    if (isManager) {
      return String(emp.shopId || '1') === targetShopId;
    }
    return true;
  });

  const selectedStaffObj = availableStaff.find(s => s.id === selectedStaff);
  const bookingDate = format(selectedDate || new Date(), 'yyyy-MM-dd');
  const isAbsent = (employeeId: string) => isStaffMarkedAbsent(attendanceRecords, employeeId, bookingDate, targetShopId);

  useEffect(() => {
    if (selectedStaff && isAbsent(selectedStaff)) {
      setSelectedStaff(null);
      setSelectedSlot(null);
      onEmployeeSelect('');
      onTimeSelect('');
      setIsMobileModalOpen(false);
    }
  }, [attendanceRecords, bookingDate, selectedStaff]);

  // Ensure staff member's own staffId is automatically selected
  useEffect(() => {
    if (isStaff && currentStaffId && !isAbsent(currentStaffId)) {
      if (selectedStaff !== currentStaffId) {
        setSelectedStaff(currentStaffId);
        onEmployeeSelect(currentStaffId);
      }
    }
  }, [isStaff, currentStaffId, attendanceRecords, bookingDate]);

  // Check if a time slot is booked for selectedDate using unified availability engine
  const isSlotBooked = (employeeId: string, timeSlot: string) => {
    const targetDate = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
    return isStaffSlotBooked(appointments, employeeId, targetDate, timeSlot);
  };

  const handleStaffCardClick = (employeeId: string) => {
    if (isStaff) return;
    if (isAbsent(employeeId)) return;
    const isDifferent = selectedStaff !== employeeId;
    setSelectedStaff(employeeId);
    onEmployeeSelect(employeeId);
    // Reset selected time when changing staff member
    if (isDifferent) {
      setSelectedSlot(null);
      onTimeSelect('');
    }
    // Only open mobile modal on mobile viewports (<768px)
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileModalOpen(true);
    }
  };

  const handleStaffSelect = (employeeId: string) => {
    handleStaffCardClick(employeeId);
  };

  const handleTimeSelect = (time: string) => {
    setSelectedSlot(time);
    onTimeSelect(time);
  };

  const handleNext = () => {
    if (selectedStaff && selectedSlot && !isAbsent(selectedStaff)) {
      onNext();
    }
  };

  const handleMobileNext = () => {
    if (selectedStaff && isAbsent(selectedStaff)) {
      toast.error('This staff member is absent on the selected date.');
      return;
    }
    if (!selectedStaff) {
      toast.error('Please select a staff member');
      return;
    }
    if (!selectedSlot) {
      toast.error('Please select an available time slot');
      return;
    }
    setIsMobileModalOpen(false);
    onNext();
  };

  const selectedStaffMember = employees.find(e => e.id === selectedStaff);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Staff List */}
        <div className="lg:col-span-1 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm sm:text-base">{isStaff ? 'Assigned to You' : 'Select Staff'}</h3>
            {!isStaff && selectedStaff && (
              <span className="text-xs text-amber-600 dark:text-amber-400 font-medium md:hidden">
                1 Selected
              </span>
            )}
          </div>
          <div className="space-y-3">
            {availableStaff.length > 0 ? (
              availableStaff.map((employee) => {
                const isSelected = selectedStaff === employee.id;
                const absent = isAbsent(employee.id);
                return (
                  <div
                    key={employee.id}
                    onClick={() => handleStaffCardClick(employee.id)}
                    aria-disabled={absent}
                    className={`p-3 rounded-xl border transition-all ${isStaff ? 'cursor-default' : 'cursor-pointer'} ${
                      absent
                        ? 'border-red-200 bg-red-50/60 opacity-70 cursor-not-allowed'
                        : isSelected
                        ? 'border-amber-500 bg-amber-500/10 shadow-md ring-2 ring-amber-500/30 dark:ring-amber-500/40'
                        : 'border-border hover:border-amber-500/50 hover:shadow-soft bg-card'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3 min-w-0">
                        <Avatar className={`w-12 h-12 shrink-0 ${isSelected ? 'ring-2 ring-amber-500' : ''}`}>
                          <AvatarImage src={employee.photo} alt={employee.name} />
                          <AvatarFallback>
                            {employee.name.split(' ').map(n => n[0]).join('')}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold text-sm truncate text-foreground">{employee.name}</h4>
                          <div className="flex items-center text-xs text-muted-foreground mt-0.5">
                            <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 mr-1 shrink-0" />
                            <span className="font-medium text-foreground">{employee.rating || 4.9}</span>
                            {employee.role && (
                              <>
                                <span className="mx-1.5 opacity-60">•</span>
                                <span className="truncate">{employee.role}</span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <Badge
                              variant={absent ? "destructive" : employee.available ? "default" : "secondary"}
                              className="text-[10px] px-1.5 py-0 h-4 font-semibold"
                            >
                              {absent ? 'Absent' : employee.available ? 'Available' : 'Busy'}
                            </Badge>
                            {isSelected && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 h-4 border-amber-500 text-amber-600 dark:text-amber-400 font-bold bg-amber-500/15 md:hidden"
                              >
                                Selected • Tap for slots
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      {isSelected && (
                        <div className="h-6 w-6 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 ml-2 shadow-xs">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-6 border-2 border-dashed border-border rounded-xl text-muted-foreground text-xs">
                {isStaff ? 'Your staff profile is unavailable for booking. Please contact your manager.' : 'No staff members are currently available'}
              </div>
            )}
          </div>
        </div>

        {/* Desktop Schedule Grid (Hidden on Mobile Viewport < 768px) */}
        <div className="hidden md:block lg:col-span-3">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold">
              {selectedStaff 
                ? `Available Time Slots for ${employees.find(e => e.id === selectedStaff)?.name}` 
                : 'Select a staff member to see available time slots'}
            </h3>
            <div className="text-sm text-muted-foreground">
              {format(selectedDate || new Date(), 'EEEE, MMMM d, yyyy')}
            </div>
          </div>
          
          {selectedStaff ? (
            <div className="border rounded-lg overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                {timeSlots.map((slot) => {
                  const isBooked = isSlotBooked(selectedStaff, slot.start);
                  const isSelected = selectedSlot === slot.start;
                  const absent = isAbsent(selectedStaff);
                  const isAvailable = !isBooked && !absent;
                  
                  return (
                    <div
                      key={slot.start}
                      onClick={() => isAvailable && handleTimeSelect(slot.start)}
                      className={`p-3 rounded-lg border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/10 dark:bg-primary/20 shadow-soft'
                          : isBooked || absent
                            ? 'border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 cursor-not-allowed'
                            : 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 hover:border-green-300 dark:hover:border-green-600 hover:shadow-soft'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className={`font-medium ${
                            isBooked || absent
                              ? 'text-red-700 dark:text-red-300' 
                              : 'text-green-700 dark:text-green-300'
                          }`}>
                            {slot.display}
                          </div>
                          <div className={`text-sm ${
                            isBooked || absent
                              ? 'text-red-500 dark:text-red-400' 
                              : 'text-green-600 dark:text-green-400'
                          }`}>
                            {absent ? 'Absent' : isBooked ? 'Booked' : 'Available'}
                          </div>
                        </div>
                        {isAvailable && (
                          <div className={`w-2 h-2 rounded-full ${
                            isSelected 
                              ? 'bg-primary dark:bg-primary-foreground' 
                              : 'bg-green-400 dark:bg-green-500'
                          }`} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="border rounded-lg p-8 text-center bg-muted/30">
              <div className="text-muted-foreground">
                {availableStaff.length > 0
                  ? 'Please select a staff member to view available time slots'
                  : 'No staff members are currently available. Please try again later.'
                }
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Floating Popped-Up Action Bar (Large Screens View >= 768px) */}
      <div
        className={cn(
          "hidden md:flex fixed bottom-5 z-40",
          getFloatingBarPositionClasses(isSidebarCollapsed),
          "bg-slate-950/95 dark:bg-slate-950/95 backdrop-blur-md border-2 border-amber-500 rounded-2xl p-3 sm:p-4 shadow-2xl text-white items-center justify-between gap-4 animate-in slide-in-from-bottom duration-300 transition-all"
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 font-bold text-xs h-10 px-4 rounded-xl cursor-pointer shrink-0"
          >
            ← Back to Services
          </Button>

          <div className="flex items-center gap-2 overflow-hidden">
            {selectedStaffObj ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold truncate">
                <User className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span className="truncate">Stylist: {selectedStaffObj.name}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/90 border border-slate-700 text-slate-400 text-xs font-medium">
                <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Choose a Stylist above</span>
              </span>
            )}

            {selectedSlot ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold truncate">
                <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Slot: {selectedSlot}</span>
              </span>
            ) : selectedStaff ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold animate-pulse">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>Pick an available time slot</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Button
            type="button"
            onClick={handleNext}
            disabled={!selectedStaff || !selectedSlot || isAbsent(selectedStaff)}
            className={cn(
              "min-w-36 h-11 px-5 text-xs sm:text-sm font-black rounded-xl transition-all shadow-md",
              selectedStaff && selectedSlot
                ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-amber-500/25 cursor-pointer active:scale-95 animate-in zoom-in-95"
                : "bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-70"
            )}
          >
            {selectedStaff && selectedSlot ? (
              <span className="flex items-center gap-1.5">
                Next: Confirm Details <ArrowRight className="h-4 w-4" />
              </span>
            ) : (
              "Next →"
            )}
          </Button>
        </div>
      </div>

      {/* Mobile Action Bar (Visible only on Mobile Viewport < 768px when modal is closed) */}
      <div className="flex md:hidden justify-between items-center gap-2 pt-4">
        <Button
          variant="outline"
          onClick={onBack}
          className="h-10 px-4 text-xs font-semibold"
        >
          ← Back
        </Button>
        {selectedStaff && !isAbsent(selectedStaff) ? (
          <Button
            onClick={() => setIsMobileModalOpen(true)}
            className="min-w-28 md:min-w-32 h-10 px-4 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm"
          >
            {selectedSlot ? `Slot: ${selectedSlot} →` : 'Select Time Slot →'}
          </Button>
        ) : (
          <Button
            disabled
            className="min-w-28 md:min-w-32 h-10 px-4 text-xs font-bold"
          >
            Next →
          </Button>
        )}
      </div>

      {/* Mobile Staff Selection & Time Slots Modal */}
      <Dialog
        open={isMobileModalOpen && isMobileViewport}
        onOpenChange={(open) => setIsMobileModalOpen(open)}
      >
        <DialogContent
          className="w-[calc(100vw-1.5rem)] max-w-md max-h-[85dvh] p-0 flex flex-col overflow-hidden rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-background shadow-2xl z-50 md:hidden"
        >
          {/* Pinned Modal Header */}
          <DialogHeader className="p-4 pb-3 border-b border-border bg-muted/30 text-left shrink-0">
            <div className="pr-8">
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-foreground">
                <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                <span>Available Time Slots</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Select an appointment slot for {selectedStaffMember?.name || 'selected stylist'}
              </DialogDescription>
            </div>

            {/* Selected Staff Profile Preview Card */}
            {selectedStaffMember && (
              <div className="mt-3 p-2.5 rounded-xl bg-background border border-border flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center space-x-3 min-w-0">
                  <Avatar className="w-11 h-11 border-2 border-amber-500 shrink-0">
                    <AvatarImage src={selectedStaffMember.photo} alt={selectedStaffMember.name} />
                    <AvatarFallback>
                      {selectedStaffMember.name.split(' ').map(n => n[0]).join('')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-sm truncate text-foreground">
                        {selectedStaffMember.name}
                      </h4>
                      <Badge
                        variant={isAbsent(selectedStaffMember.id) ? "destructive" : selectedStaffMember.available ? "default" : "secondary"}
                        className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-semibold"
                      >
                        {isAbsent(selectedStaffMember.id) ? 'Absent' : selectedStaffMember.available ? 'Available' : 'Busy'}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                      <span className="truncate">{selectedStaffMember.role || 'Stylist'}</span>
                      <span>•</span>
                      <div className="flex items-center text-amber-500 font-semibold">
                        <Star className="h-3 w-3 fill-amber-500 mr-0.5" />
                        <span>{selectedStaffMember.rating || 4.9}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Selected Booking Date Display */}
            <div className="flex items-center justify-between mt-2.5 px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <Calendar className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span>{format(selectedDate || new Date(), 'EEEE, MMM d, yyyy')}</span>
              </div>
              {onDateChange && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={format(selectedDate || new Date(), 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') ? 'default' : 'ghost'}
                    className={`h-6 px-2 text-[10px] font-bold ${format(selectedDate || new Date(), 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') ? 'bg-amber-500 text-slate-950 hover:bg-amber-600' : ''}`}
                    onClick={() => {
                      onDateChange(new Date());
                      setSelectedSlot(null);
                    }}
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={format(selectedDate || new Date(), 'yyyy-MM-dd') === format(new Date(Date.now() + 86400000), 'yyyy-MM-dd') ? 'default' : 'ghost'}
                    className={`h-6 px-2 text-[10px] font-bold ${format(selectedDate || new Date(), 'yyyy-MM-dd') === format(new Date(Date.now() + 86400000), 'yyyy-MM-dd') ? 'bg-amber-500 text-slate-950 hover:bg-amber-600' : ''}`}
                    onClick={() => {
                      onDateChange(new Date(Date.now() + 86400000));
                      setSelectedSlot(null);
                    }}
                  >
                    Tomorrow
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          {/* Scrollable Slots Grid Body */}
          <div className="flex-1 overflow-y-auto p-3.5 min-h-0 space-y-2">
            <div className="grid grid-cols-2 min-[410px]:grid-cols-3 gap-2">
              {timeSlots.map((slot) => {
                const isBooked = selectedStaff ? isSlotBooked(selectedStaff, slot.start) : false;
                const isSelected = selectedSlot === slot.start;
                const absent = selectedStaff ? isAbsent(selectedStaff) : false;
                const isAvailable = !isBooked && !absent;

                return (
                  <button
                    type="button"
                    key={slot.start}
                    disabled={!isAvailable}
                    onClick={() => isAvailable && handleTimeSelect(slot.start)}
                    className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/15 dark:bg-amber-500/25 text-foreground ring-2 ring-amber-500/40 shadow-sm'
                        : isBooked || absent
                          ? 'border-red-200 dark:border-red-900/40 bg-red-50/60 dark:bg-red-950/20 opacity-60 cursor-not-allowed'
                          : 'border-border bg-card hover:border-amber-500/60 hover:bg-muted/40 cursor-pointer active:scale-[0.98]'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className={`text-xs font-bold ${
                        isSelected ? 'text-amber-600 dark:text-amber-400' : isBooked || absent ? 'text-red-700 dark:text-red-400' : 'text-foreground'
                      }`}>
                        {slot.display}
                      </span>
                      {isAvailable && (
                        <div className={`w-2 h-2 rounded-full ${
                          isSelected ? 'bg-amber-500 ring-2 ring-amber-400/50' : 'bg-green-500'
                        }`} />
                      )}
                    </div>
                    <span className={`text-[10px] font-medium mt-1 ${
                      isBooked || absent
                        ? 'text-red-500 dark:text-red-400'
                        : isSelected
                          ? 'text-amber-600 dark:text-amber-400 font-bold'
                          : 'text-muted-foreground'
                    }`}>
                      {absent ? 'Absent' : isBooked ? 'Booked' : isSelected ? 'Selected ✓' : 'Available'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pinned Modal Footer with Back and Next buttons */}
          <div className="p-3 sm:p-4 border-t border-border bg-background/95 backdrop-blur-xs flex justify-between items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsMobileModalOpen(false)}
              className="h-10 px-4 text-xs font-semibold"
            >
              ← Back to Staff
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleMobileNext}
              disabled={!selectedStaff || !selectedSlot || isAbsent(selectedStaff)}
              className="h-10 min-w-28 md:min-w-32 px-5 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm disabled:opacity-50"
            >
              Next →
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
