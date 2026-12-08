import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { isSalonCloudinaryUrl, optimizedSalonImageUrl } from '@/services/cloudinaryUrl';

const SALON_LOGO_STORAGE_KEY = 'saloniq_brand_logo';
const SALON_LOGO_EVENT = 'saloniq-logo-updated';

const readStoredLogo = () => {
  try {
    return localStorage.getItem(SALON_LOGO_STORAGE_KEY);
  } catch {
    return null;
  }
};

export function useSalonLogo() {
  const [logo, setLogo] = useState<string | null>(() => {
    const storedLogo = readStoredLogo();
    return storedLogo && isSalonCloudinaryUrl(storedLogo) ? storedLogo : null;
  });

  useEffect(() => {
    if (isSupabaseConfigured) {
      supabase
        .from('shops')
        .select('logo_url')
        .eq('id', 1)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!error && data?.logo_url && isSalonCloudinaryUrl(data.logo_url)) {
            setLogo(data.logo_url);
          }
        });
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === SALON_LOGO_STORAGE_KEY) {
        if (!isSupabaseConfigured) {
          setLogo(event.newValue && isSalonCloudinaryUrl(event.newValue) ? event.newValue : null);
        }
      }
    };

    const handleLogoUpdate = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      setLogo(isSalonCloudinaryUrl(value) ? value : null);
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(SALON_LOGO_EVENT, handleLogoUpdate);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(SALON_LOGO_EVENT, handleLogoUpdate);
    };
  }, []);

  const saveLogo = useCallback(async (file: File) => {
    try {
      const imageUrl = await uploadImageToCloudinary(file, 'saloniq/public/branding', 'logo');
      if (!isSupabaseConfigured) throw new Error('A database connection is required to save the salon logo.');
      {
        const { data, error } = await supabase
          .from('shops')
          .update({ logo_url: imageUrl, updated_at: new Date().toISOString() })
          .eq('id', 1).select('logo_url').single();
        if (error || data?.logo_url !== imageUrl) throw error || new Error('Logo save was not confirmed.');
      }

      setLogo(imageUrl);
      window.dispatchEvent(new CustomEvent(SALON_LOGO_EVENT, { detail: imageUrl }));
      return true;
    } catch {
      return false;
    }
  }, []);

  return { logo: logo ? optimizedSalonImageUrl(logo, 320) : null, saveLogo };
}
