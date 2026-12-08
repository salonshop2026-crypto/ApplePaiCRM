import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { provisionAccount, setStaffPassword } from '@/services/accountProvisioning';
import { normalizeShopName } from '@/lib/shopHours';
import { saveCrmLoginAccount } from '@/services/adminCrmAccountService';
import { seedBranchBookingCatalog } from '@/services/branchBookingCatalog';

export interface Shop {
  [key: string]: string; // Map of shopId to shopName
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  statusCode: number;
  data: T | null;
  timestamp: string;
  error: string | null;
}

export interface DocumentMetadata {
  name: string;
  url?: string;
  fileSize?: number;
  fileType?: string;
  uploadedAt: string;
  maskedNumber?: string;
  verified?: boolean;
  isPrivate: boolean;
}

export interface ShopManager {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  userName: string;
  password?: string;
  role: 'MANAGER' | 'ADMIN';
  photoUrl?: string;
  aadhaarDoc?: DocumentMetadata;
  panDoc?: DocumentMetadata;
  status: 'active' | 'inactive';
  assignedShopId: string;
  assignedAt: string;
}

export interface ShopAdmin {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  photoUrl?: string;
}

export interface ManagerHistoryItem {
  id: string;
  managerId: string;
  fullName: string;
  role: string;
  startedAt: string;
  endedAt: string;
  replacedBy?: string;
}

export interface ShopStaff {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  userName: string;
  password?: string;
  photo?: string;
  available: boolean;
  specialties: string[];
  rating: number;
  joiningDate?: string;
  workingHours?: {
    start: string;
    end: string;
  };
  aadhaarDoc?: DocumentMetadata;
  panDoc?: DocumentMetadata;
  shopId: string;
  status: 'active' | 'inactive';
}

export interface ShopRecord {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  ownerName: string;
  openingHours: string;
  status: 'active' | 'inactive';
  isAvailable: boolean;
  managerId?: string;
  manager?: ShopManager;
  adminManagers?: ShopAdmin[];
  managerHistory?: ManagerHistoryItem[];
  staffCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ShopStatusResponse {
  isAvailable: boolean;
  shopId: number;
}

export interface RegisterShopRequest {
  shopName?: string;
  address?: string;
  phoneNumber?: string;
  email?: string;
  ownerName?: string;
}

export function generateSecureTemporaryPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
  const array = new Uint32Array(12);
  crypto.getRandomValues(array);
  return Array.from(array).map(n => chars[n % chars.length]).join('');
}

