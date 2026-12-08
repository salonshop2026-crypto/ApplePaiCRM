import { apiBaseUrl } from '@/config/runtime';
import { resolveCrmSession } from '@/services/crmSession';
import { supabase } from '@/lib/supabase';

export interface ProvisionAccountInput {
  type: 'ADMIN' | 'STAFF';
  name: string;
  email: string;
  phone: string;
  password: string;
  gender?: string;
  shopId?: number;
  designation?: string;
  photo?: string;
  specialties?: string[];
  workingStart?: string;
  workingEnd?: string;
  aadhaarDocUrl?: string;
  panDocUrl?: string;
  aadhaarNumber?: string;
  panNumber?: string;
}

export async function provisionAccount(input: ProvisionAccountInput): Promise<{ id: string; staffId: string | null; userName: string; phone: string }> {
  const session = await resolveCrmSession();
  if (!session?.token || session.user.role !== 'ADMIN') throw new Error('An admin session is required.');
  const response = await fetch(`${apiBaseUrl}/accounts/provision`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok || !result.success || !result.data) throw new Error(result.error || 'Account could not be created.');
  return result.data;
}

export async function setStaffPassword(staffId: string, password: string): Promise<void> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) throw new Error('Your admin session has expired. Please sign in again.');
  const passwordRequest = {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ staffId, password }),
  };
  let response = await fetch('/api/accounts/staff-password', passwordRequest);
  if (response.status === 404) response = await fetch('/api/health?staff-password=1', passwordRequest);
  const result = await response.json().catch(() => null) as { success?: boolean; error?: string } | null;
  if (!response.ok || !result?.success) throw new Error(result?.error || 'Staff password could not be updated.');
}
