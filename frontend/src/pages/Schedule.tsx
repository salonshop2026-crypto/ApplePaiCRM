import { toast } from 'sonner';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { useState, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Calendar,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  Plus,
  Edit,
  X,
  Trash2,
  Save,
  XCircle,
  UserPlus,
  Upload,
  Phone,
  Mail,
  Briefcase,
  Clock3,
  Clock4,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  UserCheck,
  Coins,
  HandCoins,
  Wallet,
  Building2,
  History,
  AlertCircle,
  Crown,
  ShieldCheck,
  ExternalLink
} from "lucide-react";
import { Link } from "react-router-dom";
import { useStaff, Employee, StaffType } from "@/contexts/StaffContext";
import StaffCreditModal from "@/components/staff/StaffCreditModal";
import { useAppointments, Appointment } from "@/contexts/AppointmentsContext";
import { useCustomers } from '@/contexts/CustomersContext';
import { SalonService as Service, useServices } from '@/contexts/ServicesContext';
import { isStaffSlotBooked, getSlotBookingInfo } from "@/utils/staffAvailability";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import { getActiveShopIdSync } from "@/services/salonDataService";
import { formatIndianPhoneInput, validateIndianPhone, validateName, validateEmail } from "@/utils/validation";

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

const formatPrice = (price: number) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(price);
};

