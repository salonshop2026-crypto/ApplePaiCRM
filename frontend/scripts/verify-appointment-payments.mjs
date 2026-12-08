import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const read = file => fs.readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const helpers = {};
vm.runInNewContext(compile(read('utils/staffAvailability.ts')), { exports: helpers });
const info = helpers.getAppointmentPaymentInfo;
const appointment = { id: 'a1', shopId: '1', total: 500, date: '2026-10-29', time: '10:00 AM', status: 'scheduled' };
const receipt = { id: 'r1', appointmentId: 'a1', shopId: '1', totalCost: 200, paymentStatus: 'completed', date: appointment.date, time: appointment.time, paymentMethod: 'cash' };
let checks = 0;
const check = condition => { assert.ok(condition); checks++; };
check(info(appointment, [{ ...receipt, appointmentId: 'other' }]).paidAmount === 0);
check(info(appointment, [{ ...receipt, shopId: '2' }]).paidAmount === 0);
check(info({ ...appointment, shopId: undefined }, [{ ...receipt, shopId: undefined }]).paidAmount === 0);
check(info({ ...appointment, status: 'completed' }).isPaid === false);
check(info({ ...appointment, paymentStatus: 'completed', paidAmount: 0 }).isPaid === false);
check(info(appointment, [receipt]).paidAmount === 200);
check(info(appointment, [receipt, { ...receipt, id: 'r2', totalCost: 300 }]).isPaid === true);
check(info(appointment, [{ ...receipt, paymentStatus: 'pending' }]).paidAmount === 0);
check(info({ ...appointment, paidAmount: 150 }, [receipt]).pendingAmount === 350);
check(info({ ...appointment, paymentReconciliationRequired: true }, [receipt]).statusText.includes('review'));
check(info({ ...appointment, total: 0.3, paidAmount: 0.1 }).pendingAmount === 0.2);
let fail = false, configured = true;
const calls = [], payments = {};
vm.runInNewContext(compile(read('services/appointmentPayments.ts')), {
  exports: payments,
  require: () => ({ get isSupabaseConfigured() { return configured; }, supabase: { rpc: async (name, payload) => {
    calls.push({ name, payload });
    return { data: { appointment_id: payload.p_appointment_id, paid_amount: payload.p_amount }, error: fail ? { message: 'Database unavailable' } : null };
  } } }),
});
const input = { appointmentId: 'a1', requestId: 'stable-request', amount: 200, expectedPaid: 0, method: 'cash' };
await payments.saveAppointmentPayment(input);
await payments.saveAppointmentPayment(input);
check(calls.length === 2 && calls[0].payload.p_request_id === calls[1].payload.p_request_id);
check(calls[0].name === 'record_appointment_payment');
for (const patch of [{ amount: -1 }, { amount: NaN }, { amount: 0 }, { amount: 1.234 }, { method: 'pending', amount: 1 }, { requestId: '' }]) {
  await assert.rejects(() => payments.saveAppointmentPayment({ ...input, ...patch }), /valid/); checks++;
}
fail = true;
await assert.rejects(() => payments.saveAppointmentPayment(input), /Database unavailable/); checks++;
configured = false;
await assert.rejects(() => payments.saveAppointmentPayment(input), /connection/); checks++;
for (const page of ['pages/Index.tsx', 'pages/Booking.tsx']) {
  const source = read(page);
  check(source.includes('await collectAppointmentPayment(') && !source.includes('addTallyItem('));
}
const dialog = read('components/PaymentDialog.tsx');
check(dialog.includes('processingRef.current') && dialog.includes('paymentRequests.current'));
check(!dialog.includes('`TXN${Date.now()}') && !dialog.includes('A payment link will be sent'));
check(read('contexts/AppointmentsContext.tsx').includes('paidAmount: Number(row.paid_amount || 0)'));
console.log(`Frontend appointment payment checks passed: ${checks}/${checks}. No live payments submitted.`);
