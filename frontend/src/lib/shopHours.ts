const TWELVE_HOUR_TIME = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i;
const TWENTY_FOUR_HOUR_TIME = /^(\d{1,2}):(\d{2})$/;

export const FIXED_SHOP_OPENS_AT = '09:00';
export const FIXED_SHOP_CLOSES_AT = '00:00';
export const FIXED_SHOP_HOURS = `${FIXED_SHOP_OPENS_AT} - ${FIXED_SHOP_CLOSES_AT}`;

function toTwentyFourHour(value: string): string | null {
  const clean = value.trim();
  const twelveHourMatch = clean.match(TWELVE_HOUR_TIME);
  if (twelveHourMatch) {
    let hours = Number(twelveHourMatch[1]);
    const minutes = Number(twelveHourMatch[2]);
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    const period = twelveHourMatch[3].toUpperCase();
    if (hours === 12) hours = 0;
    if (period === 'PM') hours += 12;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  const twentyFourHourMatch = clean.match(TWENTY_FOUR_HOUR_TIME);
  if (!twentyFourHourMatch) return null;
  const hours = Number(twentyFourHourMatch[1]);
  const minutes = Number(twentyFourHourMatch[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function parseOpeningHours(value?: string | null): { opensAt: string; closesAt: string } {
  const [rawOpensAt = '', rawClosesAt = ''] = (value || '').split(/\s+-\s+/);
  return {
    opensAt: toTwentyFourHour(rawOpensAt) || FIXED_SHOP_OPENS_AT,
    closesAt: toTwentyFourHour(rawClosesAt) || FIXED_SHOP_CLOSES_AT,
  };
}

export function serializeOpeningHours(_opensAt?: string, _closesAt?: string): string {
  return FIXED_SHOP_HOURS;
}

export function normalizeShopName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}
