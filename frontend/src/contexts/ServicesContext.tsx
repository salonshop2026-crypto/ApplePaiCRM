import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import { createContext, ReactNode, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import {
  getActiveShopIdSync,
  subscribeToActiveShop,
  reportPersistenceError
} from '@/services/salonDataService';

export type PriceType = 'fixed' | 'range' | 'starting' | 'tiered';

export interface ServiceVariant {
  name: string;
  price: number;
}

export interface SalonService {
  id: string;
  name: string;
  duration: number; // in minutes
  price: number;    // in INR (base or starting price)
  priceMax?: number; // max price for range or starting
  priceType?: PriceType; // fixed, range, starting, tiered
  priceNotes?: string;   // notes from PDF (e.g. Depends on length & brand)
  variants?: ServiceVariant[];
  category: string;
  description: string;
  isActive?: boolean;
  imageUrl?: string;
  imageUrlMen?: string;
  imageUrlWomen?: string;
  genderApplicable?: 'Women' | 'Men' | 'Unisex';
  isFeatured?: boolean;
  displayOrder?: number;
  badge?: 'Popular' | 'Trending' | 'Essential' | 'Relax' | string;
}

interface ServiceRow {
  id: string | number;
  service_name: string;
  duration_minutes?: number | string;
  total_price?: number | string;
  price_max?: number | string;
  price_type?: string;
  price_notes?: string;
  variants?: string | ServiceVariant[];
  category?: string;
  description?: string;
  is_active?: boolean;
  photo_url?: string;
  photo_url_men?: string;
  photo_url_women?: string;
  gender_applicable?: string;
  is_featured?: boolean;
  display_order?: number;
  badge?: string;
}

export function serviceImageForGender(service: SalonService, gender: 'Men' | 'Women'): string {
  if (service.genderApplicable === 'Unisex') {
    return gender === 'Men'
      ? service.imageUrlMen || service.imageUrl || ''
      : service.imageUrlWomen || '';
  }
  return service.imageUrl || '';
}

export const SALON_CATEGORIES = [
  'All',
  'Hair Cut',
  'Hair Wash',
  'Hair Styling',
  'Beard & Shave',
  'Head Massage',
  'Colour',
  'Hair Spa',
  'Hair Treatment',
  'Hair Textures',
  'Bleach',
  'Skin & Facial'
] as const;



const REPAIR_KEYWORDS = [
  'screen', 'battery', 'charging', 'port repair', 'back glass',
  'speaker', 'microphone', 'earpiece', 'camera lens', 'sim tray',
  'display replacement', 'housing restoration', 'button replacement'
];

function isRepairOrCorrupt(service: Partial<SalonService>): boolean {
  if (!service.name) return true;
  const lowerName = service.name.toLowerCase();
  const lowerDesc = (service.description || '').toLowerCase();

  if (REPAIR_KEYWORDS.some(k => lowerName.includes(k) || lowerDesc.includes(k))) {
    return true;
  }
  if (typeof service.price !== 'number' || isNaN(service.price) || service.price < 0) {
    return true;
  }
  if (typeof service.duration !== 'number' || isNaN(service.duration) || service.duration <= 0) {
    return true;
  }
  return false;
}

export async function uploadServiceImage(file: File): Promise<string> {
  return uploadImageToCloudinary(file, 'saloniq/admin/services', 'service');
}

interface ServicesContextValue {
  services: SalonService[];
  isLoading: boolean;
  activeShopId: number;
  catalogError: string | null;
  addService: (service: Omit<SalonService, 'id'>) => Promise<SalonService>;
  updateService: (id: string, updates: Partial<SalonService>) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  toggleServiceStatus: (id: string) => Promise<void>;
  uploadServiceImage: (file: File) => Promise<string>;
  resetToDefaultServices: () => void;
  reloadServices: () => Promise<void>;
}

const ServicesContext = createContext<ServicesContextValue | undefined>(undefined);

function getStorageKey(shopId: number): string {
  return `saloniq_services_shop_${shopId}`;
}

export function ServicesProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isPublicCatalog = pathname === '/' || pathname.startsWith('/public')
    || pathname.startsWith('/services') || pathname.startsWith('/account')
    || pathname.startsWith('/products') || pathname.startsWith('/product/')
    || pathname.startsWith('/stores')
    || pathname.startsWith('/styles') || pathname.startsWith('/customer');
  const [activeShopId, setActiveShopIdState] = useState<number>(() => getActiveShopIdSync());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const activeShopIdRef = useRef<number>(activeShopId);
  activeShopIdRef.current = activeShopId;

  const [services,setServices]=useState<SalonService[]>([]);
  const serviceLoadVersion=useRef(0);
  const loadedShopRef=useRef<number | null>(null);
  // Re-load services for a specific shop
  const loadServicesForShop = useCallback(async (shopId: number, failClosed = false, clearExisting = false) => {
    const request=++serviceLoadVersion.current;
    if (clearExisting) setServices([]);
    if (clearExisting || loadedShopRef.current !== shopId) setIsLoading(true);
    try {
      const cacheKey=getStorageKey(shopId);
      // Fetch fresh services from Supabase if online
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('services')
          .select('*')
          .eq('shop_id', shopId)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true });

        if (error) throw error;
        if (data) {
          const fetched: SalonService[] = data
            .map((row: ServiceRow) => {
              let parsedVariants: ServiceVariant[] | undefined;
              if (Array.isArray(row.variants)) {
                parsedVariants = row.variants;
              } else if (typeof row.variants === 'string') {
                try {
                  parsedVariants = JSON.parse(row.variants);
                } catch {
                  parsedVariants = undefined;
                }
              }

              return {
                id: String(row.id),
                name: row.service_name,
                duration: Number(row.duration_minutes) || 30,
                price: Number(row.total_price) || 0,
                priceMax: row.price_max ? Number(row.price_max) : undefined,
                priceType: (row.price_type as PriceType) || (row.price_max ? 'range' : 'fixed'),
                priceNotes: row.price_notes || undefined,
                variants: parsedVariants,
                category: row.category || 'Hair Cut',
                description: row.description || '',
                isActive: row.is_active ?? true,
                imageUrl: row.photo_url || '',
                imageUrlMen: row.photo_url_men || '',
                imageUrlWomen: row.photo_url_women || '',
                genderApplicable: ((row.gender_applicable === 'FEMALE' || row.gender_applicable === 'Women')
                  ? 'Women'
                  : (row.gender_applicable === 'MALE' || row.gender_applicable === 'Men')
                    ? 'Men'
                    : 'Unisex') as 'Women' | 'Men' | 'Unisex',
                isFeatured: row.is_featured ?? false,
                displayOrder: typeof row.display_order === 'number' ? row.display_order : 0,
                badge: row.badge || undefined,
              };
            })
            .filter(s => !isRepairOrCorrupt(s));

          if(request!==serviceLoadVersion.current||activeShopIdRef.current!==shopId)return;
          setServices(fetched);
          loadedShopRef.current=shopId;
          localStorage.setItem(cacheKey,JSON.stringify(fetched));
        }
      }
    } catch (error) {
      if(request!==serviceLoadVersion.current)return;
      if (clearExisting) setServices([]);
      reportPersistenceError('services.load', error);
      if (failClosed) {
        setServices([]);
        throw error;
      }
    } finally {
      if(request===serviceLoadVersion.current)setIsLoading(false);
    }
  }, []);

  const resolvePublicShopId = useCallback(async (): Promise<number> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('The public catalog is unavailable because Supabase is not configured.');
    }
    const { data, error } = await supabase.rpc('resolve_public_catalog_shop_id');
    const shopId = Number(data);
    if (error || !Number.isInteger(shopId) || shopId <= 0) {
      throw new Error('The public salon shop is not configured unambiguously.');
    }
    return shopId;
  }, []);

  // Public routes resolve their fixed catalog shop independently. Dashboard routes
  // continue following the authenticated Admin/Manager/Staff operational shop.
  useEffect(() => {
    if (isPublicCatalog) {
      let cancelled=false;
      setServices([]);
      setIsLoading(true);
      setCatalogError(null);
      void resolvePublicShopId()
        .then((shopId) => {
          if(cancelled)return;
          setActiveShopIdState(shopId);
          activeShopIdRef.current = shopId;
          return loadServicesForShop(shopId, true, true);
        })
        .catch((error: unknown) => {
          if(cancelled)return;
          setServices([]);
          setIsLoading(false);
          setCatalogError(error instanceof Error ? error.message : 'The public catalog is unavailable.');
        });
      return ()=>{cancelled=true;++serviceLoadVersion.current;};
    }

    const unsubscribe = subscribeToActiveShop((newShopId: number) => {
      activeShopIdRef.current=newShopId;
      setActiveShopIdState(newShopId);
      void loadServicesForShop(newShopId, false, true);
    });

    // Initial dashboard load restores the authorized operational shop even when
    // the same SPA session previously visited the fixed public catalog.
    const dashboardShopId = getActiveShopIdSync();
    activeShopIdRef.current = dashboardShopId;
    setActiveShopIdState(dashboardShopId);
    setCatalogError(null);
    void loadServicesForShop(dashboardShopId, false, true);

    return () => {
      unsubscribe();
    };
  }, [isPublicCatalog, loadServicesForShop, resolvePublicShopId]);

  useEffect(()=>{let active=true;const unsubscribe=subscribeTableRefresh(['services'],async()=>{const shop=isPublicCatalog?await resolvePublicShopId():activeShopIdRef.current;if(active){activeShopIdRef.current=shop;await loadServicesForShop(shop);}},{ pollIntervalMs: 60_000 });return()=>{active=false;unsubscribe();};},[isPublicCatalog,loadServicesForShop,resolvePublicShopId]);

  const addService = async (service: Omit<SalonService, 'id'>): Promise<SalonService> => {
    if (service.genderApplicable !== 'Men' && service.genderApplicable !== 'Women') {
      throw new Error('Choose Men or Women before adding a service.');
    }
    requireSalonCloudinaryUrl(service.imageUrl || '', 'Service image');
    requireSalonCloudinaryUrl(service.imageUrlMen || '', 'Men service image');
    requireSalonCloudinaryUrl(service.imageUrlWomen || '', 'Women service image');
    if (isPublicCatalog) throw new Error('Catalog mutations are not allowed from public routes.');
    const currentShopId = activeShopIdRef.current;
    const newId = `srv-${Date.now()}`;
    const newService: SalonService = {
      ...service,
      id: newId,
      isActive: service.isActive ?? true,
      price: Number(service.price) || 0,
      priceMax: service.priceMax ? Number(service.priceMax) : undefined,
      priceType: service.priceType || (service.priceMax ? 'range' : 'fixed'),
      priceNotes: service.priceNotes,
      variants: service.variants,
      duration: Number(service.duration) || 30,
      category: service.category || 'Hair Cut',
      genderApplicable: service.genderApplicable,
      isFeatured: service.isFeatured ?? false,
      displayOrder: Number(service.displayOrder) || 0,
      imageUrl: service.imageUrl || '',
      imageUrlMen: service.imageUrlMen || '',
      imageUrlWomen: service.imageUrlWomen || '',
      badge: service.badge,
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const genderDB = newService.genderApplicable === 'Women' ? 'FEMALE' : newService.genderApplicable === 'Men' ? 'MALE' : 'UNISEX';
        const { data, error } = await supabase.from('services').insert({
          shop_id: currentShopId,
          service_name: newService.name,
          duration_minutes: newService.duration,
          total_price: newService.price,
          price_max: newService.priceMax ?? null,
          price_type: newService.priceType,
          price_notes: newService.priceNotes ?? null,
          variants: newService.variants ?? null,
          category: newService.category,
          description: newService.description,
          gender_applicable: genderDB,
          is_active: newService.isActive ?? true,
          photo_url: newService.imageUrl || null,
          photo_url_men: newService.imageUrlMen || null,
          photo_url_women: newService.imageUrlWomen || null,
          is_featured: newService.isFeatured ?? false,
          display_order: newService.displayOrder ?? 0,
          badge: newService.badge || null,
        }).select().single();

        if (error) throw error;
        if (data) {
          const createdId = String(data.id);
          const finalCreated = { ...newService, id: createdId };
          setServices(prev => {
            const updated = [...prev, finalCreated];
            localStorage.setItem(getStorageKey(currentShopId), JSON.stringify(updated));
            return updated;
          });
          return finalCreated;
        }
      } catch (error) {
        reportPersistenceError('services.add', error);
        throw error;
      }
    }

    setServices(prev => {
      const updated = [...prev, newService];
      localStorage.setItem(getStorageKey(currentShopId), JSON.stringify(updated));
      return updated;
    });
    return newService;
  };

  const updateService = async (id: string, updates: Partial<SalonService>) => {
    if (updates.imageUrl !== undefined) requireSalonCloudinaryUrl(updates.imageUrl, 'Service image');
    if (updates.imageUrlMen !== undefined) requireSalonCloudinaryUrl(updates.imageUrlMen, 'Men service image');
    if (updates.imageUrlWomen !== undefined) requireSalonCloudinaryUrl(updates.imageUrlWomen, 'Women service image');
    if (isPublicCatalog) throw new Error('Catalog mutations are not allowed from public routes.');
    const currentShopId = activeShopIdRef.current;

    if (isSupabaseConfigured && supabase) {
      try {
        const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (updates.name !== undefined) payload.service_name = updates.name;
        if (updates.duration !== undefined) payload.duration_minutes = updates.duration;
        if (updates.price !== undefined) payload.total_price = updates.price;
        if (updates.priceType !== undefined) {
          payload.price_type = updates.priceType;
          if (updates.priceType === 'fixed') {
            payload.price_max = null;
            payload.price_notes = null;
            payload.variants = null;
          }
        }
        if (updates.priceMax !== undefined) payload.price_max = updates.priceMax;
        if (updates.priceNotes !== undefined) payload.price_notes = updates.priceNotes;
        if (updates.variants !== undefined) payload.variants = updates.variants;
        if (updates.category !== undefined) payload.category = updates.category;
        if (updates.description !== undefined) payload.description = updates.description;
        if (updates.isActive !== undefined) payload.is_active = updates.isActive;
        if (updates.imageUrl !== undefined) payload.photo_url = updates.imageUrl;
        if (updates.imageUrlMen !== undefined) payload.photo_url_men = updates.imageUrlMen || null;
        if (updates.imageUrlWomen !== undefined) payload.photo_url_women = updates.imageUrlWomen || null;
        if (updates.isFeatured !== undefined) payload.is_featured = updates.isFeatured;
        if (updates.displayOrder !== undefined) payload.display_order = updates.displayOrder;
        if (updates.badge !== undefined) payload.badge = updates.badge;
        if (updates.genderApplicable !== undefined) {
          payload.gender_applicable = updates.genderApplicable === 'Women' ? 'FEMALE' : updates.genderApplicable === 'Men' ? 'MALE' : 'UNISEX';
        }

        const numericId = Number(id);
        if (!isNaN(numericId)) {
          const { error } = await supabase.from('services').update(payload)
            .eq('id', numericId).eq('shop_id', currentShopId);
          if (error) throw error;
        }
      } catch (error) {
        reportPersistenceError('services.update', error);
        throw error;
      }
    }
    setServices(prev => {
      const updated = prev.map(s => (s.id === id ? { ...s, ...updates } : s));
      localStorage.setItem(getStorageKey(currentShopId), JSON.stringify(updated));
      return updated;
    });
  };

  const deleteService = async (id: string) => {
    if (isPublicCatalog) throw new Error('Catalog mutations are not allowed from public routes.');
    const currentShopId = activeShopIdRef.current;

    if (isSupabaseConfigured && supabase) {
      try {
        if (!/^[1-9]\d*$/.test(id)) throw new Error('Invalid saved service ID.');
        const { data, error } = await supabase.from('services').delete()
          .eq('id', id).eq('shop_id', currentShopId).select('id').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('The service could not be deleted from this branch.');
      } catch (error) {
        reportPersistenceError('services.delete', error);
        throw error;
      }
    }
    if (activeShopIdRef.current !== currentShopId) return;
    setServices(prev => {
      const updated = prev.filter(s => s.id !== id);
      localStorage.setItem(getStorageKey(currentShopId), JSON.stringify(updated));
      return updated;
    });
    if (isSupabaseConfigured) await loadServicesForShop(currentShopId);
  };

  const toggleServiceStatus = async (id: string) => {
    const target = services.find(s => s.id === id);
    if (!target) return;
    await updateService(id, { isActive: !target.isActive });
  };

  const resetToDefaultServices = () => { void loadServicesForShop(activeShopIdRef.current);
  };

  const reloadServices = async () => {
    await loadServicesForShop(activeShopIdRef.current);
  };

  return (
    <ServicesContext.Provider value={{
      services,
      isLoading,
      activeShopId,
      catalogError,
      addService,
      updateService,
      deleteService,
      toggleServiceStatus,
      uploadServiceImage,
      resetToDefaultServices,
      reloadServices,
    }}>
      {children}
    </ServicesContext.Provider>
  );
}

export function useServices() {
  const context = useContext(ServicesContext);
  if (!context) throw new Error('useServices must be used within a ServicesProvider');
  return context;
}
