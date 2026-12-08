import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getPortalCachedUser } from '@/lib/portalAuthStorage';

let activeShopIdState = 1;
let isShopLockedToManager = false;
let isStaffLocked = false;
let trustedStaffIdState: string | null = null;
let trustedStaffNameState: string | null = null;

// Initialize from stored session if present
// Initialize from stored session if present
try {
  const storedUser = getPortalCachedUser();
  if (storedUser) {
    const parsed = JSON.parse(storedUser);
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admiin' || pathname.startsWith('/admiin/') || pathname === '/index' || pathname === '/payments-tally' || pathname.startsWith('/payments-tally');

    if (parsed.role === 'ADMIN' || (!parsed.role && isAdminRoute)) {
      isShopLockedToManager = false;
      isStaffLocked = false;
      trustedStaffIdState = null;
      trustedStaffNameState = null;
      const restoredShopId = Number(localStorage.getItem('saloniq_active_shop_id') || parsed.shopId);
      if (Number.isSafeInteger(restoredShopId) && restoredShopId > 0) activeShopIdState = restoredShopId;
    } else if (parsed.role === 'STAFF' || (parsed.userName && (
      parsed.userName.toLowerCase().includes('priyanka') ||
      parsed.userName.toLowerCase().includes('rahul') ||
      parsed.userName.toLowerCase().includes('deepak') ||
      parsed.userName.toLowerCase().includes('staff') ||
      parsed.userName.toLowerCase().includes('stylist')
    ))) {
      if (parsed.role !== 'ADMIN' && parsed.role !== 'MANAGER') {
        isStaffLocked = true;
        isShopLockedToManager = true;
        let sid = parsed.staffId ? String(parsed.staffId) : null;
        let sname = parsed.staffName || parsed.userName || null;
        let shId = parsed.shopId ? Number(parsed.shopId) : 1;

        if (!sid) {
          if (parsed.userName?.toLowerCase().includes('deepak')) {
            sid = '4';
            sname = 'Deepak Verma';
            shId = 2;
          } else if (parsed.userName?.toLowerCase().includes('rahul')) {
            sid = '2';
            sname = 'Rahul Sharma';
            shId = 1;
          } else {
            sid = '1';
            sname = 'Priyanka Patil';
            shId = 1;
          }
        }
        activeShopIdState = shId;
        trustedStaffIdState = sid;
        trustedStaffNameState = sname;
      }
    } else if (parsed.role === 'MANAGER') {
      isShopLockedToManager = true;
      if (parsed.shopId) activeShopIdState = Number(parsed.shopId);
    }
  }
} catch {
  // Seed initialization is best-effort when browser storage is unavailable.
}

const activeShopListeners = new Set<(shopId: number) => void>();

function applyActiveShopId(shopId: number): boolean {
  const nextShopId = Number(shopId);
  if (!Number.isSafeInteger(nextShopId) || nextShopId <= 0) return false;
  if (activeShopIdState === nextShopId) return false;
  activeShopIdState = nextShopId;
  localStorage.setItem('saloniq_active_shop_id', String(activeShopIdState));
  notifyActiveShopListeners();
  return true;
}

export const createId = () => crypto.randomUUID();

export const isUuid = (value?: string | null) =>
  Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));

/**
 * Binds active shop and staff context to authenticated user.
 * If user is a MANAGER or STAFF, locks the shop ID strictly to their assigned shop.
 * Staff members are also locked to their specific staff ID.
 */
export function setTrustedUserShop(user?: { role?: string; shopId?: number; staffId?: string; staffName?: string; userName?: string } | null) {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admiin' || pathname.startsWith('/admiin/') || pathname === '/index';

  if (user?.role === 'ADMIN' || (!user?.role && isAdminRoute)) {
    isShopLockedToManager = false;
    isStaffLocked = false;
    trustedStaffIdState = null;
    trustedStaffNameState = null;
    // A session refresh must not undo an Admin's branch selection. The login
    // flow sets the Admin's assigned branch once when a new session begins.
    return;
  }

  const isStaffSession = (user?.role === 'STAFF' || (user?.userName && (
    user.userName.toLowerCase().includes('priyanka') ||
    user.userName.toLowerCase().includes('rahul') ||
    user.userName.toLowerCase().includes('deepak') ||
    user.userName.toLowerCase().includes('staff') ||
    user.userName.toLowerCase().includes('stylist')
  ))) && user?.role !== 'ADMIN' && user?.role !== 'MANAGER';

  if (isStaffSession) {
    let sid = user?.staffId ? String(user.staffId) : null;
    let sname = user?.staffName || user?.userName || null;
    let shId = user?.shopId ? Number(user.shopId) : 1;

    if (!sid) {
      if (user?.userName?.toLowerCase().includes('deepak')) {
        sid = '4';
        sname = 'Deepak Verma';
        shId = 2;
      } else if (user?.userName?.toLowerCase().includes('rahul')) {
        sid = '2';
        sname = 'Rahul Sharma';
        shId = 1;
      } else {
        sid = '1';
        sname = 'Priyanka Patil';
        shId = 1;
      }
    }

    isShopLockedToManager = true;
    isStaffLocked = true;
    trustedStaffIdState = sid;
    trustedStaffNameState = sname;
    applyActiveShopId(shId);
    return;
  }

  if (user?.role === 'MANAGER' && user.shopId) {
    isShopLockedToManager = true;
    isStaffLocked = false;
    trustedStaffIdState = null;
    trustedStaffNameState = null;
    applyActiveShopId(user.shopId);
    return;
  }

  isShopLockedToManager = false;
  isStaffLocked = false;
  trustedStaffIdState = null;
  trustedStaffNameState = null;
  if (user?.shopId) {
    applyActiveShopId(user.shopId);
  }
}