export function maskAadhaar(aadhaar?: string): string {
  if (!aadhaar) return '';
  const digits = aadhaar.replace(/\D/g, '');
  if (digits.length <= 4) return digits;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function maskPan(pan?: string): string {
  if (!pan) return '';
  const clean = pan.trim().toUpperCase();
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 2)}XXX${clean.slice(-2)}`;
}


const LOCAL_STORAGE_KEY = 'saloniq_shops_records';
const LOCAL_STAFF_KEY = 'saloniq_staff';

type LocalStaffRecord = ShopStaff & {
  staffType?: string;
  profileUserId?: string;
};

interface DatabaseShopRow {
  id: string | number;
  shop_name: string;
  address?: string | null;
  phone_number?: string | null;
  email?: string | null;
  owner_name?: string | null;
  opening_hours?: string | null;
  is_available?: boolean | null;
  manager_id?: string | null;
  manager_name?: string | null;
  manager_phone?: string | null;
  manager_email?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface DatabaseStaffRow {
  id: string | number;
  shop_id: string | number;
  name: string;
  role?: string | null;
  phone_number?: string | null;
  email?: string | null;
  user_name?: string | null;
  photo?: string | null;
  available?: boolean | null;
  specialties?: string[] | null;
  rating?: number | string | null;
  working_start?: string | null;
  working_end?: string | null;
  created_at?: string | null;
  aadhaar_doc_url?: string | null;
  aadhaar_number?: string | null;
  pan_doc_url?: string | null;
  pan_number?: string | null;
}

function managerFromShop(row: DatabaseShopRow): ShopManager | undefined {
  if (!row.manager_name) return undefined;
  const shopId = String(row.id);
  return {
    id: row.manager_id || `shop-${shopId}-manager`,
    fullName: row.manager_name,
    phone: row.manager_phone || '',
    email: row.manager_email || '',
    userName: (row.manager_phone || '').replace(/\D/g, '').slice(-10),
    role: 'MANAGER',
    status: 'active',
    assignedShopId: shopId,
    assignedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

function mapDatabaseShop(row: DatabaseShopRow, staffCount: number): ShopRecord {
  return {
    id: String(row.id),
    name: row.shop_name,
    address: row.address || '',
    phone: row.phone_number || '',
    email: row.email || '',
    ownerName: row.owner_name || '',
    openingHours: row.opening_hours || '09:00 - 00:00',
    status: row.is_available === false ? 'inactive' : 'active',
    isAvailable: row.is_available !== false,
    managerId: row.manager_id || undefined,
    manager: managerFromShop(row),
    staffCount,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

function getLocalStaff(): LocalStaffRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STAFF_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export const shopService = {
  /** Loads existing branches without creating sample data. */
  // Kept for older callers; reading branches never creates sample records.
  seedPredefinedShops: async (): Promise<ShopRecord[]> => shopService.getShopsList(),

  /** Public catalogue read: does not depend on private profile/RPC access. */
  getPublicShopsList: async (): Promise<ShopRecord[]> => {
    if (!isSupabaseConfigured) throw new Error('Database connection is not configured.');
    const { data, error } = await supabase.from('shops').select('*').order('id');
    if (error) throw error;
    return ((data || []) as DatabaseShopRow[]).map(row => mapDatabaseShop(row, 0));
  },

  getShopsList: async (): Promise<ShopRecord[]> => {
    if (!isSupabaseConfigured) throw new Error('Database connection is not configured.');
    const { data, error } = await supabase.from('shops').select('*').order('id');
    if (error) throw error;
    const { data: staff, error: staffError } = await supabase.rpc('get_shop_staff_counts');
    if (staffError) throw staffError;
    let adminManagers: ShopAdmin[] = [];
    if ((data || []).some(row => String(row.id) === '1')) {
      const { data: admins, error: adminsError } = await supabase.from('profiles')
        .select('id, full_name, user_name, email, phone_number, photo_url')
        .eq('role', 'ADMIN').eq('is_active', true).order('full_name');
      if (adminsError) throw adminsError;
      adminManagers = (admins || []).map(admin => ({
        id: admin.id,
        fullName: admin.full_name || admin.user_name || admin.email || 'Admin',
        email: admin.email || '',
        phone: admin.phone_number || '',
        photoUrl: admin.photo_url || undefined,
      }));
    }
    const managerIds = (data || []).map(row => row.manager_id).filter(Boolean);
    const managerProfiles = managerIds.length
      ? await supabase.from('profiles').select('id, user_name, is_active').in('id', managerIds)
      : { data: [], error: null };
    if (managerProfiles.error) throw managerProfiles.error;
    const shops: ShopRecord[] = (data || []).map(row => ({
      id: String(row.id), name: row.shop_name, address: row.address || '',
      phone: row.phone_number || '', email: row.email || '', ownerName: row.owner_name || '',
      openingHours: row.opening_hours || '', status: row.is_available === false ? 'inactive' : 'active',
      isAvailable: row.is_available !== false,
      staffCount: Number((staff || []).find((member: {shop_id: number;staff_count: number}) => String(member.shop_id) === String(row.id))?.staff_count || 0),
      createdAt: row.created_at || '', updatedAt: row.updated_at || '',
      managerId: row.manager_id ? String(row.manager_id) : undefined,
      adminManagers: String(row.id) === '1' ? adminManagers : undefined,
      manager: row.manager_name ? {
        id: String(row.manager_id || `shop-${row.id}-manager`), fullName: row.manager_name,
        phone: row.manager_phone || '', email: row.manager_email || '',
        userName: managerProfiles.data?.find(profile => profile.id === row.manager_id)?.user_name || row.manager_email || '',
        role: 'MANAGER', status: managerProfiles.data?.find(profile => profile.id === row.manager_id)?.is_active === false ? 'inactive' : 'active', assignedShopId: String(row.id), assignedAt: row.updated_at || '',
      } : undefined,
    }));
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(shops));
    return shops;
  },

  getShopById: async (shopId: string, knownShop?: ShopRecord): Promise<ShopRecord | null> => {
    const shop = knownShop && String(knownShop.id) === String(shopId)
      ? { ...knownShop, manager: knownShop.manager ? { ...knownShop.manager } : undefined }
      : (await shopService.getShopsList()).find(s => String(s.id) === String(shopId));
    if (!shop || !shop.managerId || !shop.manager) return shop || null;
    const { data: profile, error } = await supabase.from('profiles')
      .select('photo_url, aadhaar_doc_url, aadhaar_number, pan_doc_url, pan_number')
      .eq('id', shop.managerId).eq('shop_id', Number(shopId)).maybeSingle();
    if (error) throw error;
    if (profile) {
      shop.manager.photoUrl = profile.photo_url || undefined;
      shop.manager.aadhaarDoc = profile.aadhaar_doc_url ? { name: 'Aadhaar document', url: profile.aadhaar_doc_url, uploadedAt: shop.manager.assignedAt, maskedNumber: profile.aadhaar_number || undefined, isPrivate: true } : undefined;
      shop.manager.panDoc = profile.pan_doc_url ? { name: 'PAN document', url: profile.pan_doc_url, uploadedAt: shop.manager.assignedAt, maskedNumber: profile.pan_number || undefined, isPrivate: true } : undefined;
    }
    return shop;
  },

  /**
   * Updates shop details (name, address, phone, email, opening hours, status).
   */
  updateShop: async (shopId: string, updates: Partial<ShopRecord>): Promise<ShopRecord> => {
    if (updates.manager) {
      requireSalonCloudinaryUrl(updates.manager.photoUrl || '', 'Manager photo');
      requireSalonCloudinaryUrl(updates.manager.aadhaarDoc?.url || '', 'Aadhaar document');
      requireSalonCloudinaryUrl(updates.manager.panDoc?.url || '', 'PAN document');
    }
    const list = await shopService.getShopsList();
    const index = list.findIndex(s => String(s.id) === String(shopId));
    if (index === -1) {
      throw new Error(`Shop with ID ${shopId} not found`);
    }
    if (updates.name !== undefined) {
      const normalizedName = normalizeShopName(updates.name);
      if (!normalizedName) throw new Error('Shop name is required.');
      const duplicate = list.some(
        shop => String(shop.id) !== String(shopId) && normalizeShopName(shop.name) === normalizedName
      );
      if (duplicate) throw new Error('Shop name already exists. Please enter a different branch name.');
    }

    const updatedShop: ShopRecord = {
      ...list[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    if (updates.status !== undefined) {
      updatedShop.isAvailable = updates.status === 'active';
    } else if (updates.isAvailable !== undefined) {
      updatedShop.status = updates.isAvailable ? 'active' : 'inactive';
    }

    if (!isSupabaseConfigured || !supabase) throw new Error('Database connection is not configured.');
    if (updates.manager) {
      const managerId = list[index].managerId;
      if (!managerId || updates.manager.id !== managerId) throw new Error('The saved manager account could not be identified.');
      const { data: profile, error: profileError } = await supabase.from('profiles').update({
        full_name: updates.manager.fullName,
        user_name: updates.manager.userName,
        email: updates.manager.email,
        phone_number: updates.manager.phone,
        photo_url: updates.manager.photoUrl || null,
        aadhaar_doc_url: updates.manager.aadhaarDoc?.url || null,
        aadhaar_number: updates.manager.aadhaarDoc?.maskedNumber || null,
        pan_doc_url: updates.manager.panDoc?.url || null,
        pan_number: updates.manager.panDoc?.maskedNumber || null,
      }).eq('id', managerId).eq('shop_id', Number(shopId)).select('id').single();
      if (profileError) throw profileError;
      if (!profile) throw new Error('Manager profile update was not confirmed.');
    }
    const { data: savedShop, error: shopError } = await supabase
          .from('shops')
          .update({
            shop_name: updatedShop.name,
            opening_hours: updatedShop.openingHours,
            address: updatedShop.address,
            phone_number: updatedShop.phone,
            email: updatedShop.email,
            is_available: updatedShop.isAvailable,
            updated_at: updatedShop.updatedAt,
            ...(updates.manager ? {
              manager_name: updates.manager.fullName,
              manager_phone: updates.manager.phone,
              manager_email: updates.manager.email,
            } : {}),
          })
          .eq('id', Number(shopId)).select('id').single();
    if (shopError) {
      if (shopError.code === '23505' || shopError.message.toLowerCase().includes('shop name already exists')) {
        throw new Error('Shop name already exists. Please enter a different branch name.');
      }
      throw shopError;
    }
    if (!savedShop) throw new Error('Shop update was not confirmed.');
    list[index] = updatedShop;
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));

    return updatedShop;
  },

  /**
   * Assigns or replaces the manager of a shop.
   * Strictly enforces ONE ACTIVE MANAGER per shop, and prevents cross-shop manager conflicts.
   * Preserves historical attribution without affecting any appointment records.
   */
  assignShopManager: async (
    shopId: string,
    managerData: {
      fullName: string;
      phone: string;
      email: string;
      userName: string;
      photoUrl?: string;
      aadhaarDoc?: DocumentMetadata;
      panDoc?: DocumentMetadata;
      password?: string;
    }
  ): Promise<{ success: boolean; message: string; manager: ShopManager; temporaryPassword?: string }> => {
    requireSalonCloudinaryUrl(managerData.photoUrl || '', 'Manager photo');
    requireSalonCloudinaryUrl(managerData.aadhaarDoc?.url || '', 'Aadhaar document');
    requireSalonCloudinaryUrl(managerData.panDoc?.url || '', 'PAN document');
    const list = await shopService.getShopsList();
    const targetShop = list.find(s => String(s.id) === String(shopId));
    if (!targetShop) {
      throw new Error(`Shop with ID ${shopId} not found`);
    }

    // Check if user is already an active manager of another shop
    const conflictShop = list.find(
      s => String(s.id) !== String(shopId) &&
           s.manager &&
           s.manager.status === 'active' &&
           (s.manager.userName.toLowerCase() === managerData.userName.toLowerCase() ||
            s.manager.email.toLowerCase() === managerData.email.toLowerCase())
    );

    if (conflictShop) {
      throw new Error(`User "${managerData.fullName}" is already the active manager of ${conflictShop.name}. A manager can only manage one shop at a time.`);
    }

    // Preserve previous manager in history if exists
    if (targetShop.manager) {
      targetShop.managerHistory = targetShop.managerHistory || [];
      targetShop.managerHistory.push({
        id: targetShop.manager.id,
        managerId: targetShop.manager.id,
        fullName: targetShop.manager.fullName,
        role: 'Shop Manager',
        startedAt: targetShop.manager.assignedAt,
        endedAt: new Date().toISOString(),
        replacedBy: managerData.fullName,
      });
    }

    const tempPassword = managerData.password || generateSecureTemporaryPassword();
    const account = await saveCrmLoginAccount({
      role: 'MANAGER',
      email: managerData.email.trim().toLowerCase(),
      password: tempPassword,
      userName: managerData.userName.trim(),
      fullName: managerData.fullName.trim(),
      phone: managerData.phone.trim(),
      shopId: Number(shopId),
      userId: targetShop.managerId,
    });
    const managerId = account.userId;

    const newManager: ShopManager = {
      id: managerId,
      fullName: managerData.fullName,
      phone: managerData.phone,
      email: managerData.email,
      userName: managerData.userName,
      password: tempPassword,
      role: 'MANAGER',
      photoUrl: managerData.photoUrl,
      aadhaarDoc: managerData.aadhaarDoc,
      panDoc: managerData.panDoc,
      status: 'active',
      assignedShopId: shopId,
      assignedAt: new Date().toISOString(),
    };

    targetShop.managerId = managerId;
    targetShop.manager = newManager;
    targetShop.updatedAt = new Date().toISOString();

    const shopIndex = list.findIndex(s => String(s.id) === String(shopId));
    list[shopIndex] = targetShop;
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));

    return {
      success: true,
      message: `Manager ${newManager.fullName} successfully assigned to ${targetShop.name}`,
      manager: newManager,
      temporaryPassword: tempPassword,
    };
  },

  /**
   * Replaces manager of a shop, safely archiving previous manager.
   */
  replaceShopManager: async (
    shopId: string,
    managerData: {
      fullName: string;
      phone: string;
      email: string;
      userName: string;
      photoUrl?: string;
      aadhaarDoc?: DocumentMetadata;
      panDoc?: DocumentMetadata;
      password?: string;
    }
  ) => {
    return await shopService.assignShopManager(shopId, managerData);
  },

  /**
   * Resets manager credentials securely and returns a temporary password.
   */
  resetManagerCredentials: async (
    shopId: string,
    managerId: string,
    newPassword?: string
  ): Promise<{ success: boolean; message: string; temporaryPassword: string }> => {
    const list = await shopService.getShopsList();
    const shop = list.find(s => String(s.id) === String(shopId));
    if (!shop || !shop.manager || shop.manager.id !== managerId) {
      throw new Error('Manager not found for this shop');
    }

    const tempPassword = newPassword || generateSecureTemporaryPassword();

    await saveCrmLoginAccount({
      role: 'MANAGER', email: shop.manager.email, password: tempPassword,
      userName: shop.manager.userName, fullName: shop.manager.fullName, phone: shop.manager.phone,
      shopId: Number(shopId), userId: shop.manager.id,
    });

    return {
      success: true,
      message: `Credentials for manager ${shop.manager.fullName} have been reset successfully`,
      temporaryPassword: tempPassword,
    };
  },

  /**
   * Activates or deactivates a shop manager account.
   */
  toggleManagerStatus: async (
    shopId: string,
    managerId: string,
    active: boolean
  ): Promise<ShopManager> => {
    const list = await shopService.getShopsList();
    const shopIndex = list.findIndex(s => String(s.id) === String(shopId));
    if (shopIndex === -1 || !list[shopIndex].manager) {
      throw new Error('Manager not found for this shop');
    }

    list[shopIndex].manager!.status = active ? 'active' : 'inactive';
    list[shopIndex].updatedAt = new Date().toISOString();
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));

    if (isSupabaseConfigured && supabase && list[shopIndex].managerId) {
      try {
        await supabase
          .from('profiles')
          .update({ is_active: active })
          .eq('shop_id', Number(shopId))
          .eq('role', 'ADMIN');
      } catch (e) {
        console.warn('Supabase manager status toggle sync warning:', e);
      }
    }

    return list[shopIndex].manager!;
  },

  /**
   * Gets all staff members assigned to a specific shop.
   */
  getShopStaff: async (shopId: string): Promise<ShopStaff[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('staff_members')
        .select('id, shop_id, name, role, phone_number, email, user_name, photo, available, specialties, rating, working_start, working_end, created_at, aadhaar_doc_url, aadhaar_number, pan_doc_url, pan_number')
        .eq('shop_id', Number(shopId))
        .order('name');
      if (error) throw new Error(`Failed to load staff: ${error.message}`);
      return (data || []).map((staff: DatabaseStaffRow) => ({
        id: String(staff.id),
        name: staff.name,
        role: staff.role || 'Stylist',
        phone: staff.phone_number || '',
        email: staff.email || '',
        userName: staff.user_name || '',
        photo: staff.photo || undefined,
        aadhaarDoc: staff.aadhaar_doc_url ? { name: 'Aadhaar document', url: staff.aadhaar_doc_url, uploadedAt: staff.created_at || '', maskedNumber: staff.aadhaar_number || undefined, isPrivate: true } : undefined,
        panDoc: staff.pan_doc_url ? { name: 'PAN document', url: staff.pan_doc_url, uploadedAt: staff.created_at || '', maskedNumber: staff.pan_number || undefined, isPrivate: true } : undefined,
        available: staff.available !== false,
        specialties: staff.specialties || [],
        rating: Number(staff.rating || 0),
        joiningDate: staff.created_at?.split('T')[0],
        workingHours: {
          start: staff.working_start?.slice(0, 5) || '09:00',
          end: staff.working_end?.slice(0, 5) || '21:00',
        },
        shopId: String(staff.shop_id),
        status: staff.available === false ? 'inactive' : 'active',
      }));
    }

    const staffList = getLocalStaff();
    return staffList
      .filter(s => String(s.shopId || '1') === String(shopId))
      .map(s => ({
        id: s.id,
        name: s.name,
        role: s.role || 'Stylist',
        phone: s.phone || '+91 98765 00000',
        email: s.email || `${s.name.toLowerCase().replace(/\s+/g, '.')}@saloniq.com`,
        userName: s.userName || s.name.toLowerCase().replace(/\s+/g, '_'),
        password: s.password || `${(s.userName || s.name.toLowerCase().replace(/\s+/g, '_'))}@123`,
        photo: s.photo,
        available: s.available !== false,
        specialties: s.specialties || ['Styling'],
        rating: s.rating || 4.8,
        joiningDate: s.joiningDate || '2026-01-15',
        workingHours: s.workingHours || { start: '09:00', end: '18:00' },
        aadhaarDoc: s.aadhaarDoc,
        panDoc: s.panDoc,
        shopId: String(s.shopId || shopId),
        status: s.status || (s.available !== false ? 'active' : 'inactive'),
      }));
  },

  /**
   * Adds a staff member to a shop and generates credentials.
   */
  addShopStaff: async (
    shopId: string,
    staffData: {
      name: string;
      role: string;
      phone: string;
      email: string;
      userName: string;
      photo?: string;
      specialties?: string[];
      workingHours?: { start: string; end: string };
      aadhaarDoc?: DocumentMetadata;
      panDoc?: DocumentMetadata;
      password?: string;
    }
  ): Promise<{ success: boolean; staff: ShopStaff; temporaryPassword?: string }> => {
    requireSalonCloudinaryUrl(staffData.photo || '', 'Staff photo');
    requireSalonCloudinaryUrl(staffData.aadhaarDoc?.url || '', 'Aadhaar document');
    requireSalonCloudinaryUrl(staffData.panDoc?.url || '', 'PAN document');
    if (!staffData.password) throw new Error('Admin must enter the initial staff password.');
    const staffId = `staff-${Date.now()}`;

    const newStaff: ShopStaff = {
      id: staffId,
      name: staffData.name,
      role: staffData.role,
      phone: staffData.phone,
      email: staffData.email,
      userName: staffData.userName,
      photo: staffData.photo,
      available: true,
      specialties: staffData.specialties || ['Styling'],
      rating: 4.8,
      joiningDate: new Date().toISOString().split('T')[0],
      workingHours: staffData.workingHours || { start: '09:00', end: '18:00' },
      aadhaarDoc: staffData.aadhaarDoc,
      panDoc: staffData.panDoc,
      shopId: String(shopId),
      status: 'active',
    };

    if (!isSupabaseConfigured || !supabase) throw new Error('Database connection is not configured.');
    const created = await provisionAccount({
      type: 'STAFF', name: staffData.name, email: staffData.email, phone: staffData.phone,
      password: staffData.password, shopId: Number(shopId), designation: staffData.role,
      photo: staffData.photo, specialties: staffData.specialties,
      workingStart: staffData.workingHours?.start, workingEnd: staffData.workingHours?.end,
      aadhaarDocUrl: staffData.aadhaarDoc?.url, panDocUrl: staffData.panDoc?.url,
      aadhaarNumber: staffData.aadhaarDoc?.maskedNumber, panNumber: staffData.panDoc?.maskedNumber,
    });
    if (!created.staffId) throw new Error('Staff save was not confirmed.');
    newStaff.id = created.staffId;
    newStaff.phone = created.phone;
    newStaff.userName = created.userName;

    return {
      success: true,
      staff: newStaff,
      temporaryPassword: staffData.password,
    };
  },

  /**
   * Updates staff details.
   */
  updateShopStaff: async (
    shopId: string,
    staffId: string,
    updates: Partial<ShopStaff>
  ): Promise<ShopStaff> => {
    if (updates.photo !== undefined) requireSalonCloudinaryUrl(updates.photo, 'Staff photo');
    if (updates.aadhaarDoc?.url) requireSalonCloudinaryUrl(updates.aadhaarDoc.url, 'Aadhaar document');
    if (updates.panDoc?.url) requireSalonCloudinaryUrl(updates.panDoc.url, 'PAN document');
    if (!isSupabaseConfigured || !supabase) throw new Error('Database connection is not configured.');
    const currentStaff = getLocalStaff();
    const index = currentStaff.findIndex(s => s.id === staffId);
    const existing = index >= 0 ? currentStaff[index] : (await shopService.getShopStaff(shopId)).find(s => s.id === staffId);
    if (!existing) throw new Error(`Staff member with ID ${staffId} not found`);

    const updated = {
      ...existing,
      ...updates,
      shopId: updates.shopId || existing.shopId || shopId,
    };

    if (updates.password) {
      updated.password = updates.password;
    }
    if (updates.userName) {
      updated.userName = updates.userName;
    }

    const { data: savedStaff, error: staffError } = await supabase
          .from('staff_members')
          .update({
            name: updated.name,
            role: updated.role,
            user_name: updated.userName,
            photo: updated.photo || null,
            available: updated.available !== false,
            specialties: updated.specialties || [],
            working_start: updated.workingHours?.start || '09:00',
            working_end: updated.workingHours?.end || '18:00',
            email: updated.email,
            phone_number: updated.phone,
            aadhaar_doc_url: updates.aadhaarDoc?.url ?? existing.aadhaarDoc?.url ?? null,
            aadhaar_number: updates.aadhaarDoc?.maskedNumber ?? existing.aadhaarDoc?.maskedNumber ?? null,
            pan_doc_url: updates.panDoc?.url ?? existing.panDoc?.url ?? null,
            pan_number: updates.panDoc?.maskedNumber ?? existing.panDoc?.maskedNumber ?? null,
          })
          .eq('id', staffId).eq('shop_id', Number(shopId)).select('id').single();
    if (staffError) throw staffError;
    if (!savedStaff) throw new Error('Staff update was not confirmed.');
    if (index >= 0) currentStaff[index] = updated;
    else currentStaff.push(updated);
    localStorage.setItem(LOCAL_STAFF_KEY, JSON.stringify(currentStaff));
    await shopService.syncShopStaffCounts();

    return updated;
  },

  /**
   * Reassigns a staff member to another shop.
   * Crucial rule: Preserves historical appointment and payment records!
   */
  reassignStaffShop: async (
    staffId: string,
    fromShopId: string,
    toShopId: string
  ): Promise<ShopStaff> => {
    if (fromShopId === toShopId) {
      throw new Error('Target shop must be different from the current shop');
    }

    const targetShop = await shopService.getShopById(toShopId);
    if (!targetShop) {
      throw new Error(`Target shop ${toShopId} does not exist`);
    }

    const updated = await shopService.updateShopStaff(fromShopId, staffId, {
      shopId: toShopId,
    });

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('staff_members')
          .update({ shop_id: Number(toShopId) })
          .eq('id', staffId);
      } catch (err) {
        console.warn('Supabase staff reassign sync warning:', err);
      }
    }

    await shopService.syncShopStaffCounts();
    return updated;
  },

  /**
   * Resets staff credentials securely and returns temporary password.
   */
  resetStaffCredentials: async (
    staffId: string,
    newPassword?: string
  ): Promise<{ success: boolean; message: string; temporaryPassword: string }> => {
    const tempPassword = newPassword || generateSecureTemporaryPassword();
    await setStaffPassword(staffId, tempPassword);

    return {
      success: true,
      message: 'Staff password updated successfully',
      temporaryPassword: tempPassword,
    };
  },

  /**
   * Toggles staff member active status.
   */
  toggleStaffStatus: async (
    shopId: string,
    staffId: string,
    active: boolean
  ): Promise<ShopStaff> => {
    return await shopService.updateShopStaff(shopId, staffId, {
      available: active,
      status: active ? 'active' : 'inactive',
    });
  },

  /**
   * Syncs cached staff counts across ApplePai shop records.
   */
  syncShopStaffCounts: async () => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!stored) return;
      const shops: ShopRecord[] = JSON.parse(stored);
      const staffList = getLocalStaff();

      const synced = shops.map(shop => ({
        ...shop,
        staffCount: staffList.filter(s => String(s.shopId || '1') === String(shop.id)).length,
      }));

      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(synced));
    } catch (e) {
      console.warn('Sync staff counts error:', e);
    }
  },

  /**
   * Legacy method for existing modules (Customers.tsx, SuperAdminDashboard.tsx).
   * Returns a map of shopId to shopName.
   */
  getAllShops: async (token?: string): Promise<Shop> => {
    try {
      const list = await shopService.getShopsList();
      const shopMap: Shop = {};
      list.forEach(s => {
        shopMap[String(s.id)] = s.name;
      });
      return shopMap;
    } catch (error) {
      console.error('Error fetching shops map:', error);
      throw error;
    }
  },

  /**
   * Quick toggle shop status for table or switch.
   */
  toggleShopStatus: async (shopId: number, token?: string): Promise<ShopStatusResponse> => {
    try {
      const shop = await shopService.getShopById(String(shopId));
      const newStatus = !shop?.isAvailable;
      await shopService.updateShop(String(shopId), {
        isAvailable: newStatus,
        status: newStatus ? 'active' : 'inactive',
      });
      return { isAvailable: newStatus, shopId };
    } catch (error: unknown) {
      console.error('Error toggling shop status:', error);
      return { isAvailable: true, shopId };
    }
  },

  /**
   * Legacy shop registration method preserved for backwards compatibility.
   */
  registerShop: async (shopData: RegisterShopRequest, token?: string) => {
    try {
      const requestedName = shopData.shopName?.trim() || 'New Salon';
      const existingShops = await shopService.getShopsList();
      if (existingShops.some(shop => normalizeShopName(shop.name) === normalizeShopName(requestedName))) {
        throw new Error('Shop name already exists. Please enter a different branch name.');
      }
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.from('shops').insert([
          {
            shop_name: requestedName,
            address: shopData.address || '',
            phone_number: shopData.phoneNumber || '',
            email: shopData.email || '',
            owner_name: shopData.ownerName || '',
            is_available: true,
          },
        ]).select().single();

        if (error) {
          if (error.code === '23505') {
            throw new Error('Shop name already exists. Please enter a different branch name.');
          }
          throw error;
        }
        try {
          await seedBranchBookingCatalog(Number(data.id));
        } catch (catalogError) {
          throw new Error(`Branch was created, but its booking services could not be added: ${catalogError instanceof Error ? catalogError.message : 'Unknown error'}`);
        }
        return { success: true, message: 'Shop registered successfully', data };
      }

      return {
        success: true,
        message: 'Shop registered successfully (Mock Mode)',
        data: { id: Date.now(), ...shopData },
      };
    } catch (error: unknown) {
      console.error('Error registering shop:', error);
      throw new Error(error instanceof Error ? error.message : 'Failed to register shop');
    }
  },
};

