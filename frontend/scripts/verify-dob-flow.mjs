import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),exports={};
const dateCode=ts.transpileModule(fs.readFileSync(new URL('../src/lib/dateUtils.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
new Function('exports',dateCode)(exports);
const {
  isLeapYear,
  getDaysInMonth,
  isValidCalendarDate,
  isDateInPast,
  formatIsoDate,
  parseIsoDate,
  formatDateOfBirth,
  getBirthYearOptions,
  MONTH_OPTIONS,
}=exports;

console.log('🧪 Starting Date of Birth (DOB) Flow Verification Suite...\n');

// 1. Leap Year Validation
console.log('1. Verifying Leap Year calculations...');
assert.equal(isLeapYear(2000), true, '2000 is a leap year (divisible by 400)');
assert.equal(isLeapYear(2004), true, '2004 is a leap year (divisible by 4)');
assert.equal(isLeapYear(2024), true, '2024 is a leap year (divisible by 4)');
assert.equal(isLeapYear(1900), false, '1900 is NOT a leap year (divisible by 100 but not 400)');
assert.equal(isLeapYear(2001), false, '2001 is NOT a leap year');
assert.equal(isLeapYear(2023), false, '2023 is NOT a leap year');
console.log('   ✓ Leap year calculations verified.');

// 2. Days in Month
console.log('2. Verifying Days in Month...');
assert.equal(getDaysInMonth(2000, 2), 29, 'Feb 2000 must have 29 days');
assert.equal(getDaysInMonth(2001, 2), 28, 'Feb 2001 must have 28 days');
assert.equal(getDaysInMonth(2024, 2), 29, 'Feb 2024 must have 29 days');
assert.equal(getDaysInMonth(2023, 4), 30, 'April must have 30 days');
assert.equal(getDaysInMonth(2023, 8), 31, 'August must have 31 days');
console.log('   ✓ Days in month verified.');

// 3. Calendar Date Validity
console.log('3. Verifying Calendar Date Validity...');
assert.equal(isValidCalendarDate(2000, 2, 29), true, '29 Feb 2000 is valid');
assert.equal(isValidCalendarDate(2004, 2, 29), true, '29 Feb 2004 is valid');
assert.equal(isValidCalendarDate(2001, 2, 29), false, '29 Feb 2001 is INVALID (not a leap year)');
assert.equal(isValidCalendarDate(2020, 4, 31), false, '31 April is INVALID');
assert.equal(isValidCalendarDate(2002, 8, 15), true, '15 August 2002 is valid');
assert.equal(isValidCalendarDate(1995, 12, 31), true, '31 Dec 1995 is valid');
console.log('   ✓ Calendar date validity verified.');

// 4. Past Date Check (Cannot be today or in the future)
console.log('4. Verifying Past Date Check...');
const now = new Date();
const currentY = now.getFullYear();
const currentM = now.getMonth() + 1;
const currentD = now.getDate();

assert.equal(isDateInPast(2002, 8, 15), true, '15 Aug 2002 is strictly in the past');
assert.equal(isDateInPast(currentY, currentM, currentD), false, "Today's date is NOT allowed as a DOB");
assert.equal(isDateInPast(currentY + 1, currentM, currentD), false, 'Future date is NOT allowed');
console.log('   ✓ Past date check verified (today and future dates correctly rejected).');

// 5. Timezone-Immune Parsing & Formatting
console.log('5. Verifying Timezone-Immune ISO Formatting & Parsing...');
const iso = formatIsoDate(2002, 8, 15);
assert.equal(iso, '2002-08-15', 'ISO date must be YYYY-MM-DD');

const parsed = parseIsoDate('2002-08-15');
assert.deepEqual(parsed, { year: '2002', month: '08', day: '15' });

const formatted = formatDateOfBirth('2002-08-15');
assert.equal(formatted, '15 August 2002', 'Human display must be "15 August 2002"');

const leapFormatted = formatDateOfBirth('2000-02-29');
assert.equal(leapFormatted, '29 February 2000');
console.log('   ✓ Timezone-immune parsing and formatting verified.');

// 6. Optional Field and Incomplete Date Handling
console.log('6. Verifying Optional and Empty Date Handling...');
const emptyParsed = parseIsoDate('');
assert.deepEqual(emptyParsed, { year: '', month: '', day: '' });

const emptyFormatted = formatDateOfBirth('');
assert.equal(emptyFormatted, '');

const nullFormatted = formatDateOfBirth(null);
assert.equal(nullFormatted, '');
console.log('   ✓ Empty/optional date handling verified.');

// 7. Dropdown Options Generation
console.log('7. Verifying Dropdown Options...');
assert.equal(MONTH_OPTIONS.length, 12);
assert.equal(MONTH_OPTIONS[0].label, 'January');
assert.equal(MONTH_OPTIONS[7].label, 'August');
assert.equal(MONTH_OPTIONS[7].value, '08');

const yearOptions = getBirthYearOptions(0, 100);
assert.ok(yearOptions.includes(2002), 'Years must include 2002');
assert.ok(yearOptions.includes(1980), 'Years must include 1980');
assert.ok(yearOptions[0] >= currentY, 'First selectable year is current year');
console.log('   ✓ Dropdown options verified.');

console.log('\n✅ All DOB Flow tests passed successfully!\n');
