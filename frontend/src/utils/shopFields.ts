export const normalizedShopName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

export function parseOperatingHours(value: string): { open: string; close: string } {
  const parts = value.split(/\s*-\s*/);
  const parse = (part: string, fallback: string) => {
    const match = part.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return fallback;
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return fallback;
    if (match[3]) {
      if (hour < 1 || hour > 12) return fallback;
      hour = hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0);
    }
    return `${String(hour).padStart(2, '0')}:${match[2]}`;
  };
  return { open: parse(parts[0] || '', '09:00'), close: parse(parts[1] || '', '21:00') };
}

export const formatOperatingHours = (open: string, close: string) => `${open} - ${close}`;
