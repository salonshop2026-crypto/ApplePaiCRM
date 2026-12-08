import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid, reportPersistenceError } from '@/services/salonDataService';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { HERO_CAROUSEL_LIMIT, HERO_CAROUSEL_LIMIT_MESSAGE } from '@/lib/homepageContentLimits';

export interface HeroBanner {
  id: string;
  src: string;
  durationType: 'permanent' | 'specific_date';
  endDate?: string;
  isActive: boolean;
  order: number;
  createdAt?: string;

  // Optional backward-compatibility fields
  title?: string;
  headline?: string;
  subtitle?: string;
  subhead?: string;
  tag?: string;
  ctaText?: string;
  to?: string;
  mobileSrc?: string;
}

interface HeroBannerRow {
  id: string; image_url: string; duration_type?: HeroBanner['durationType']; end_date?: string;
  display_order?: number; is_active?: boolean; created_at?: string; title?: string;
  headline?: string; subtitle?: string; badge?: string; cta_text?: string;
  cta_url?: string; mobile_image_url?: string;
}

interface HeroBannersContextType {
  banners: HeroBanner[];
  activeBanners: HeroBanner[];
  isLoading: boolean;
  addBanner: (banner: Omit<HeroBanner, 'id' | 'order' | 'createdAt'>) => Promise<HeroBanner>;
  updateBanner: (id: string, updates: Partial<HeroBanner>) => Promise<void>;
  deleteBanner: (id: string) => Promise<void>;
  togglePublish: (id: string) => Promise<void>;
  reorderBanners: (newOrder: HeroBanner[]) => Promise<void>;
  resetToDefaults: () => Promise<void>;
}

export const INITIAL_HERO_BANNERS: HeroBanner[] = [];

const LOCAL_STORAGE_KEY = 'applepai_hero_banners_v5';

const HeroBannersContext = createContext<HeroBannersContextType | undefined>(undefined);

