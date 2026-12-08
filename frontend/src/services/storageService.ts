import { resolveCrmSession } from '@/services/crmSession';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';

export interface AdminUploadSessionResult {
  isAuthenticated: boolean;
  accessToken: string | null;
  role: string | null;
  userName: string | null;
  isSupabaseSession: boolean;
}

/**
 * Validates whether the caller has an active, authenticated Admin or Manager session.
 * Reconciles the Supabase Auth client session with the application's Admin authentication context.
 */
export async function getAdminUploadSession(): Promise<AdminUploadSessionResult> {
  try {
    const resolved = await resolveCrmSession();
    if (resolved && ['ADMIN', 'MANAGER'].includes(resolved.user.role)) return {
      isAuthenticated: true, accessToken: resolved.token, role: resolved.user.role,
      userName: resolved.user.email || resolved.user.userName, isSupabaseSession: true,
    };
  } catch {
    // Upload access fails closed when session or profile verification fails.
  }
  return { isAuthenticated: false, accessToken: null, role: null, userName: null, isSupabaseSession: false };
}

/**
 * Uploads a style showcase image through the authenticated Cloudinary API.
 * Database records receive only the returned Cloudinary URL.
 */
export async function uploadShowcaseImage(file: File): Promise<string> {
  return uploadImageToCloudinary(file, 'saloniq/admin/styles', 'style');
}
