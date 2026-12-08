import { useState, useEffect, useMemo } from 'react';
import { Check, X } from 'lucide-react';
import {
  MONTH_OPTIONS,
  getDaysInMonth,
  isValidCalendarDate,
  isDateInPast,
  formatIsoDate,
  parseIsoDate,
  formatDateOfBirth,
  getBirthYearOptions,
} from '@/lib/dateUtils';

interface DobPickerProps {
  value: string; // YYYY-MM-DD or empty string
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export function DobPicker({
  value,
  onChange,
  disabled = false,
  id = 'dob',
  className = '',
}: DobPickerProps) {
  const parsed = useMemo(() => parseIsoDate(value), [value]);

  const [day, setDay] = useState(parsed.day);
  const [month, setMonth] = useState(parsed.month);
  const [year, setYear] = useState(parsed.year);

  // Synchronize state if external value prop updates
  useEffect(() => {
    const next = parseIsoDate(value);
    setDay(next.day);
    setMonth(next.month);
    setYear(next.year);
  }, [value]);

  const yearNum = year ? parseInt(year, 10) : null;
  const monthNum = month ? parseInt(month, 10) : null;
  const dayNum = day ? parseInt(day, 10) : null;

  const maxDays = useMemo(
    () => getDaysInMonth(yearNum, monthNum),
    [yearNum, monthNum]
  );

  const yearOptions = useMemo(() => getBirthYearOptions(0, 110), []);

  const updateParts = (newDay: string, newMonth: string, newYear: string) => {
    let d = newDay;
    const m = newMonth;
    const y = newYear;

    if (d && m) {
      const yN = y ? parseInt(y, 10) : null;
      const mN = parseInt(m, 10);
      const dN = parseInt(d, 10);
      const currentMax = getDaysInMonth(yN, mN);
      if (dN > currentMax) {
        d = String(currentMax).padStart(2, '0');
      }
    }

    setDay(d);
    setMonth(m);
    setYear(y);

    if (d && m && y) {
      const yN = parseInt(y, 10);
      const mN = parseInt(m, 10);
      const dN = parseInt(d, 10);
      if (isValidCalendarDate(yN, mN, dN)) {
        onChange(formatIsoDate(yN, mN, dN));
        return;
      }
    }
    onChange('');
  };

  const handleClear = () => {
    setDay('');
    setMonth('');
    setYear('');
    onChange('');
  };

  const isCompleteDate = Boolean(day && month && year);
  const isPast = isCompleteDate && yearNum && monthNum && dayNum ? isDateInPast(yearNum, monthNum, dayNum) : false;
  const formattedDisplay = isCompleteDate ? formatDateOfBirth(`${year}-${month}-${day}`) : '';

  const selectClass =
    'h-11 w-full rounded-xl border border-border bg-background px-2 sm:px-3 text-xs sm:text-sm font-semibold text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="grid grid-cols-3 gap-2" id={`${id}-group`}>
        {/* Day Select */}
        <div>
          <label htmlFor={`${id}-day`} className="sr-only">
            Birth Day
          </label>
          <select
            id={`${id}-day`}
            value={day}
            onChange={(e) => updateParts(e.target.value, month, year)}
            disabled={disabled}
            className={selectClass}
            aria-label="Birth day"
          >
            <option value="">Day</option>
            {Array.from({ length: maxDays }, (_, i) => i + 1).map((d) => {
              const val = String(d).padStart(2, '0');
              return (
                <option key={d} value={val}>
                  {d}
                </option>
              );
            })}
          </select>
        </div>

        {/* Month Select */}
        <div>
          <label htmlFor={`${id}-month`} className="sr-only">
            Birth Month
          </label>
          <select
            id={`${id}-month`}
            value={month}
            onChange={(e) => updateParts(day, e.target.value, year)}
            disabled={disabled}
            className={selectClass}
            aria-label="Birth month"
          >
            <option value="">Month</option>
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.shortLabel}
              </option>
            ))}
          </select>
        </div>

        {/* Year Select */}
        <div>
          <label htmlFor={`${id}-year`} className="sr-only">
            Birth Year
          </label>
          <select
            id={`${id}-year`}
            value={year}
            onChange={(e) => updateParts(day, month, e.target.value)}
            disabled={disabled}
            className={selectClass}
            aria-label="Birth year"
          >
            <option value="">Year</option>
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Visual confirmation badge and clear action */}
      {isCompleteDate && isPast ? (
        <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-400">
          <div className="flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Selected: {formattedDisplay}</span>
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground text-[10px] font-medium underline transition-colors"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        </div>
      ) : isCompleteDate && !isPast ? (
        <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 dark:text-rose-400">
          <span>Birth date must be in the past.</span>
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground text-[10px] font-medium underline transition-colors"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        </div>
      ) : (day || month || year) ? (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Select Day, Month, and Year to set birth date.</span>
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground text-[10px] font-medium underline transition-colors"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default DobPicker;
