import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/services/staffAttendanceSummary.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exports = {};
vm.runInNewContext(compiled, { exports });

const own = 'priyanka';
const other = 'gulfam';
const history = [
  { staffId: own, shopId: 2, status: 'PRESENT', isApproved: false },
  { staffId: other, shopId: 2, status: 'PRESENT', isApproved: true },
  { staffId: own, shopId: 3, status: 'PRESENT', isApproved: true },
  { staffId: own, shopId: 2, status: 'ABSENT', isApproved: true },
];

assert.deepEqual(
  { ...exports.summarizeStaffAttendance(history, own, 2) },
  { presentCount: 0, pendingApprovalCount: 1, absentCount: 1, rate: 0 },
  'Another staff member or branch must not change personal attendance; unapproved shifts are not verified',
);
assert.deepEqual(
  { ...exports.summarizeStaffAttendance(history, other, 2) },
  { presentCount: 1, pendingApprovalCount: 0, absentCount: 0, rate: 100 },
  'Gulfam keeps his own approved present day',
);

console.log('Staff attendance isolation checks passed.');