export const HeroBannersProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [refreshKey,setRefreshKey]=useState(0);
  useEffect(()=>subscribeTableRefresh(["hero_banners"],()=>setRefreshKey(value=>value+1)),[]);
  const [banners, setBanners] = useState<HeroBanner[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        }
      }
    } catch (e) {
      console.warn('Failed to parse hero banners from storage, using defaults');
    }
    return INITIAL_HERO_BANNERS;
  });

  const [isLoading, setIsLoading] = useState(false);

  // Sync to localStorage
  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(banners));
    } catch (e) {
      console.error('Failed to save hero banners to localStorage:', e);
    }
  }, [banners]);

  // Load from Supabase if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;
    (async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from('hero_banners')
          .select('*').is('shop_id',null)
          .order('display_order', { ascending: true });

        if (error) throw error;

        if (active && data) {
          const mapped: HeroBanner[] = data.map((row: HeroBannerRow) => ({
            id: row.id,
            src: row.image_url,
            durationType: row.duration_type || (row.end_date ? 'specific_date' : 'permanent'),
            endDate: row.end_date || undefined,
            order: row.display_order ?? 0,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at,
            title: row.title || undefined,
            headline: row.headline || undefined,
            subtitle: row.subtitle || undefined,
            tag: row.badge || undefined,
            ctaText: row.cta_text || undefined,
            to: row.cta_url || undefined,
            mobileSrc: row.mobile_image_url || undefined,
          }));
          // Keep the public homepage usable when the shared hero collection has
          // not been seeded yet. Valid saved rows still remain the source of truth.
          const resolved = mapped.length > 0 ? mapped : INITIAL_HERO_BANNERS;
          setBanners(resolved);
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(resolved));
        }
      } catch (err) {
        reportPersistenceError('hero_banners.load', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  // Filter currently active banners considering schedule dates
  const activeBanners = useMemo(() => {
    const now = new Date().getTime();
    const filtered = banners.filter((b) => {
      if (!b.isActive) return false;
      if (b.durationType === 'specific_date' && b.endDate) {
        const end = new Date(b.endDate).getTime();
        if (now > end) return false;
      }
      return true;
    });



    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [banners]);

  const addBanner=async(b:Omit<HeroBanner,'id'|'order'|'createdAt'>):Promise<HeroBanner>=>{requireSalonCloudinaryUrl(b.src, 'Banner image');requireSalonCloudinaryUrl(b.mobileSrc||'', 'Mobile banner image');if(!isSupabaseConfigured)throw new Error('Saved banners require a database connection.');const{count,error:countError}=await supabase.from('hero_banners').select('id',{count:'exact',head:true}).is('shop_id',null);if(countError)throw new Error('Unable to verify the Hero Carousel upload limit. Please try again.');if((count||0)>=HERO_CAROUSEL_LIMIT)throw new Error(HERO_CAROUSEL_LIMIT_MESSAGE);const {data,error}=await supabase.from('hero_banners').insert({id:createId(),shop_id:null,image_url:b.src,duration_type:b.durationType,end_date:b.durationType==='specific_date'?b.endDate||null:null,display_order:banners.length,is_active:b.isActive,title:b.title||'',headline:b.headline||'',subtitle:b.subtitle||'',badge:b.tag||'',cta_text:b.ctaText||'',cta_url:b.to||'/services',mobile_image_url:b.mobileSrc||null}).select('*').single();if(error)throw new Error(error.message);if(!data)throw new Error('Banner save was not confirmed.');const r:HeroBannerRow=data;const saved:HeroBanner=({id:r.id,src:r.image_url,durationType:r.duration_type||'permanent',endDate:r.end_date,order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,title:r.title,headline:r.headline,subtitle:r.subtitle,tag:r.badge,ctaText:r.cta_text,to:r.cta_url,mobileSrc:r.mobile_image_url});setBanners(prev=>[...prev,saved]);return saved;};

  const updateBanner=async(id:string,b:Partial<HeroBanner>)=>{if(b.src!==undefined)requireSalonCloudinaryUrl(b.src, 'Banner image');if(b.mobileSrc!==undefined)requireSalonCloudinaryUrl(b.mobileSrc, 'Mobile banner image');if(!isSupabaseConfigured||!isUuid(id))throw new Error('Select a saved banner.');const payload:Record<string,unknown>={updated_at:new Date().toISOString()};for(const [key,col]of [['src','image_url'],['durationType','duration_type'],['endDate','end_date'],['order','display_order'],['isActive','is_active'],['title','title'],['headline','headline'],['subtitle','subtitle'],['tag','badge'],['ctaText','cta_text'],['to','cta_url'],['mobileSrc','mobile_image_url']]as const)if(b[key]!==undefined)payload[col]=b[key];const {data,error}=await supabase.from('hero_banners').update(payload).eq('id',id).is('shop_id',null).select('*').single();if(error)throw new Error(error.message);if(!data)throw new Error('Update was not confirmed.');const r:HeroBannerRow=data;setBanners(prev=>prev.map(old=>old.id===id?({id:r.id,src:r.image_url,durationType:r.duration_type||'permanent',endDate:r.end_date,order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,title:r.title,headline:r.headline,subtitle:r.subtitle,tag:r.badge,ctaText:r.cta_text,to:r.cta_url,mobileSrc:r.mobile_image_url}):old));};

  const deleteBanner=async(id:string)=>{if(!isSupabaseConfigured||!isUuid(id))throw new Error('Select a saved banner.');const {data,error}=await supabase.from('hero_banners').delete().eq('id',id).is('shop_id',null).select('id').single();if(error)throw new Error(error.message);if(!data)throw new Error('Deletion was not confirmed.');setBanners(prev=>prev.filter(b=>b.id!==id));};

  const togglePublish = async (id: string) => {
    const target = banners.find((b) => b.id === id);
    if (!target) return;
    await updateBanner(id, { isActive: !target.isActive });
  };

  const reorderBanners=async(list:HeroBanner[])=>{if(!isSupabaseConfigured||list.some(b=>!isUuid(b.id)))throw new Error('Reload saved banners before reordering.');const {data,error}=await supabase.rpc('reorder_homepage_collection',{p_kind:'hero',p_ids:list.map(b=>b.id)});if(error)throw new Error(error.message);if(!Array.isArray(data))throw new Error('Order confirmation missing.');setBanners(data.map((r:HeroBannerRow)=>({id:r.id,src:r.image_url,durationType:r.duration_type||'permanent',endDate:r.end_date,order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,title:r.title,headline:r.headline,subtitle:r.subtitle,tag:r.badge,ctaText:r.cta_text,to:r.cta_url,mobileSrc:r.mobile_image_url})));};

  const resetToDefaults=async()=>{if(!isSupabaseConfigured)throw new Error('Homepage resets require a database connection.');const {data:template,error:templateError}=await supabase.from('homepage_reset_templates').select('items').eq('kind','hero').single();if(templateError||!Array.isArray(template?.items))throw new Error('Saved hero defaults are unavailable.');const {data,error}=await supabase.rpc('reset_homepage_collection',{p_kind:'hero',p_items:template.items});if(error)throw new Error(error.message);if(!Array.isArray(data)||data.some((r:HeroBannerRow)=>!isUuid(r.id)))throw new Error('Reset confirmation was incomplete.');setBanners(data.map((r:HeroBannerRow)=>({id:r.id,src:r.image_url,durationType:r.duration_type||'permanent',endDate:r.end_date,order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,title:r.title,headline:r.headline,subtitle:r.subtitle,tag:r.badge,ctaText:r.cta_text,to:r.cta_url,mobileSrc:r.mobile_image_url})));};

  return (
    <HeroBannersContext.Provider
      value={{
        banners,
        activeBanners,
        isLoading,
        addBanner,
        updateBanner,
        deleteBanner,
        togglePublish,
        reorderBanners,
        resetToDefaults,
      }}
    >
      {children}
    </HeroBannersContext.Provider>
  );
};

export const useHeroBanners = () => {
  const context = useContext(HeroBannersContext);
  if (!context) {
    throw new Error('useHeroBanners must be used within a HeroBannersProvider');
  }
  return context;
};
