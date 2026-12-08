import { supabase } from '@/lib/supabase';
import { createId, isUuid } from '@/services/salonDataService';
interface CreditInput {
    actor: string;
    staffId: string;
    shopId: number;
    action: 'grant' | 'settle' | 'remove';
    amount: number;
    revision: number;
    details: Record<string, unknown>;
}
const running = new Map<string, Promise<Record<string, unknown>>>();
export function saveStaffCredit(input: CreditInput): Promise<Record<string, unknown>> {
    if (!isUuid(input.actor) || !isUuid(input.staffId) || !Number.isSafeInteger(input.shopId) || input.shopId <= 0 || !Number.isFinite(input.amount) || input.amount < 0 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001)
        return Promise.reject(new Error('Enter a valid saved staff member and credit amount.'));
    const key = `staff-credit-pending:${input.actor}:${input.staffId}`;
    // Actor/staff scope survives close/reopen and reload. Unknown outcomes retain
    // the original request ID and revision; they must not become a second charge.
    const signature = JSON.stringify([input.shopId, input.action, input.amount, input.details]);
    let pending: {
        signature: string;
        requestId: string;
        revision: number;
    };
    try {
        const previous = sessionStorage.getItem(key);
        pending = previous ? JSON.parse(previous) : {
            signature, requestId: createId(), revision: input.revision
        };
        if (pending.signature !== signature)
            throw new Error('Resolve the previous staff credit request by retrying the same details before starting another action.');
        if (!isUuid(pending.requestId) || !Number.isSafeInteger(pending.revision))
            throw new Error('The pending credit request needs review before continuing.');
        sessionStorage.setItem(key, JSON.stringify(pending));
    }
    catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error('Browser storage is required for safe credit retries.'));
    }
    const existing = running.get(key);
    if (existing)
        return existing;
    const promise = (async () => {
        const { data, error } = await supabase.rpc('record_staff_credit', {
            p_request_id: pending.requestId, p_staff_id: input.staffId, p_shop_id: input.shopId, p_action: input.action, p_amount: input.amount, p_expected_revision: pending.revision, p_details: input.details
        });
        if (error) {
            // A definitive SQL rejection did not commit. Network/unknown failures keep
            // the original request so that a lost response can be retried safely.
            if (['40001', 'P0001', '42501', '42883', 'PGRST202'].includes(error.code))
                sessionStorage.removeItem(key);
            throw new Error(error.message || 'Credit confirmation failed. Retry the same details.');
        }
        if (!data || data.id !== input.staffId || Number(data.shop_id) !== input.shopId || !Number.isFinite(Number(data.credits)) || !Number.isSafeInteger(Number(data.credit_revision)))
            throw new Error('Credit confirmation was incomplete. Retry the same details before another action.');
        sessionStorage.removeItem(key);
        return data as Record<string, unknown>;
    })().finally(() => running.delete(key));
    running.set(key, promise);
    return promise;
}