export default function Schedule() {
  const staffSaving = useRef(false);
  const [isStaffSaving, setIsStaffSaving] = useState(false);
  const availabilitySaving = useRef(false);
  const [availabilitySavingId, setAvailabilitySavingId] = useState<string | null>(null);
  const { user } = useAuth();
  const isAdminUser = !user || user.role === 'ADMIN';
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<"day" | "week">("day");
  const [editStaffMode, setEditStaffMode] = useState(false);
  const [editServicesMode, setEditServicesMode] = useState(false);
  const { services, addService, updateService, deleteService } = useServices();
  const { customers } = useCustomers();
  const [newService, setNewService] = useState<Omit<Service, 'id'>>({
    name: '',
    genderApplicable: undefined,
    duration: 30,
    price: 0,
    category: 'hair',
    description: ''
  });
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Employee | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Staff Credit & Loan states
  const [selectedStaffForCredits, setSelectedStaffForCredits] = useState<Employee | null>(null);
  const [activeScheduleTab, setActiveScheduleTab] = useState<'schedule' | 'staff_credits'>('schedule');
  const [staffSearchQuery, setStaffSearchQuery] = useState('');
  const [mobileStaffFilter, setMobileStaffFilter] = useState<string>('all');
  const [selectedAppointmentForDetails, setSelectedAppointmentForDetails] = useState<Appointment | null>(null);

  // Staff form state
  const [staffForm, setStaffForm] = useState({
    name: '',
    role: 'Hair Stylist',
    email: '',
    phone: '',
    startTime: '09:00',
    endTime: '18:00',
    photo: '',
    specialties: [] as string[],
    userName: '',
    password: '',
    staffType: 'REGULAR_STAFF' as StaffType
  });

  // Use the staff context
  const { employees, removeEmployee, updateEmployee, addEmployee } = useStaff();
  const handleAvailabilityToggle = async (employee: Employee) => {
    if (availabilitySaving.current) return;
    availabilitySaving.current = true;
    setAvailabilitySavingId(employee.id);
    try {
      await updateEmployee(employee.id, { available: !employee.available });
      toast.success(`${employee.name} is now ${employee.available ? 'busy' : 'available'}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Staff availability could not be saved.');
    } finally {
      availabilitySaving.current = false;
      setAvailabilitySavingId(null);
    }
  };
  // Use appointments context
  const { appointments, updateAppointment } = useAppointments();

  // Active selected staff in sync with context
  const activeSelectedStaff = selectedStaffForCredits
    ? (employees.find(e => e.id === selectedStaffForCredits.id) || selectedStaffForCredits)
    : null;

  // Credit KPI Metrics
  const totalStaff = employees.length;
  const staffWithLoans = employees.filter(e => (e.credits || 0) > 0);
  const totalLoansOutstanding = employees.reduce((sum, e) => sum + (e.credits || 0), 0);
  const totalSettledAmount = employees.reduce((sum, e) => {
    const history = e.creditHistory || [];
    const staffSettled = history
      .filter(tx => tx.type === 'settle')
      .reduce((s, tx) => s + (tx.amount || 0), 0);
    return sum + staffSettled;
  }, 0);

  // Get appointments for a specific employee and time slot
  const getAppointmentForSlot = (employeeId: string, timeSlot: string) => {
    return getSlotBookingInfo(
      appointments,
      employeeId,
      format(currentDate, 'yyyy-MM-dd'),
      timeSlot
    );
  };

  // Get appointments for the current date
  const getAppointmentsForDate = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return appointments.filter(apt => apt.date === dateStr);
  };

  // Check if a slot is booked for an employee
  const isSlotBooked = (employeeId: string, timeSlot: string) => {
    return isStaffSlotBooked(
      appointments,
      employeeId,
      format(currentDate, 'yyyy-MM-dd'),
      timeSlot
    );
  };

  // Check if a time slot is available for booking
  const isSlotAvailable = (employeeId: string, timeSlot: string) => {
    // Check if staff is available
    const staff = employees.find(e => e.id === employeeId);
    if (!staff?.available) return false; // If staff is marked as busy, all slots are unavailable

    // Check if there's already an appointment at this time
    return !isSlotBooked(employeeId, timeSlot);
  };

  const handleImageClick = (e: React.MouseEvent, src: string, alt: string) => {
    e.stopPropagation();
    // setZoomedImage({ src, alt });
  };

  const handleStaffInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setStaffForm(prev => {
      const updated = {
        ...prev,
        [name]: name === 'phone' ? formatIndianPhoneInput(value) : value
      };
      // Suggest an internal record name; login credentials are managed separately.
      if (!editingStaff && name === 'name') {
        const generatedUser = value.toLowerCase().replace(/[^a-z0-9]/g, '_');
        if (!prev.userName || prev.userName === prev.name.toLowerCase().replace(/[^a-z0-9]/g, '_')) {
          updated.userName = generatedUser;
        }
      }
      return updated;
    });
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffSaving.current) return;

    const nameVal = validateName(staffForm.name, 'Staff name');
    if (!nameVal.isValid) {
      toast.error(nameVal.error);
      return;
    }

    const phoneVal = validateIndianPhone(staffForm.phone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }

    if (staffForm.email.trim()) {
      const emailVal = validateEmail(staffForm.email);
      if (!emailVal.isValid) {
        toast.error(emailVal.error);
        return;
      }
    }

    staffSaving.current=true; setIsStaffSaving(true);
    try {
    const finalUserName = (staffForm.userName || staffForm.name.toLowerCase().replace(/[^a-z0-9]/g, '_')).trim();
    const targetShopId = editingStaff?.shopId || (user?.shopId ? String(user.shopId) : String(getActiveShopIdSync() || '1'));

    const staffPayload = {
      name: staffForm.name,
      role: staffForm.role,
      email: staffForm.email,
      phone: staffForm.phone,
      photo: staffForm.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(staffForm.name)}&background=random`,
      available: editingStaff ? editingStaff.available : true,
      workingHours: {
        start: staffForm.startTime,
        end: staffForm.endTime
      },
      specialties: staffForm.specialties,
      rating: editingStaff?.rating || 5,
      nextAvailable: editingStaff?.nextAvailable || 'Now',
      userName: finalUserName,
      shopId: targetShopId,
      staffType: isAdminUser ? (staffForm.staffType || 'REGULAR_STAFF') : (editingStaff?.staffType || 'REGULAR_STAFF')
    };

    if (editingStaff) {
      await updateEmployee(editingStaff.id, staffPayload);
      setEditingStaff(null);
    } else {
      await addEmployee(staffPayload);
    }

    // Reset form
    setStaffForm({
      name: '',
      role: 'Hair Stylist',
      email: '',
      phone: '',
      startTime: '09:00',
      endTime: '18:00',
      photo: '',
      specialties: [],
      userName: '',
      password: '',
      staffType: 'REGULAR_STAFF'
    });
    setShowPassword(false);
    setShowAddStaff(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Staff save failed.'); } finally { staffSaving.current=false; setIsStaffSaving(false); }
  };

  const handleEditStaff = (staff: Employee) => {
    setEditingStaff(staff);
    const suggestedUsername = staff.userName || staff.name.toLowerCase().replace(/[^a-z0-9]/g, '_');
    setStaffForm({
      name: staff.name,
      role: staff.role,
      email: staff.email || '',
      phone: staff.phone || '',
      startTime: staff.workingHours?.start || '09:00',
      endTime: staff.workingHours?.end || '18:00',
      photo: staff.photo,
      specialties: staff.specialties || [],
      userName: staff.userName || suggestedUsername,
      password: '',
      staffType: (staff.staffType || 'REGULAR_STAFF') as StaffType
    });
    setShowPassword(false);
    setShowAddStaff(true);
  };

  // Toggle slot availability (now handled by appointments)
  const toggleSlotAvailability = (employeeId: string, timeSlot: string) => {
    // This is now a no-op since availability is managed by appointments
    // The UI will update automatically when appointments change
    console.log(`Toggling slot availability for employee ${employeeId} at ${timeSlot}`);
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const navigateDate = (direction: 'prev' | 'next') => {
    const newDate = new Date(currentDate);
    if (viewMode === "day") {
      newDate.setDate(newDate.getDate() + (direction === 'next' ? 1 : -1));
    } else {
      newDate.setDate(newDate.getDate() + (direction === 'next' ? 7 : -7));
    }
    setCurrentDate(newDate);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'scheduled': return 'bg-blue-500';
      case 'completed': return 'bg-green-500';
      case 'cancelled': return 'bg-red-500';
      default: return 'bg-gray-500';
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight">Staff & Schedule Management</h1>
          <p className="text-muted-foreground mt-1 text-xs sm:text-sm">
            Manage appointments, salon staff members, and employee credit & loan advances.
          </p>
        </div>

        {/* View Switcher: Schedule vs Staff Credits */}
        <div className="grid grid-cols-2 sm:inline-flex p-1 bg-muted/80 rounded-xl border border-border/60 shadow-inner w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveScheduleTab('schedule')}
            className={`flex items-center justify-center gap-1.5 px-2 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeScheduleTab === 'schedule'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="h-4 w-4 text-primary shrink-0" />
            <span className="truncate">Schedule Matrix</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScheduleTab('staff_credits')}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeScheduleTab === 'staff_credits'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Coins className="h-4 w-4 text-amber-500 shrink-0" />
            <span className="truncate">Credits & Loans</span>
            {totalLoansOutstanding > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 font-mono font-bold shrink-0 hidden xs:inline-block sm:inline-block">
                ₹{totalLoansOutstanding.toLocaleString('en-IN')}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Staff Loan & Credit KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <Card className="bg-card/60 border border-border/60 shadow-sm">
          <CardContent className="p-2.5 sm:p-4 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-muted-foreground font-semibold uppercase tracking-wider truncate">Total Staff</p>
              <p className="text-lg sm:text-2xl font-bold mt-1 text-foreground truncate">{totalStaff}</p>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 truncate">Active team</p>
            </div>
            <div className="p-1.5 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
              <User className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/60 border border-border/60 shadow-sm">
          <CardContent className="p-2.5 sm:p-4 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-muted-foreground font-semibold uppercase tracking-wider truncate">With Loans</p>
              <p className="text-lg sm:text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400 font-mono truncate">
                {staffWithLoans.length}
              </p>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 truncate">
                {staffWithLoans.length === 0 ? 'No active loans' : `${staffWithLoans.length} active`}
              </p>
            </div>
            <div className="p-1.5 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <Coins className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/60 border border-border/60 shadow-sm">
          <CardContent className="p-2.5 sm:p-4 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-muted-foreground font-semibold uppercase tracking-wider truncate">Loans Due</p>
              <p className="text-base sm:text-2xl font-black mt-1 text-amber-600 dark:text-amber-400 font-mono truncate">
                ₹{totalLoansOutstanding.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 truncate">Advance balance</p>
            </div>
            <div className="p-1.5 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <HandCoins className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/60 border border-border/60 shadow-sm">
          <CardContent className="p-2.5 sm:p-4 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-muted-foreground font-semibold uppercase tracking-wider truncate">Repaid Settled</p>
              <p className="text-base sm:text-2xl font-black mt-1 text-emerald-600 dark:text-emerald-400 font-mono truncate">
                ₹{totalSettledAmount.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 truncate">Settlements</p>
            </div>
            <div className="p-1.5 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {activeScheduleTab === 'staff_credits' ? (
        /* Dedicated Staff Credits & Loan Directory View */
        <div className="space-y-6">
          <Card className="bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader className="p-3.5 sm:p-6 pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div>
                  <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                    <Coins className="h-5 w-5 text-amber-500 shrink-0" />
                    <span>Staff Credits & Advance Loan Ledger</span>
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm">
                    Add loans, record salary deduction repayments, or perform admin waivers for salon staff members.
                  </CardDescription>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <Input
                    placeholder="Search staff by name or role..."
                    value={staffSearchQuery}
                    onChange={(e) => setStaffSearchQuery(e.target.value)}
                    className="w-full sm:w-[240px] text-xs h-9"
                  />
                  <Button
                    size="sm"
                    className="text-xs gap-1.5 h-9 shrink-0"
                    onClick={() => {
                      setEditingStaff(null);
                      setStaffForm({
                        name: '',
                        role: 'Hair Stylist',
                        email: '',
                        phone: '',
                        startTime: '09:00',
                        endTime: '18:00',
                        photo: '',
                        specialties: [],
                        userName: '',
                        password: '',
                        staffType: 'REGULAR_STAFF'
                      });
                      setShowPassword(false);
                      setShowAddStaff(true);
                    }}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Staff
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {/* Mobile Staff Credits Feed */}
              <div className="block md:hidden p-3 space-y-3">
                {employees
                  .filter(emp =>
                    !staffSearchQuery ||
                    emp.name.toLowerCase().includes(staffSearchQuery.toLowerCase()) ||
                    emp.role.toLowerCase().includes(staffSearchQuery.toLowerCase()) ||
                    (emp.userName && emp.userName.toLowerCase().includes(staffSearchQuery.toLowerCase()))
                  )
                  .map((emp) => {
                    const loanBalance = emp.credits || 0;
                    const history = emp.creditHistory || [];
                    const staffRepaid = history
                      .filter(tx => tx.type === 'settle')
                      .reduce((s, tx) => s + (tx.amount || 0), 0);

                    return (
                      <div
                        key={`mob-cred-${emp.id}`}
                        className="p-3 rounded-xl border border-border/80 bg-card shadow-xs space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar className="h-9 w-9 border border-border shrink-0">
                              <AvatarImage src={emp.photo} alt={emp.name} />
                              <AvatarFallback className="font-semibold text-xs">
                                {emp.name.split(' ').map(n => n[0]).join('')}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="font-semibold text-sm text-foreground truncate">{emp.name}</span>
                                {emp.staffType === 'ADMIN_STAFF' && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
                                    Admin
                                  </Badge>
                                )}
                                {emp.staffType === 'MANAGER_STAFF' && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30">
                                    Manager
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                                <span>{emp.role}</span>
                                <span>•</span>
                                <span>Shop #{emp.shopId || 1}</span>
                              </div>
                            </div>
                          </div>
                          <Badge variant={emp.available ? "default" : "secondary"} className="text-[10px] shrink-0">
                            {emp.available ? 'Available' : 'Busy'}
                          </Badge>
                        </div>

                        {/* Loan & Repaid Metrics */}
                        <div className="grid grid-cols-2 gap-2 p-2 bg-muted/40 rounded-lg text-xs">
                          <div>
                            <span className="text-[10px] text-muted-foreground font-semibold block">Active Loan</span>
                            <span className={`font-mono font-bold text-sm ${
                              loanBalance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                            }`}>
                              ₹{loanBalance.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-muted-foreground font-semibold block">Repaid to Date</span>
                            <span className="font-mono text-muted-foreground text-xs">
                              ₹{staffRepaid.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-border/50">
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {history.length} {history.length === 1 ? 'record' : 'records'}
                          </Badge>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium gap-1 shadow-sm px-2.5"
                              onClick={() => setSelectedStaffForCredits(emp)}
                            >
                              <HandCoins className="h-3.5 w-3.5" />
                              Manage Credits
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
                              onClick={() => handleEditStaff(emp)}
                              title="Edit staff details"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4">Role & Shop</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Active Loan (Credits)</th>
                      <th className="py-3 px-4 text-right">Repaid to Date</th>
                      <th className="py-3 px-4 text-center">Ledger Count</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-xs">
                    {employees
                      .filter(emp =>
                        !staffSearchQuery ||
                        emp.name.toLowerCase().includes(staffSearchQuery.toLowerCase()) ||
                        emp.role.toLowerCase().includes(staffSearchQuery.toLowerCase()) ||
                        (emp.userName && emp.userName.toLowerCase().includes(staffSearchQuery.toLowerCase()))
                      )
                      .map((emp) => {
                        const loanBalance = emp.credits || 0;
                        const history = emp.creditHistory || [];
                        const staffRepaid = history
                          .filter(tx => tx.type === 'settle')
                          .reduce((s, tx) => s + (tx.amount || 0), 0);

                        return (
                          <tr key={emp.id} className="hover:bg-muted/30 transition-colors">
                            {/* Staff Member */}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <Avatar className="h-10 w-10 border border-border">
                                  <AvatarImage src={emp.photo} alt={emp.name} />
                                  <AvatarFallback className="font-semibold text-xs">
                                    {emp.name.split(' ').map(n => n[0]).join('')}
                                  </AvatarFallback>
                                </Avatar>
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <div className="font-semibold text-foreground text-sm">{emp.name}</div>
                                    {emp.staffType === 'ADMIN_STAFF' && (
                                      <Badge variant="outline" className="text-[9px] py-0 px-1.5 font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-0.5">
                                        <Crown className="h-2.5 w-2.5" /> Admin Staff
                                      </Badge>
                                    )}
                                    {emp.staffType === 'MANAGER_STAFF' && (
                                      <Badge variant="outline" className="text-[9px] py-0 px-1.5 font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 flex items-center gap-0.5">
                                        <ShieldCheck className="h-2.5 w-2.5" /> Manager Staff
                                      </Badge>
                                    )}
                                    {(!emp.staffType || emp.staffType === 'REGULAR_STAFF') && (
                                      <Badge variant="outline" className="text-[9px] py-0 px-1.5 text-muted-foreground">
                                        Regular Staff
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    {emp.userName && (
                                      <Badge variant="secondary" className="text-[10px] py-0 px-1 font-mono text-primary bg-primary/10">
                                        @{emp.userName}
                                      </Badge>
                                    )}
                                    {emp.phone && (
                                      <span className="text-[11px] text-muted-foreground">{emp.phone}</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Role & Shop */}
                            <td className="py-3 px-4">
                              <div className="font-medium text-foreground">{emp.role}</div>
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                <Building2 className="h-3 w-3 opacity-70" />
                                Shop #{emp.shopId || 1}
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3 px-4">
                              <Badge variant={emp.available ? "default" : "secondary"} className="text-[11px]">
                                {emp.available ? 'Available' : 'Busy'}
                              </Badge>
                            </td>

                            {/* Active Loan Balance */}
                            <td className="py-3 px-4 text-right">
                              {loanBalance > 0 ? (
                                <div className="inline-flex flex-col items-end">
                                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-sm">
                                    ₹{loanBalance.toLocaleString('en-IN')}
                                  </span>
                                  <span className="text-[10px] font-medium text-amber-700/80 dark:text-amber-400/80">
                                    Advance Due
                                  </span>
                                </div>
                              ) : (
                                <div className="inline-flex flex-col items-end">
                                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                                    ₹0
                                  </span>
                                  <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80">
                                    Clear
                                  </span>
                                </div>
                              )}
                            </td>

                            {/* Repaid to date */}
                            <td className="py-3 px-4 text-right">
                              <span className="font-mono text-xs text-muted-foreground">
                                {staffRepaid > 0 ? `₹${staffRepaid.toLocaleString('en-IN')}` : '₹0'}
                              </span>
                            </td>

                            {/* Ledger Count */}
                            <td className="py-3 px-4 text-center">
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {history.length} {history.length === 1 ? 'record' : 'records'}
                              </Badge>
                            </td>

                            {/* Action */}
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium gap-1.5 shadow-sm"
                                  onClick={() => setSelectedStaffForCredits(emp)}
                                >
                                  <HandCoins className="h-3.5 w-3.5" />
                                  Manage Credits
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                  onClick={() => handleEditStaff(emp)}
                                  title="Edit staff details"
                                >
                                  <Edit className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Date Navigation */}
          <Card className="bg-gradient-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardContent className="p-3 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 sm:h-11 sm:w-11 shrink-0"
                  onClick={() => navigateDate('prev')}
                  aria-label="Previous day"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>

                <div className="text-center min-w-0 flex-1 px-1">
                  <h2 className="text-xs xs:text-sm sm:text-lg md:text-xl font-bold text-foreground truncate">
                    {formatDate(currentDate)}
                  </h2>
                  <div className="flex items-center justify-center gap-2 mt-0.5">
                    <p className="text-xs text-muted-foreground">
                      {viewMode === "week" ? "Week View" : "Day View"}
                    </p>
                    {format(currentDate, 'yyyy-MM-dd') !== format(new Date(), 'yyyy-MM-dd') && (
                      <button
                        type="button"
                        onClick={() => setCurrentDate(new Date())}
                        className="text-[10px] text-primary hover:underline font-semibold"
                      >
                        Jump to Today
                      </button>
                    )}
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 sm:h-11 sm:w-11 shrink-0"
                  onClick={() => navigateDate('next')}
                  aria-label="Next day"
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Schedule Grid */}
          <div className="grid gap-6">
            {/* Staff Schedule */}
            <Card className="bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md overflow-hidden">
              <CardHeader className="p-3.5 sm:p-6 pb-3 sm:pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center space-x-2 text-base sm:text-lg">
                      <Calendar className="h-5 w-5 text-primary" />
                      <span>Daily Schedule</span>
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      View and manage appointments for each staff member
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-xs font-normal">
                      {format(currentDate, 'dd MMM yyyy')}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {appointments.filter(a => a.date === format(currentDate, 'yyyy-MM-dd')).length} total bookings
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {/* Mobile View: Compact Staff Appointment Cards */}
                <div className="block md:hidden p-3 space-y-4">
                  {/* Staff filter chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar scroll-smooth touch-pan-x max-w-full">
                    <button
                      type="button"
                      onClick={() => setMobileStaffFilter('all')}
                      className={`shrink-0 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        mobileStaffFilter === 'all'
                          ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                          : 'bg-muted/60 text-muted-foreground border-border/60 hover:bg-muted'
                      }`}
                    >
                      All Staff ({employees.filter(e => e.available).length})
                    </button>
                    {employees.filter(e => e.available).map(emp => {
                      const count = appointments.filter(a => a.employeeId === emp.id && a.date === format(currentDate, 'yyyy-MM-dd')).length;
                      const isSelected = mobileStaffFilter === emp.id;
                      return (
                        <button
                          key={`filter-${emp.id}`}
                          type="button"
                          onClick={() => setMobileStaffFilter(emp.id)}
                          className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'bg-muted/60 text-muted-foreground border-border/60 hover:bg-muted'
                          }`}
                        >
                          <Avatar className="h-4 w-4">
                            <AvatarImage src={emp.photo} alt={emp.name} />
                            <AvatarFallback className="text-[9px]">{emp.name[0]}</AvatarFallback>
                          </Avatar>
                          <span>{emp.name.split(' ')[0]}</span>
                          {count > 0 && (
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                              isSelected ? 'bg-background text-foreground' : 'bg-primary/20 text-primary'
                            }`}>
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Staff list & their appointments */}
                  {employees
                    .filter(emp => emp.available)
                    .filter(emp => mobileStaffFilter === 'all' || mobileStaffFilter === emp.id)
                    .map(employee => {
                      const staffAppointments = appointments
                        .filter(apt => apt.employeeId === employee.id && apt.date === format(currentDate, 'yyyy-MM-dd'))
                        .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

                      return (
                        <div
                          key={`mob-staff-${employee.id}`}
                          className="border border-border/80 rounded-xl bg-card shadow-xs overflow-hidden"
                        >
                          {/* Staff Card Header */}
                          <div className="p-3 bg-muted/40 border-b border-border/60 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar className="h-9 w-9 border border-border shrink-0">
                                <AvatarImage src={employee.photo} alt={employee.name} />
                                <AvatarFallback className="text-xs font-bold">
                                  {employee.name.split(' ').map(n => n[0]).join('')}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-sm text-foreground truncate">
                                    {employee.name}
                                  </span>
                                  {employee.staffType === 'ADMIN_STAFF' && (
                                    <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-0.5">
                                      <Crown className="h-2.5 w-2.5" /> Admin
                                    </Badge>
                                  )}
                                  {employee.staffType === 'MANAGER_STAFF' && (
                                    <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 flex items-center gap-0.5">
                                      <ShieldCheck className="h-2.5 w-2.5" /> Manager
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground truncate">{employee.role}</p>
                              </div>
                            </div>

                            {/* Credits button or count on staff header */}
                            <div className="shrink-0 flex items-center gap-1.5">
                              {employee.credits && employee.credits > 0 ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedStaffForCredits(employee);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] py-1 px-2 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors font-mono font-semibold"
                                  title="Manage Staff Credits & Loans"
                                >
                                  <Coins className="h-3 w-3 text-amber-500" />
                                  ₹{employee.credits.toLocaleString('en-IN')}
                                </button>
                              ) : (
                                <Badge variant="outline" className="text-[10px] text-muted-foreground py-0.5 px-1.5">
                                  {staffAppointments.length} {staffAppointments.length === 1 ? 'Booking' : 'Bookings'}
                                </Badge>
                              )}
                            </div>
                          </div>

                          {/* Appointments List for this Staff */}
                          <div className="p-2.5 space-y-2">
                            {staffAppointments.length === 0 ? (
                              <div className="py-4 px-3 text-center rounded-lg bg-muted/20 border border-dashed border-border/60">
                                <Clock className="h-5 w-5 mx-auto text-muted-foreground/60 mb-1" />
                                <p className="text-xs font-medium text-foreground">No bookings scheduled</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                  Staff member is available for walk-in or new appointments
                                </p>
                              </div>
                            ) : (
                              staffAppointments.map((apt) => {
                                const cust = customers.find(c => c.id === apt.customerId);
                                const customerName = cust?.name || apt.customerName || apt.customer || 'Customer';
                                const customerPhone = cust?.phone || apt.phone;
                                const matchedServices = services.filter(s => apt.serviceIds?.includes(s.id));
                                const serviceList = matchedServices.map(s => s.name).join(', ') || apt.serviceName || apt.service || 'Service';
                                const totalDuration = matchedServices.reduce((sum, s) => sum + (s.duration || 30), 0);

                                return (
                                  <div
                                    key={apt.id}
                                    onClick={() => setSelectedAppointmentForDetails(apt)}
                                    className="p-2.5 rounded-lg border border-border/70 hover:border-primary/50 bg-card hover:bg-muted/30 transition-all cursor-pointer shadow-2xs"
                                  >
                                    {/* Top Row: Time, Duration, Status, Amount */}
                                    <div className="flex items-center justify-between gap-2 mb-1.5">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <Badge variant="outline" className="text-[11px] font-mono font-bold bg-primary/10 text-primary border-primary/20 py-0.5 px-1.5 flex items-center gap-1 shrink-0">
                                          <Clock className="h-3 w-3" />
                                          {apt.time || 'Time unset'}
                                        </Badge>
                                        {totalDuration > 0 && (
                                          <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                                            ({totalDuration}m)
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="text-xs font-bold font-mono text-foreground">
                                          {formatPrice(apt.total)}
                                        </span>
                                        <Badge
                                          variant={
                                            apt.status === 'completed'
                                              ? 'default'
                                              : apt.status === 'cancelled'
                                              ? 'destructive'
                                              : 'secondary'
                                          }
                                          className={`text-[10px] uppercase font-bold py-0 px-1.5 ${
                                            apt.status === 'completed'
                                              ? 'bg-emerald-600 text-white'
                                              : apt.status === 'scheduled'
                                              ? 'bg-blue-600 text-white'
                                              : ''
                                          }`}
                                        >
                                          {apt.status}
                                        </Badge>
                                      </div>
                                    </div>

                                    {/* Customer info & phone link */}
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                        <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                        <span className="font-medium text-foreground truncate">
                                          {customerName}
                                        </span>
                                      </div>
                                      {customerPhone && (
                                        <a
                                          href={`tel:${customerPhone}`}
                                          onClick={(e) => e.stopPropagation()}
                                          className="shrink-0 inline-flex items-center gap-1 text-[11px] text-primary hover:underline font-mono"
                                          title="Call customer"
                                        >
                                          <Phone className="h-3 w-3" />
                                          {customerPhone}
                                        </a>
                                      )}
                                    </div>

                                    {/* Service name(s) & Payment badge */}
                                    <div className="mt-1.5 pt-1.5 border-t border-border/40 flex items-center justify-between text-[11px] text-muted-foreground">
                                      <span className="truncate pr-2 font-medium text-foreground/80">
                                        {serviceList}
                                      </span>
                                      {apt.paymentStatus && (
                                        <Badge
                                          variant="outline"
                                          className={`text-[9px] uppercase tracking-wider py-0 px-1 font-mono shrink-0 ${
                                            apt.paymentStatus === 'completed'
                                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                              : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                          }`}
                                        >
                                          {apt.paymentStatus}
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Desktop Schedule Matrix */}
                <div className="hidden md:block overflow-x-auto">
                  <div className="min-w-[800px]">
                {/* Simple Header */}
                <div className="h-14 border-b-2 border-slate-300 dark:border-slate-700 bg-muted/30 dark:bg-muted/50 flex items-center px-4">
                  <span className="font-medium text-foreground">Staff</span>
                </div>

                {/* Staff Rows - Only show available staff */}
                {employees.filter(employee => employee.available).length > 0 ? (
                  employees
                    .filter(employee => employee.available)
                    .map((employee, index, array) => (
                      <div key={employee.id}>
                        {index > 0 && (
                          <div className="h-0.5 bg-slate-300 dark:bg-slate-700 my-1.5"></div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] border-b-2 border-slate-300 dark:border-slate-700 hover:bg-accent/20 transition-colors">
                          {/* Staff Info */}
                          <div className="p-4 flex items-center space-x-3">
                            <Avatar className="w-10 h-10">
                              <AvatarImage src={employee.photo} alt={employee.name} />
                              <AvatarFallback>
                                {employee.name.split(' ').map(n => n[0]).join('')}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <div className="font-medium">{employee.name}</div>
                                {employee.staffType === 'ADMIN_STAFF' && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-0.5">
                                    <Crown className="h-2.5 w-2.5" /> Admin
                                  </Badge>
                                )}
                                {employee.staffType === 'MANAGER_STAFF' && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 flex items-center gap-0.5">
                                    <ShieldCheck className="h-2.5 w-2.5" /> Manager
                                  </Badge>
                                )}
                                {(!employee.staffType || employee.staffType === 'REGULAR_STAFF') && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 text-muted-foreground">
                                    Regular
                                  </Badge>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">{employee.role}</div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <Badge
                                  variant={employee.available ? "default" : "secondary"}
                                  className="text-[10px] py-0 px-1.5"
                                >
                                  {employee.available ? 'Available' : 'Busy'}
                                </Badge>
                                {employee.credits && employee.credits > 0 ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedStaffForCredits(employee);
                                    }}
                                    className="inline-flex items-center gap-0.5 text-[10px] py-0.5 px-1.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors font-mono font-semibold"
                                    title="Manage Staff Credits & Loans"
                                  >
                                    <Coins className="h-2.5 w-2.5 text-amber-500" />
                                    ₹{employee.credits.toLocaleString('en-IN')}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedStaffForCredits(employee);
                                    }}
                                    className="inline-flex items-center gap-0.5 text-[10px] py-0.5 px-1.5 rounded-full bg-muted/60 text-muted-foreground hover:bg-muted border border-border/40 transition-colors"
                                    title="Add Staff Credit / Advance"
                                  >
                                    <Coins className="h-2.5 w-2.5 opacity-60" />
                                    No Loan
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Time Slots */}
                          <div className="grid grid-cols-8 lg:grid-cols-15 min-h-[80px]">
                            {timeSlots.map((slot, slotIndex) => {
                              const appointment = getAppointmentForSlot(employee.id, slot.start);
                              const slotKey = `slot-${employee.id}-${slot.start.replace(/[\s:]/g, '')}-${slotIndex}`;

                              return (
                                <div key={slotKey} className="border-l border-border/50 p-1 relative group">
                                  {appointment ? (
                                    <div className={`p-2 rounded text-xs text-white ${getStatusColor(appointment.status)} h-full flex flex-col justify-between cursor-pointer hover:shadow-soft transition-all`}>
                                      <div>
                                        <div className="font-medium text-xs opacity-90 mb-1">
                                          {slot.display}
                                        </div>
                                        <div className="font-medium truncate">
                                          {customers.find(c => c.id === appointment.customerId)?.name || 'Customer'}
                                        </div>
                                        <div className="text-xs opacity-90 truncate">
                                          {services.find(s => appointment.serviceIds.includes(s.id))?.name}
                                        </div>
                                      </div>
                                      <div className="flex justify-between items-end">
                                        <span className="text-xs">{formatPrice(appointment.total)}</span>
                                        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                                          <Button size="icon" variant="ghost" className="h-4 w-4 text-white hover:bg-white/20">
                                            <Edit className="h-2 w-2" />
                                          </Button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      onClick={() => toggleSlotAvailability(employee.id, slot.start)}
                                      className={`h-full w-full rounded cursor-pointer transition-colors flex flex-col items-center justify-center p-1 ${
                                        isSlotAvailable(employee.id, slot.start)
                                          ? 'bg-green-50 hover:bg-green-100 dark:bg-green-900/20 dark:hover:bg-green-900/30 border border-green-200 dark:border-green-800/50'
                                          : 'bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30 border border-red-200 dark:border-red-800/50'
                                      }`}
                                    >
                                      <div className="flex flex-col items-center justify-center h-full">
                                        <span className={`text-[8px] font-medium mb-0.5 ${
                                          isSlotAvailable(employee.id, slot.start)
                                            ? 'text-green-700 dark:text-green-300'
                                            : 'text-red-700 dark:text-red-300'
                                        }`}>
                                          {slot.display}
                                        </span>
                                        <div className="flex items-center">
                                          <span className={`text-[9px] ${
                                            isSlotAvailable(employee.id, slot.start)
                                              ? 'text-green-600 dark:text-green-400'
                                              : 'text-red-600 dark:text-red-400'
                                          }`}>
                                            {isSlotAvailable(employee.id, slot.start) ? 'Available' : 'Booked'}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ))
                ) : (
                  <div className="p-4 text-center text-muted-foreground">
                    No available staff members
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Available Staff and Services */}
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
          {/* Available Staff Card */}
          <Card className="bg-gradient-card border-border/50 shadow-card md:flex md:h-[calc(100dvh-10rem)] md:min-h-[32rem] md:max-h-[45rem] md:flex-col md:overflow-hidden">
            <CardHeader className="pb-3 md:shrink-0">
              <div className="flex justify-between items-center">
                <CardTitle className="text-lg">Available Staff</CardTitle>
                <Button
                  variant={editStaffMode ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setEditStaffMode(!editStaffMode)}
                >
                  {editStaffMode ? (
                    <Save className="h-4 w-4 mr-1" />
                  ) : (
                    <Edit className="h-4 w-4 mr-1" />
                  )}
                  {editStaffMode ? 'Done' : 'Edit'}
                </Button>
              </div>
            </CardHeader>
            <CardContent
              role="region"
              aria-label="Available staff list"
              tabIndex={0}
              className="space-y-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:pr-3 md:[scrollbar-gutter:stable] md:focus-visible:outline-none md:focus-visible:ring-2 md:focus-visible:ring-primary/50 md:focus-visible:ring-inset"
            >
              {employees.map((employee) => (
                <div
                  key={employee.id}
                  className="group flex min-w-0 flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors gap-2"
                >
                  <div className="flex w-full min-w-0 items-center space-x-3 sm:w-auto">
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarImage src={employee.photo} alt={employee.name} />
                      <AvatarFallback>
                        {employee.name.split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <p className="min-w-0 max-w-full truncate font-medium text-sm" title={employee.name}>{employee.name}</p>
                        {employee.staffType === 'ADMIN_STAFF' && (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-0.5">
                            <Crown className="h-2.5 w-2.5" /> Admin Staff
                          </Badge>
                        )}
                        {employee.staffType === 'MANAGER_STAFF' && (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 flex items-center gap-0.5">
                            <ShieldCheck className="h-2.5 w-2.5" /> Manager Staff
                          </Badge>
                        )}
                        {(!employee.staffType || employee.staffType === 'REGULAR_STAFF') && (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 text-muted-foreground">
                            Regular Staff
                          </Badge>
                        )}
                      </div>
                      <div className="flex min-w-0 items-center gap-2 mt-0.5">
                        <p className="min-w-0 truncate text-xs text-muted-foreground">{employee.role}</p>
                        {employee.userName && (
                          <Badge variant="secondary" className="min-w-0 max-w-[45%] truncate text-[10px] py-0 px-1.5 font-mono text-primary/80 bg-primary/10">
                            @{employee.userName}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 shrink-0">
                    {editStaffMode ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          aria-label={`Mark ${employee.name} as ${employee.available ? 'busy' : 'available'}`}
                          aria-pressed={employee.available}
                          disabled={availabilitySavingId !== null}
                          onClick={() => void handleAvailabilityToggle(employee)}
                        >
                          <div className={`w-10 h-5 rounded-full relative transition-colors ${employee.available ? 'bg-primary' : 'bg-muted-foreground/20'}`}>
                            <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${employee.available ? 'translate-x-5' : ''}`} />
                          </div>
                          <span className="ml-2">{availabilitySavingId === employee.id ? 'Saving...' : employee.available ? 'Available' : 'Busy'}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Are you sure you want to remove ${employee.name}?`)) {
                              void removeEmployee(employee.id).catch((error: Error) => toast.error(error.message));
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleEditStaff(employee)}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {employee.credits && employee.credits > 0 ? (
                          <Badge
                            variant="outline"
                            className="text-[11px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-mono font-medium px-2 py-0.5"
                          >
                            <Coins className="h-3 w-3 mr-1 text-amber-500" />
                            ₹{employee.credits.toLocaleString('en-IN')}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-muted-foreground border-border/60 px-2 py-0.5">
                            No Loan
                          </Badge>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs border-amber-500/30 hover:bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStaffForCredits(employee);
                          }}
                          title="Manage Staff Credits & Loans"
                        >
                          <HandCoins className="h-3.5 w-3.5 mr-1" />
                          Credits
                        </Button>
                        <Badge
                          key={`status-${employee.id}`}
                          variant={employee.available ? "default" : "secondary"}
                        >
                          {employee.available ? 'Available' : 'Busy'}
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <Button
                variant="outline"
                className="w-full mt-2"
                onClick={() => {
                  setEditingStaff(null);
                  setStaffForm({
                    name: '',
                    role: 'Hair Stylist',
                    email: '',
                    phone: '',
                    startTime: '09:00',
                    endTime: '18:00',
                    photo: '',
                    specialties: [],
                    userName: '',
                    password: '',
                    staffType: 'REGULAR_STAFF'
                  });
                  setShowPassword(false);
                  setShowAddStaff(true);
                }}
              >
                <UserPlus className="h-4 w-4 mr-2" />
                Add Staff Member
              </Button>
            </CardContent>
          </Card>

          {/* Add / Edit Staff Pop-up Modal */}
          <Dialog
            open={showAddStaff}
            onOpenChange={(open) => {
              setShowAddStaff(open);
              if (!open) {
                setEditingStaff(null);
                setStaffForm({
                  name: '',
                  role: 'Hair Stylist',
                  email: '',
                  phone: '',
                  startTime: '09:00',
                  endTime: '18:00',
                  photo: '',
                  specialties: [],
                  userName: '',
                  password: '',
                  staffType: 'REGULAR_STAFF'
                });
                setShowPassword(false);
              }
            }}
          >
            <DialogContent className="w-[95vw] sm:max-w-[550px] max-h-[90vh] overflow-y-auto p-4 sm:p-6">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-primary" />
                  {editingStaff ? 'Edit Staff Member' : 'Add New Staff Member'}
                </DialogTitle>
                <DialogDescription>
                  {editingStaff
                    ? 'Update staff member details, schedule hours, and specialties.'
                    : 'Fill in the information to register a new staff member.'}
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleAddStaff} className="space-y-4 py-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="staffName">Full Name</Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="staffName"
                        name="name"
                        value={staffForm.name}
                        onChange={handleStaffInputChange}
                        placeholder="John Doe"
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="staffRole">Role</Label>
                    <Select
                      value={staffForm.role}
                      onValueChange={(value) => setStaffForm({...staffForm, role: value})}
                    >
                      <SelectTrigger className="w-full">
                        <Briefcase className="h-4 w-4 mr-2 text-muted-foreground" />
                        <SelectValue placeholder="Select role" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Hair Stylist">Hair Stylist</SelectItem>
                        <SelectItem value="Barber">Barber</SelectItem>
                        <SelectItem value="Beautician">Beautician</SelectItem>
                        <SelectItem value="Nail Technician">Nail Technician</SelectItem>
                        <SelectItem value="Massage Therapist">Massage Therapist</SelectItem>
                        <SelectItem value="Receptionist">Receptionist</SelectItem>
                        <SelectItem value="Manager">Manager</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Staff Commission Type (Admin Exclusive) */}
                {isAdminUser && (
                  <div className="space-y-2 p-3 bg-amber-500/10 dark:bg-amber-500/5 rounded-lg border border-amber-500/20">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="staffType" className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400 text-xs">
                        <Crown className="h-4 w-4" />
                        Staff Commission Type (Admin Exclusive)
                      </Label>
                      <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/30">
                        Commission Control
                      </Badge>
                    </div>
                    <Select
                      value={staffForm.staffType || 'REGULAR_STAFF'}
                      onValueChange={(value: StaffType) => setStaffForm({...staffForm, staffType: value})}
                    >
                      <SelectTrigger className="w-full bg-background border-amber-500/40">
                        <SelectValue placeholder="Select staff commission type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="REGULAR_STAFF">
                          Regular Staff (55% Admin / 45% Staff Split)
                        </SelectItem>
                        <SelectItem value="MANAGER_STAFF">
                          Manager Staff (100% Eligible Services, 0% Admin Cut)
                        </SelectItem>
                        <SelectItem value="ADMIN_STAFF">
                          Admin Staff (100% Admin Owner Retained)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Only Admins can change staff commission types. Managers and regular staff are restricted from elevating profiles.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="staffEmail">Email</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="staffEmail"
                        name="email"
                        type="email"
                        value={staffForm.email}
                        onChange={handleStaffInputChange}
                        placeholder="john@example.com"
                        className="pl-9"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="staffPhone">Phone</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="staffPhone"
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={staffForm.phone}
                        onChange={handleStaffInputChange}
                        placeholder="10-digit mobile number"
                        className="pl-9 font-mono"
                        required
                      />
                      <span className="text-[10px] text-muted-foreground block mt-1">
                        10 digits starting with 6, 7, 8, or 9
                      </span>
                    </div>
                  </div>
                </div>

                {/* Staff Staff record (Username & Password) */}
                <div className="p-3.5 bg-muted/40 rounded-lg border border-border/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <KeyRound className="h-3.5 w-3.5 text-primary" />
                      Staff Staff record
                    </div>
                    <Badge variant="outline" className="text-[10px] text-muted-foreground py-0">
                      Record details
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="staffUserName">Username</Label>
                      <div className="relative">
                        <UserCheck className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          id="staffUserName"
                          name="userName"
                          value={staffForm.userName}
                          onChange={handleStaffInputChange}
                          placeholder="e.g. rahul_stylist"
                          className="pl-9 font-mono text-sm"
                          required
                        />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">This saves the staff record only. Create or manage the verified login account separately through account administration.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="startTime">Start Time</Label>
                    <div className="relative">
                      <Clock3 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="startTime"
                        name="startTime"
                        type="time"
                        value={staffForm.startTime}
                        onChange={handleStaffInputChange}
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="endTime">End Time</Label>
                    <div className="relative">
                      <Clock4 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="endTime"
                        name="endTime"
                        type="time"
                        value={staffForm.endTime}
                        onChange={handleStaffInputChange}
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Specialties</Label>
                  <div className="flex flex-wrap gap-2">
                    {['Haircut', 'Coloring', 'Styling', 'Shaving', 'Facial', 'Manicure', 'Pedicure', 'Massage'].map(specialty => (
                      <Button
                        key={specialty}
                        type="button"
                        variant={staffForm.specialties.includes(specialty) ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setStaffForm(prev => ({
                            ...prev,
                            specialties: prev.specialties.includes(specialty)
                              ? prev.specialties.filter(s => s !== specialty)
                              : [...prev.specialties, specialty]
                          }));
                        }}
                      >
                        {staffForm.specialties.includes(specialty) && <Check className="h-3 w-3 mr-1" />}
                        {specialty}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Staff Photo</Label>
                  <div className="flex flex-col xs:flex-row items-center xs:items-center gap-3 sm:space-x-4 sm:gap-0">
                    <div className="relative h-20 w-20 rounded-full border-2 border-dashed border-muted-foreground/25 flex items-center justify-center overflow-hidden shrink-0">
                      {staffForm.photo ? (
                        <img
                          src={staffForm.photo}
                          alt="Staff preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="text-center p-2">
                          <User className="h-6 w-6 mx-auto text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">Preview</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-center xs:justify-start gap-2">
                      <input
                        type="file"
                        id="staffPhoto"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            try { const photo = await uploadImageToCloudinary(file, 'saloniq/admin/staff', 'staff'); setStaffForm(prev => ({ ...prev, photo })); }
                            catch (error) { toast.error(error instanceof Error ? error.message : 'Photo upload failed.'); }
                          }
                        }}
                      />
                      <ImageUploadHint kind="profile" />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => document.getElementById('staffPhoto')?.click()}
                      >
                        <Upload className="h-4 w-4 mr-2" />
                        {staffForm.photo ? 'Change Photo' : 'Upload Photo'}
                      </Button>
                      {staffForm.photo && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setStaffForm(prev => ({ ...prev, photo: '' }))}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-2 sm:gap-0 pt-4 border-t">
                  <Button
                    variant="outline"
                    type="button"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      setShowAddStaff(false);
                      setEditingStaff(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isStaffSaving} className="w-full sm:w-auto">
                    {editingStaff ? 'Update Staff' : 'Add Staff'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Services Card */}
          <Card className="bg-gradient-card border-border/50 shadow-card md:flex md:h-[calc(100dvh-10rem)] md:min-h-[32rem] md:max-h-[45rem] md:flex-col md:overflow-hidden">
            <CardHeader className="pb-3 md:shrink-0">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <CardTitle className="text-lg">Services</CardTitle>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button asChild variant="outline" size="sm" className="h-8 text-xs shrink-0">
                    <Link to="/admin/services">
                      <ExternalLink className="h-3.5 w-3.5 mr-1" />
                      Manage Catalogue
                    </Link>
                  </Button>
                  <Button
                    variant={editServicesMode ? "default" : "ghost"}
                    size="sm"
                    className="h-8 shrink-0"
                    onClick={() => setEditServicesMode(!editServicesMode)}
                  >
                    {editServicesMode ? (
                      <Save className="h-4 w-4 mr-1" />
                    ) : (
                      <Edit className="h-4 w-4 mr-1" />
                    )}
                    {editServicesMode ? 'Done' : 'Edit'}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent
              role="region"
              aria-label="Services list"
              tabIndex={0}
              className="space-y-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:pr-3 md:[scrollbar-gutter:stable] md:focus-visible:outline-none md:focus-visible:ring-2 md:focus-visible:ring-primary/50 md:focus-visible:ring-inset"
            >
              {editServicesMode && (
                <div className="space-y-4 p-4 bg-muted/30 rounded-lg mb-4">
                  <h4 className="font-medium">
                    {editingService ? 'Edit Service' : 'Add New Service'}
                  </h4>
                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="serviceName">Service Name</Label>
                      <Input
                        id="serviceName"
                        value={editingService?.name || newService.name}
                        onChange={(e) =>
                          editingService
                            ? setEditingService({...editingService, name: e.target.value})
                            : setNewService({...newService, name: e.target.value})
                        }
                        placeholder="e.g., Haircut & Styling"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div>
                        <Label htmlFor="duration">Duration (minutes)</Label>
                        <Input
                          id="duration"
                          type="number"
                          value={editingService?.duration || newService.duration}
                          onChange={(e) => {
                            const value = parseInt(e.target.value) || 0;
                            editingService
                              ? setEditingService({...editingService, duration: value})
                              : setNewService({...newService, duration: value});
                          }}
                        />
                      </div>
                      <div>
                        <Label htmlFor="price">Price (₹)</Label>
                        <Input
                          id="price"
                          type="number"
                          value={editingService?.price || newService.price}
                          onChange={(e) => {
                            const value = parseInt(e.target.value) || 0;
                            editingService
                              ? setEditingService({...editingService, price: value})
                              : setNewService({...newService, price: value});
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="schedule-service-gender">Service For</Label>
                      <select
                        id="schedule-service-gender"
                        value={(editingService?.genderApplicable || newService.genderApplicable) ?? ''}
                        onChange={(event) => {
                          const gender = event.target.value as 'Men' | 'Women';
                          editingService
                            ? setEditingService({ ...editingService, genderApplicable: gender })
                            : setNewService({ ...newService, genderApplicable: gender });
                        }}
                        className="w-full h-10 rounded-md border border-input bg-background px-3"
                      >
                        <option value="">Select Men or Women</option>
                        <option value="Men">Men</option>
                        <option value="Women">Women</option>
                      </select>
                    </div>
                    <div className="flex space-x-2 pt-2">
                      <Button
                        onClick={() => {
                          if ((editingService?.genderApplicable || newService.genderApplicable) !== 'Men'
                            && (editingService?.genderApplicable || newService.genderApplicable) !== 'Women') {
                            toast.error('Choose Men or Women for this service.');
                            return;
                          }
                          if (editingService) {
                            updateService(editingService.id, editingService);
                            setEditingService(null);
                          } else {
                            const newServiceObj = {
                              ...newService,
                              description: newService.description || `${newService.name} service`,
                              category: 'hair' // Default category
                            };
                            addService(newServiceObj);
                            setNewService({
                              name: '',
                              genderApplicable: undefined,
                              duration: 30,
                              price: 0,
                              category: 'hair',
                              description: ''
                            });
                          }
                        }}
                        disabled={!newService.name && !editingService}
                      >
                        <Save className="h-4 w-4 mr-1" />
                        {editingService ? 'Update' : 'Add'}
                      </Button>
                      {editingService && (
                        <Button
                          variant="outline"
                          onClick={() => setEditingService(null)}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                {services.map((service) => (
                  <div
                    key={service.id}
                    className="group flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">
                        {service.name}
                        {editServicesMode && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            ID: {service.id.split('-')[1]}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {service.duration} min • {formatPrice(service.price)}
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Badge
                        key={`category-${service.id}`}
                        variant="outline"
                        className="capitalize text-[10px] sm:text-xs shrink-0"
                      >
                        {service.category}
                      </Badge>
                      {editServicesMode && (
                        <div className="flex space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setEditingService(service)}
                          >
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={async () => {
                              if (window.confirm(`Permanently delete "${service.name}"?`)) {
                                try {
                                  await deleteService(service.id);
                                  if (editingService?.id === service.id) {
                                    setEditingService(null);
                                  }
                                } catch {
                                  toast.error('Failed to delete service.');
                                }
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {!editServicesMode && (
                <Button
                  variant="outline"
                  className="w-full mt-2"
                  onClick={() => setEditServicesMode(true)}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add New Service
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )}

      {/* Mobile Appointment Detail Modal */}
      <Dialog
        open={!!selectedAppointmentForDetails}
        onOpenChange={(open) => {
          if (!open) setSelectedAppointmentForDetails(null);
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-[460px] p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
          {selectedAppointmentForDetails && (() => {
            const apt = appointments.find(a => a.id === selectedAppointmentForDetails.id) || selectedAppointmentForDetails;
            const staff = employees.find(e => e.id === apt.employeeId);
            const cust = customers.find(c => c.id === apt.customerId);
            const customerName = cust?.name || apt.customerName || apt.customer || 'Customer';
            const customerPhone = cust?.phone || apt.phone;
            const matchedServices = services.filter(s => apt.serviceIds?.includes(s.id));
            const totalDuration = matchedServices.reduce((sum, s) => sum + (s.duration || 30), 0);

            return (
              <div className="space-y-4">
                <DialogHeader className="text-left space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-primary" />
                      Appointment Details
                    </DialogTitle>
                    <Badge
                      variant={
                        apt.status === 'completed'
                          ? 'default'
                          : apt.status === 'cancelled'
                          ? 'destructive'
                          : 'secondary'
                      }
                      className={`text-[10px] uppercase font-bold py-0.5 px-2 ${
                        apt.status === 'completed'
                          ? 'bg-emerald-600 text-white'
                          : apt.status === 'scheduled'
                          ? 'bg-blue-600 text-white'
                          : ''
                      }`}
                    >
                      {apt.status}
                    </Badge>
                  </div>
                  <DialogDescription className="text-xs">
                    Booking ID: <span className="font-mono text-foreground font-medium">{apt.id}</span>
                  </DialogDescription>
                </DialogHeader>

                {/* Date & Time info box */}
                <div className="grid grid-cols-2 gap-2 p-3 bg-muted/40 rounded-xl border border-border/60">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Date</span>
                    <p className="text-xs font-semibold text-foreground flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-primary" />
                      {apt.date}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Time & Duration</span>
                    <p className="text-xs font-semibold text-foreground flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3 text-primary" />
                      {apt.time || 'Unset'} {totalDuration > 0 && `(${totalDuration}m)`}
                    </p>
                  </div>
                </div>

                {/* Customer Information */}
                <div className="p-3 bg-card rounded-xl border border-border/70 space-y-2">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    Customer Information
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{customerName}</p>
                      {customerPhone && (
                        <p className="text-xs text-muted-foreground font-mono mt-0.5">{customerPhone}</p>
                      )}
                    </div>
                    {customerPhone && (
                      <a
                        href={`tel:${customerPhone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-semibold transition-colors shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Call
                      </a>
                    )}
                  </div>
                </div>

                {/* Staff Member */}
                <div className="p-3 bg-card rounded-xl border border-border/70 space-y-2">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    Assigned Staff Member
                  </span>
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-9 w-9 border border-border shrink-0">
                      <AvatarImage src={staff?.photo} alt={staff?.name || 'Staff'} />
                      <AvatarFallback className="text-xs font-bold">
                        {(staff?.name || 'S').split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{staff?.name || apt.employeeName || 'Assigned Staff'}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{staff?.role || 'Salon Specialist'}</p>
                    </div>
                  </div>
                </div>

                {/* Services list */}
                <div className="p-3 bg-card rounded-xl border border-border/70 space-y-2">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    Selected Services
                  </span>
                  {matchedServices.length > 0 ? (
                    <div className="space-y-1.5">
                      {matchedServices.map(srv => (
                        <div key={srv.id} className="flex items-center justify-between text-xs py-0.5">
                          <span className="font-medium text-foreground">{srv.name} ({srv.duration}m)</span>
                          <span className="font-mono font-semibold text-foreground">{formatPrice(srv.price)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-foreground font-medium">
                      {apt.serviceName || apt.service || 'Standard Service'}
                    </p>
                  )}
                  <div className="pt-2 border-t border-border/60 flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Total Amount</span>
                    <span className="text-sm font-mono font-bold text-primary">{formatPrice(apt.total)}</span>
                  </div>
                  {apt.paymentStatus && (
                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <span className="text-muted-foreground">Payment Status</span>
                      <Badge variant="outline" className="text-[10px] uppercase font-mono font-bold">
                        {apt.paymentStatus}
                      </Badge>
                    </div>
                  )}
                </div>

                {/* Notes if any */}
                {apt.notes && (
                  <div className="p-3 bg-muted/30 rounded-xl border border-border/50 text-xs">
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold block mb-0.5">Notes</span>
                    <p className="text-muted-foreground">{apt.notes}</p>
                  </div>
                )}

                {/* Quick Status Action Buttons */}
                <div className="pt-2 space-y-2">
                  <div className="text-[10px] uppercase font-semibold text-muted-foreground">Quick Status Update</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant={apt.status === 'completed' ? 'secondary' : 'default'}
                      disabled={apt.status === 'completed'}
                      className="text-xs h-9 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                      onClick={async () => {
                        try {
                          await updateAppointment(apt.id, { status: 'completed' });
                          setSelectedAppointmentForDetails({ ...apt, status: 'completed' });
                        } catch (error) { toast.error(error instanceof Error ? error.message : 'Appointment change was not saved.'); }
                      }}
                    >
                      <Check className="h-3.5 w-3.5 mr-1" />
                      {apt.status === 'completed' ? 'Completed' : 'Mark Completed'}
                    </Button>
                    <Button
                      size="sm"
                      variant={apt.status === 'cancelled' ? 'secondary' : 'destructive'}
                      disabled={apt.status === 'cancelled'}
                      className="text-xs h-9"
                      onClick={async () => {
                        try {
                          await updateAppointment(apt.id, { status: 'cancelled' });
                          setSelectedAppointmentForDetails({ ...apt, status: 'cancelled' });
                        } catch (error) { toast.error(error instanceof Error ? error.message : 'Appointment change was not saved.'); }
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1" />
                      {apt.status === 'cancelled' ? 'Cancelled' : 'Cancel Booking'}
                    </Button>
                  </div>
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    variant="outline"
                    className="w-full text-xs h-9"
                    onClick={() => setSelectedAppointmentForDetails(null)}
                  >
                    Close
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Staff Credit / Loan Modal */}
      <StaffCreditModal
        staff={activeSelectedStaff}
        isOpen={!!activeSelectedStaff}
        onClose={() => setSelectedStaffForCredits(null)}
      />
    </div>
  );
}
