import { supabase } from '@/lib/supabase';

export interface CrmAccountRequest {
  role: 'MANAGER' | 'STAFF';
  email: string;
  password?: string;
  userName: string;
  fullName: string;
  phone: string;
  shopId: number;
  userId?: string;
  staffId?: string;
}

export async function saveCrmLoginAccount(request: CrmAccountRequest): Promise<{ userId: string }> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) throw new Error('Your admin session has expired. Please sign in again.');
  const accountRequest = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(request),
  };
  let response = await fetch('/api/admin/crm-account', accountRequest);
  if (response.status === 404) response = await fetch('/api/health?crm-account=1', accountRequest);
  const result = await response.json().catch(() => null) as { success?: boolean; data?: { userId?: string }; error?: string } | null;
  if (!response.ok || !result?.success || !result.data?.userId) {
    throw new Error(result?.error || 'The login account could not be saved.');
  }
  return { userId: result.data.userId };
}
