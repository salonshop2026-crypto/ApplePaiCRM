import { Customer } from '@/contexts/CustomersContext';
import { Appointment } from '@/contexts/AppointmentsContext';

/**
 * Normalizes an Indian phone number to its 10-digit base format.
 * Strips all non-digit characters and handles:
 * - "+91 98765 43210" -> "9876543210"
 * - "09876543210"     -> "9876543210"
 * - "98765-43210"     -> "9876543210"
 * - "919876543210"    -> "9876543210"
 * - "9876543210"      -> "9876543210"
 *
 * Returns null if the phone is missing, too short, or invalid.
 */
export function normalizeIndianPhone(phone?: string | null): string | null {
  if (!phone || typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;

  // 12 digits starting with country code 91
  if (digits.length === 12 && digits.startsWith('91')) {
    const base = digits.slice(2);
    return isValidIndianBaseMobile(base) ? base : null;
  }

  // 11 digits starting with trunk prefix 0
  if (digits.length === 11 && digits.startsWith('0')) {
    const base = digits.slice(1);
    return isValidIndianBaseMobile(base) ? base : null;
  }

  // Exact 10-digit mobile number
  if (digits.length === 10) {
    return isValidIndianBaseMobile(digits) ? digits : null;
  }

  // Handle leading 091 (13 digits)
  if (digits.length === 13 && digits.startsWith('091')) {
    const base = digits.slice(3);
    return isValidIndianBaseMobile(base) ? base : null;
  }

  // If longer than 10 digits, slice the last 10 if prefixed with valid codes
  if (digits.length > 10) {
    const last10 = digits.slice(-10);
    if (isValidIndianBaseMobile(last10)) {
      return last10;
    }
  }

  return null;
}

/**
 * Validates whether a 10-digit string conforms to Indian mobile numbering (starts with 6, 7, 8, or 9).
 */
export function isValidIndianBaseMobile(phone10: string): boolean {
  return /^[6-9]\d{9}$/.test(phone10);
}

/**
 * Formats a normalized or raw Indian phone into canonical presentation: "+91 XXXXX XXXXX".
 */
export function formatIndianPhoneDisplay(phone?: string | null): string {
  const norm = normalizeIndianPhone(phone);
  if (!norm) return phone?.trim() || '—';
  return `+91 ${norm.slice(0, 5)} ${norm.slice(5)}`;
}

/**
 * Normalizes an email address by trimming whitespace and converting to lowercase.
 * Returns null if the email is invalid or missing.
 */
export function normalizeEmail(email?: string | null): string | null {
  if (!email || typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return null;
  // Standard RFC-compliant check for reasonable email structures
  if (/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export interface ExtractedCustomerDetails {
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  gender?: 'male' | 'female';
  shopId?: string | number;
}

/**
 * Extracts available customer details from an appointment record, notes, and existing customer references.
 */
export function extractAppointmentCustomerDetails(
  apt: Appointment,
  customers: Customer[] = []
): ExtractedCustomerDetails {
  // If appointment references a known customer in context
  const existingCustomer = apt.customerId && apt.customerId !== 'cust-public-online'
    ? customers.find((c) => c && c.id === apt.customerId && String(c.shopId)===String(apt.shopId??apt.shop_id))
    : undefined;

  const notesStr = typeof apt.notes === 'string' ? apt.notes : '';

  // Extract name: direct property, existing customer, or notes pattern "Public Booking: Name (Phone)"
  const notesNameMatch = notesStr.match(/Public Booking:\s*([^(,]+)/i);
  const nameFromNotes = notesNameMatch?.[1]?.trim();
  const name =
    existingCustomer?.name ||
    apt.customerName ||
    apt.customer ||
    nameFromNotes ||
    'Walk-in Customer';

  // Extract phone: direct property, existing customer, or notes pattern
  const notesPhoneMatch = notesStr.match(/\(([^)]+)\)/);
  const rawNotesPhone = notesPhoneMatch?.[1]?.trim();
  const rawPhone =
    existingCustomer?.phone ||
    apt.phone ||
    (apt as unknown as { customerPhone?: string }).customerPhone ||
    rawNotesPhone ||
    null;
  const phone = normalizeIndianPhone(rawPhone);

  // Extract email: direct property, existing customer, or email pattern within notes
  const notesEmailMatch = notesStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const rawNotesEmail = notesEmailMatch?.[0];
  const rawEmail =
    existingCustomer?.email ||
    (apt as unknown as { email?: string; customerEmail?: string }).customerEmail ||
    (apt as unknown as { email?: string }).email ||
    rawNotesEmail ||
    null;
  const email = normalizeEmail(rawEmail);

  // Gender if available
  const gender = existingCustomer?.gender;

  // Clean salon notes
  const notes = apt.notes || existingCustomer?.notes || null;

  const shopId = apt.shopId || apt.shop_id || existingCustomer?.shopId;

  return {
    name,
    phone,
    email,
    notes,
    gender,
    shopId,
  };
}

export interface CustomerLookupIndex {
  byPhone: Map<string, Customer>;
  byEmail: Map<string, Customer>;
  byId: Map<string, Customer>;
}

/**
 * Builds an in-memory lookup index for $O(1)$ customer matching.
 * Scopes to a specific shop if shopId is provided.
 */
export function buildCustomerLookupIndex(
  customers: Customer[] = [],
  shopId?: string | number
): CustomerLookupIndex {
  const byPhone = new Map<string, Customer>();
  const byEmail = new Map<string, Customer>();
  const byId = new Map<string, Customer>();

  const targetShopStr = shopId !== undefined && shopId !== null ? String(shopId) : null;

  for (const c of customers) {
    if (!c) continue;
    // Shop isolation filter if specified
    if (targetShopStr && String(c.shopId) !== targetShopStr) {
      continue;
    }

    if (c.id) {
      byId.set(c.id, c);
    }

    const normPhone = normalizeIndianPhone(c.phone);
    if (normPhone && !byPhone.has(normPhone)) {
      byPhone.set(normPhone, c);
    }

    const normEmail = normalizeEmail(c.email);
    if (normEmail && !byEmail.has(normEmail)) {
      byEmail.set(normEmail, c);
    }
  }

  return { byPhone, byEmail, byId };
}

/**
 * Finds an existing customer for an appointment using strict matching priority:
 * 1. Match by normalized 10-digit Indian phone number when available.
 * 2. If phone is unavailable or unassigned, match by normalized email address.
 * 3. If both identifiers are available, guards against conflicting matches (different people).
 * 4. Never match by customer name alone.
 * 5. Returns null if no match found.
 */
export function findMatchingCustomer(
  apt: Appointment,
  customers: Customer[] = [],
  shopId?: string | number
): Customer | null {
  if (!apt) return null;

  const targetShop = shopId !== undefined && shopId !== null ? shopId : (apt.shopId || apt.shop_id);
  if(targetShop===undefined||targetShop===null||!Number.isFinite(Number(targetShop)))return null;
  const index = buildCustomerLookupIndex(customers, targetShop);

  return matchCustomerFromIndex(apt,index,targetShop);
}

/** Reuse a branch-scoped index for bulk reports instead of rebuilding it per appointment. */
export function matchCustomerFromIndex(apt:Appointment,index:CustomerLookupIndex,shopId:string|number):Customer|null {
  if(!apt)return null;
  const branch=apt.shopId??apt.shop_id;
  if(branch!==undefined&&Number(branch)!==Number(shopId))return null;
  // 0. If customerId already points to a genuine, existing customer record in this shop
  if (apt.customerId && apt.customerId !== 'cust-public-online') {
    const existingById = index.byId.get(apt.customerId);
    if (existingById) {
      return existingById;
    }
  }

  const details = extractAppointmentCustomerDetails(apt, []);
  const aptPhoneNorm = details.phone;
  const aptEmailNorm = details.email;

  // Rule 6: Never match by name alone! If both phone and email are missing, return null.
  if (!aptPhoneNorm && !aptEmailNorm) {
    return null;
  }

  const matchByPhone = aptPhoneNorm ? index.byPhone.get(aptPhoneNorm) || null : null;
  const matchByEmail = aptEmailNorm ? index.byEmail.get(aptEmailNorm) || null : null;

  // Rule 3: Both identifiers are available -> careful conflict detection
  if (aptPhoneNorm && aptEmailNorm) {
    // Both matched different existing customer records -> conflict!
    if (matchByPhone && matchByEmail && matchByPhone.id !== matchByEmail.id) {
      return null;
    }

    // Phone matched Customer A, but Customer A has a different email that contradicts aptEmailNorm
    if (matchByPhone) {
      const custEmailNorm = normalizeEmail(matchByPhone.email);
      if (custEmailNorm && custEmailNorm !== aptEmailNorm) {
        return null;
      }
      return matchByPhone;
    }

    // Email matched Customer B, but Customer B has a different phone that contradicts aptPhoneNorm
    if (matchByEmail) {
      const custPhoneNorm = normalizeIndianPhone(matchByEmail.phone);
      if (custPhoneNorm && custPhoneNorm !== aptPhoneNorm) {
        return null;
      }
      return matchByEmail;
    }

    // Neither phone nor email matched
    return null;
  }

  // Priority 1: Match by normalized phone number
  if (aptPhoneNorm) {
    return matchByPhone;
  }

  // Priority 2: Match by normalized email address
  if (aptEmailNorm) {
    return matchByEmail;
  }

  return null;
}

/**
 * Returns true if an appointment belongs to a customer not currently registered in the database.
 */
export function isAppointmentNewCustomer(
  apt: Appointment,
  customers: Customer[] = [],
  shopId?: string | number
): boolean {
  if (!apt) return false;
  const matched = findMatchingCustomer(apt, customers, shopId);
  return matched === null;
}
