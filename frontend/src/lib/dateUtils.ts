/**
 * Date of Birth and Calendar Date Utilities
 *
 * Provides timezone-immune parsing, formatting, and validation for calendar dates (YYYY-MM-DD).
 * Eliminates UTC/local offset date shifting and handles leap years accurately.
 */

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_OPTIONS = MONTH_NAMES.map((name, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label: name,
  shortLabel: name.slice(0, 3),
}));

/**
 * Checks whether a given year is a leap year in the Gregorian calendar.
 */
export function isLeapYear(year: number): boolean {
  if (!Number.isInteger(year) || year <= 0) return false;
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the maximum number of days in a specific month and year.
 */
export function getDaysInMonth(year?: number | null, month?: number | null): number {
  if (!month || month < 1 || month > 12) return 31;
  if (month === 2) {
    return year && isLeapYear(year) ? 29 : 28;
  }
  if ([4, 6, 9, 11].includes(month)) {
    return 30;
  }
  return 31;
}

/**
 * Validates that year, month, and day form a legitimate calendar date.
 */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > new Date().getFullYear()) {
    return false;
  }
  if (month < 1 || month > 12) {
    return false;
  }
  const maxDays = getDaysInMonth(year, month);
  return day >= 1 && day <= maxDays;
}

/**
 * Checks if the calendar date is strictly before today's local date.
 */
export function isDateInPast(year: number, month: number, day: number): boolean {
  if (!isValidCalendarDate(year, month, day)) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  if (year < currentYear) return true;
  if (year > currentYear) return false;
  if (month < currentMonth) return true;
  if (month > currentMonth) return false;
  return day < currentDay;
}

/**
 * Formats year, month, day into an ISO date string (YYYY-MM-DD).
 */
export function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses an ISO date string (YYYY-MM-DD) into year, month, day parts without timezone conversion.
 */
export function parseIsoDate(iso: string | null | undefined): { year: string; month: string; day: string } {
  if (!iso || typeof iso !== 'string') {
    return { year: '', month: '', day: '' };
  }
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return { year: '', month: '', day: '' };
  }
  return {
    year: match[1],
    month: match[2],
    day: match[3],
  };
}

/**
 * Formats a Date of Birth string (YYYY-MM-DD) into a human-readable format like "15 August 2002".
 * Immune to timezone conversions.
 */
export function formatDateOfBirth(dob: string | null | undefined, options?: { shortMonth?: boolean }): string {
  const { year, month, day } = parseIsoDate(dob);
  if (!year || !month || !day) return '';
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const d = parseInt(day, 10);
  if (!isValidCalendarDate(y, m, d)) return dob || '';

  const monthName = options?.shortMonth ? MONTH_NAMES[m - 1].slice(0, 3) : MONTH_NAMES[m - 1];
  return `${d} ${monthName} ${y}`;
}

/**
 * Generates an array of selectable birth years (currentYear down to 1910).
 */
export function getBirthYearOptions(minAge: number = 0, maxAge: number = 115): number[] {
  const currentYear = new Date().getFullYear();
  const startYear = currentYear - minAge;
  const endYear = currentYear - maxAge;
  const years: number[] = [];
  for (let y = startYear; y >= endYear; y--) {
    years.push(y);
  }
  return years;
}
