// Shared CRM types. Operational records come from Supabase; no sample records.

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  gender: 'male' | 'female';
  visitCount: number;
  lastVisit: string;
  totalSpent: number;
  pendingAmount?: number;
  preferredServices: string[];
  notes: string;
  photo: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  specialties: string[];
  rating: number;
  photo: string;
  available: boolean;
  nextAvailable: string;
  workingHours: {
    start: string;
    end: string;
  };
}

export interface Service {
  id: string;
  name: string;
  duration: number;
  price: number;
  category: string;
  description: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  stock: number;
  description: string;
  brand: string;
}

export interface Appointment {
  id: string;
  customerId: string;
  employeeId: string;
  serviceIds: string[];
  date: string;
  time: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  total: number;
  notes: string;
}

export type PaymentMethod = 'cash' | 'card' | 'upi';

export type PaymentStatus = 'pending' | 'completed' | 'failed' | 'cancelled';

export interface Transaction {
  id: string;
  customerId: string;
  employeeId: string;
  type: 'service' | 'product';
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    price: number;
  }>;
  total: number;
  paymentMethod: PaymentMethod;
  date: string;
}

export interface TallyItem {
  id: string;
  appointmentId?: string;
  date: string;
  time: string;
  customerName: string;
  customerPhone: string;
  staffName: string;
  services: { name: string; price: number }[];
  totalCost: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentDate: string;
  upiTransactionId?: string;
  shopId?: string;
  shop_id?: string | number;
}

export interface DashboardAlert {
  id: string;
  type: 'stock' | 'membership' | 'payment';
  title: string;
  description: string;
  count: number;
  details?: string;
}

export interface StaffPerformance {
  id: string;
  name: string;
  initials: string;
  servicesCount: number;
  revenue: number;
  commission: number;
}

export interface CustomerRetentionStats {
  repeatRate: number;
  totalCustomers: number;
  returningCustomers: number;
  avgVisitIntervalDays: number;
  insight: string;
}

export interface BusinessSummaryMetric {
  id: string;
  label: string;
  value: string;
  growth: string;
  isPositive: boolean;
}
