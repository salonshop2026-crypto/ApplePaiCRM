import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { isSalonCloudinaryUrl } from '@/services/cloudinaryUrl';

/** Load site image URLs saved in Supabase for this Cloudinary account. */
export function useSiteImages(): Record<string, string> {
  const [images, setImages] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    void supabase.from('site_image_assets').select('asset_key,image_url').then(({ data, error }) => {
      if (!active || error || !data) return;
      const next: Record<string, string> = {};
      for (const row of data) {
        if (typeof row.asset_key === 'string' && typeof row.image_url === 'string' && isSalonCloudinaryUrl(row.image_url)) {
          next[row.asset_key] = row.image_url;
        }
      }
      setImages(next);
    });
    return () => { active = false; };
  }, []);

  return images;
}