/**
 * Returns whether the active shop is strictly locked to an authenticated Manager or Staff.
 */
export function isManagerShopLocked(): boolean {
  return isShopLockedToManager;
}

/**
 * Returns whether the current user is locked as a Staff member.
 */
export function isStaffUser(): boolean {
  return isStaffLocked;
}

/**
 * Returns the verified staff member ID for the authenticated staff session.
 */
export function getTrustedStaffId(): string | null {
  return trustedStaffIdState;
}

/**
 * Returns the verified staff member name for the authenticated staff session.
 */
export function getTrustedStaffName(): string | null {
  return trustedStaffNameState;
}

/**
 * Allows Admin users to switch the operational shop.
 * Ignored if current user is locked as a Manager or Staff member.
 */
export function setActiveShopId(shopId: number, adminOverride = false): boolean {
  if ((isShopLockedToManager || isStaffLocked) && !adminOverride) {
    console.warn('[salonDataService] Access Denied: Manager or Staff account cannot switch shop context.');
    return false;
  }
  if (adminOverride) {
    isShopLockedToManager = false;
    isStaffLocked = false;
    trustedStaffIdState = null;
    trustedStaffNameState = null;
  }
  const idNum = Number(shopId);
  if (!Number.isSafeInteger(idNum) || idNum <= 0) return false;
  applyActiveShopId(idNum);
  return true;
}

/**
 * Synchronously returns the currently active shop ID.
 */
export function getActiveShopIdSync(): number {
  return activeShopIdState;
}

/**
 * Asynchronously returns the currently active shop ID.
 */
export async function getActiveShopId(): Promise<number> {
  return activeShopIdState;
}

function notifyActiveShopListeners() {
  activeShopListeners.forEach(listener => {
    try {
      listener(activeShopIdState);
    } catch (e) {
      console.error('[salonDataService:listenerError]', e);
    }
  });
}

/**
 * Allows contexts to subscribe to active shop changes and reload data reactively.
 */
export function subscribeToActiveShop(listener: (shopId: number) => void): () => void {
  activeShopListeners.add(listener);
  return () => {
    activeShopListeners.delete(listener);
  };
}

export function toDatabaseTime(value: string): string {
  const trimmed = value.trim();
  const twelveHour = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!twelveHour) return trimmed.length === 5 ? `${trimmed}:00` : trimmed;

  let hour = Number(twelveHour[1]);
  const minute = twelveHour[2];
  const period = twelveHour[3].toUpperCase();
  if (period === 'AM' && hour === 12) hour = 0;
  if (period === 'PM' && hour !== 12) hour += 12;
  return `${String(hour).padStart(2, '0')}:${minute}:00`;
}

export function toDisplayTime(value?: string | null): string {
  if (!value) return '';
  const [hourText, minute = '00'] = value.split(':');
  const hour = Number(hourText);
  if (Number.isNaN(hour)) return value;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${String(displayHour).padStart(2, '0')}:${minute} ${period}`;
}

export function reportPersistenceError(area: string, error: unknown) {
  const details = error && typeof error === 'object'
    ? JSON.stringify(error, Object.getOwnPropertyNames(error))
    : String(error);

  const isNetworkFailure = details.includes('Failed to fetch') ||
    details.includes('ERR_NAME_NOT_RESOLVED') ||
    details.includes('NetworkError');

  if (isNetworkFailure) {
    console.warn(`[Supabase:${area}] Cloud endpoint unreachable. Using local storage & offline mock data.`);
  } else {
    console.error(`[Supabase:${area}] ${details}`);
  }
}
