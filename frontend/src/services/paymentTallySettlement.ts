import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid } from '@/services/salonDataService';

export interface PaymentTallySettlementInput {
  requestId?: string;
  shopId: number;
  staffId: string;
  month: string;
  carryExpenses: boolean;
  carryLoan: boolean;
  expenseAmount: number;
  loanAmount: number;
  creditRevision: number;
}

export async function settlePaymentTallyMonth(input: PaymentTallySettlementInput) {
  if (!isSupabaseConfigured) throw new Error('Monthly settlement requires a database connection.');
  if (!Number.isSafeInteger(input.shopId) || input.shopId <= 0 || !isUuid(input.staffId)) throw new Error('Select a saved staff member and branch.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new Error('Select a valid settlement month.');
  const requestId = input.requestId || createId();
  const { data, error } = await supabase.rpc('settle_payment_tally_month', {
    p_request_id: requestId,
    p_shop_id: input.shopId,
    p_staff_id: input.staffId,
    p_settlement_month: `${input.month}-01`,
    p_carry_expenses: input.carryExpenses,
    p_carry_loan: input.carryLoan,
    p_expected_expense_amount: input.expenseAmount,
    p_loan_amount: input.loanAmount,
    p_expected_credit_revision: input.creditRevision,
  });
  if (error) throw new Error(error.message);
  if (!data || data.request_id !== requestId) throw new Error('Settlement was not confirmed. Reload before retrying.');
  return data;
}
