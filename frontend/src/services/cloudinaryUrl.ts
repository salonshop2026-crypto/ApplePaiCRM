/** Image references persisted by the salon must belong to its Cloudinary account. */
const salonCloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();

export function isSalonCloudinaryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' &&
      new RegExp(`^/${salonCloudName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(image|raw)/(upload|authenticated)/`).test(url.pathname);
  } catch {
    return false;
  }
}

export function requireSalonCloudinaryUrl(value: string, label = 'Image'): void {
  if (value && !isSalonCloudinaryUrl(value)) {
    throw new Error(`${label} must be uploaded to the salon Cloudinary account first.`);
  }
}

/** Request an appropriately sized CDN rendition while keeping the original URL in Supabase. */
export function optimizedSalonImageUrl(value: string, width: number): string {
  if (!Number.isInteger(width) || width < 100 || width > 2560) return value;
  const prefix = `https://res.cloudinary.com/${salonCloudName}/image/upload/`;
  const remainder = value.startsWith(prefix) ? value.slice(prefix.length) : '';
  if (!/^v\d+\//.test(remainder)) return value;
  return `${prefix}f_auto,q_auto:good,c_limit,w_${width}/${remainder}`;
}
