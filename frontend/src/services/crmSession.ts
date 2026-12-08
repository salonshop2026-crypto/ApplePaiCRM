import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export interface CrmUser {
  userName: string;
  fullName?: string;
  photoUrl?: string;
  email?: string;
  authUserId?: string;
  role: 'ADMIN' | 'MANAGER' | 'STAFF';
  adminId: number;
  shopId?: number;
  staffId?: string;
  staffName?: string;
  firstLogin: boolean;
  token: string;
}

/** Resolve CRM privileges from a verified identity and authoritative records only. */
export async function resolveCrmSession(): Promise<{ user: CrmUser; token: string; tokenExpiry: Date } | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.access_token) return null;
  const { data: { user: identity }, error: identityError } = await supabase.auth.getUser(session.access_token);
  if (identityError) throw identityError;
  if (!identity || identity.id !== session.user.id) return null;

  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select('id, user_name, full_name, photo_url, role, shop_id, is_active, first_login').eq('id', identity.id).maybeSingle();
  if (profileError) throw profileError;
  // Customer sessions can coexist with the public portal, but grant no CRM access.
  if (!profile || profile.is_active !== true || !['ADMIN', 'MANAGER', 'STAFF'].includes(profile.role)) return null;
  const role = profile.role as CrmUser['role'];
  const shopId = profile.shop_id == null ? undefined : Number(profile.shop_id);
  if (role !== 'ADMIN' && (!Number.isSafeInteger(shopId) || shopId! <= 0)) return null;
  let staffId: string | undefined;
  let staffName: string | undefined;
  if (role === 'MANAGER') {
    const { data: shop, error } = await supabase.from('shops').select('id')
      .eq('id', shopId!).eq('manager_id', identity.id).eq('is_available', true).maybeSingle();
    if (error) throw error;
    if (!shop) return null;
  }
  if (role === 'STAFF') {
    const { data: staff, error } = await supabase.from('staff_members').select('id, name, shop_id')
      .eq('profile_user_id', identity.id).eq('shop_id', shopId!).maybeSingle();
    if (error) throw error;
    if (!staff) return null;
    staffId = String(staff.id);
    staffName = staff.name;
  }
  const expiry = Number(session.expires_at);
  if (!Number.isFinite(expiry) || expiry * 1000 <= Date.now()) return null;
  return {
    token: session.access_token,
    tokenExpiry: new Date(expiry * 1000),
    user: { userName: profile.user_name || identity.email || '', fullName: profile.full_name || undefined,
      photoUrl: profile.photo_url || undefined, email: identity.email, authUserId: identity.id,
      role, adminId: 1, shopId, staffId, staffName, firstLogin: profile.first_login ?? false,
      token: session.access_token },
  };
}
