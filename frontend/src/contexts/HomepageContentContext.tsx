import { subscribeTableRefresh } from '@/services/realtimeRefresh';
import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid, reportPersistenceError } from '@/services/salonDataService';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import {
  PROMOTIONAL_BANNER_LIMIT,
  PROMOTIONAL_BANNER_LIMIT_MESSAGE,
  SALON_SPACES_LIMIT,
  SALON_SPACES_LIMIT_MESSAGE,
} from '@/lib/homepageContentLimits';

// ==============================================================================
// 1. DATA MODELS & INTERFACES
// ==============================================================================

export interface DirectorContent {
  photoUrl: string;
  tag: string;
  directorName: string;
  designation: string;
  experienceLabel: string;
  bio: string;
  whatsappUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  youtubeUrl: string;
  statExperienceValue: string;
  statExperienceLabel: string;
  statRatingValue: string;
  statRatingLabel: string;
  statLocationsValue: string; // If empty or 'dynamic', active shop count is used
  statLocationsLabel: string;
  statCertifiedValue: string;
  statCertifiedLabel: string;
  updatedAt?: string;
}

export interface PromotionalBanner {
  id: string;
  imageUrl: string;
  title: string;
  order: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SalonSpace {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  iconName: string; // 'Scissors' | 'Droplets' | 'Crown' | 'Award' | 'Star' | 'Sparkles' | 'MapPin' | 'Heart'
  order: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// Database Row Interfaces
interface DirectorRow {
  singleton?: boolean;
  photo_url?: string;
  tag?: string;
  director_name?: string;
  designation?: string;
  experience_label?: string;
  bio?: string;
  whatsapp_url?: string;
  instagram_url?: string;
  facebook_url?: string;
  youtube_url?: string;
  stat_experience_value?: string;
  stat_experience_label?: string;
  stat_rating_value?: string;
  stat_rating_label?: string;
  stat_locations_value?: string;
  stat_locations_label?: string;
  stat_certified_value?: string;
  stat_certified_label?: string;
  updated_at?: string;
}

interface PromoRow {
  id: string;
  image_url: string;
  title?: string;
  display_order?: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

interface SpaceRow {
  id: string;
  title: string;
  subtitle?: string;
  image_url: string;
  icon_name?: string;
  display_order?: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

interface HomepageContentContextType {
  // Director
  director: DirectorContent;
  updateDirector: (updates: Partial<DirectorContent>) => Promise<void>;

  // Promotional Banner Marquee
  promotionalBanners: PromotionalBanner[];
  activePromotionalBanners: PromotionalBanner[];
  addPromotionalBanner: (banner: Omit<PromotionalBanner, 'id' | 'order' | 'createdAt'>) => Promise<PromotionalBanner>;
  updatePromotionalBanner: (id: string, updates: Partial<PromotionalBanner>) => Promise<void>;
  deletePromotionalBanner: (id: string) => Promise<void>;
  togglePromotionalBanner: (id: string) => Promise<void>;
  reorderPromotionalBanners: (newList: PromotionalBanner[]) => Promise<void>;

  // Salon Spaces Collection
  salonSpaces: SalonSpace[];
  activeSalonSpaces: SalonSpace[];
  addSalonSpace: (space: Omit<SalonSpace, 'id' | 'order' | 'createdAt'>) => Promise<SalonSpace>;
  updateSalonSpace: (id: string, updates: Partial<SalonSpace>) => Promise<void>;
  deleteSalonSpace: (id: string) => Promise<void>;
  toggleSalonSpace: (id: string) => Promise<void>;
  reorderSalonSpaces: (newList: SalonSpace[]) => Promise<void>;

  // Resets
  resetDirectorToDefaults: () => Promise<void>;
  resetPromotionsToDefaults: () => Promise<void>;
  resetSpacesToDefaults: () => Promise<void>;

  // Metadata
  activeShopsCount: number;
  isLoading: boolean;
  isSaving: boolean;
}

// ==============================================================================
// 2. VERIFIED INITIAL DEFAULT DATA (Preserving Live Site Values)
// ==============================================================================

export const INITIAL_DIRECTOR_CONTENT: DirectorContent = {
  photoUrl: '',
  tag: 'FOUNDER & DIRECTOR',
  directorName: '',
  designation: 'Salon Director & Creative Hair Specialist',
  experienceLabel: '',
  bio: '',
  whatsappUrl: '',
  instagramUrl: '',
  facebookUrl: '',
  youtubeUrl: '',
  statExperienceValue: '',
  statExperienceLabel: 'Years of experience',
  statRatingValue: '',
  statRatingLabel: 'Client rating',
  statLocationsValue: '',
  statLocationsLabel: 'Salon locations',
  statCertifiedValue: '',
  statCertifiedLabel: 'Certified',
};

export const INITIAL_PROMOTIONAL_BANNERS: PromotionalBanner[] = [];

export const INITIAL_SALON_SPACES: SalonSpace[] = [];

// Local Storage Keys for fast initial render cache
const STORAGE_KEY_DIRECTOR = 'saloniq_homepage_director_v1';
const STORAGE_KEY_PROMOS = 'saloniq_homepage_promos_v1';
const STORAGE_KEY_SPACES = 'saloniq_homepage_spaces_v1';

const HomepageContentContext = createContext<HomepageContentContextType | undefined>(undefined);

// ==============================================================================
// 3. PROVIDER COMPONENT
// ==============================================================================

export const HomepageContentProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // 1. Director State
  const [refreshKey,setRefreshKey]=useState(0);
  useEffect(()=>subscribeTableRefresh(["homepage_director_content","homepage_promotional_banners","homepage_salon_spaces"],()=>setRefreshKey(value=>value+1)),[]);
  const [director, setDirector] = useState<DirectorContent>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_DIRECTOR);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && !Array.isArray(parsed) && typeof parsed.directorName === 'string') return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_DIRECTOR_CONTENT;
  });

  // 2. Promotional Banners State
  const [promotionalBanners, setPromotionalBanners] = useState<PromotionalBanner[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PROMOS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const safeRows = isSupabaseConfigured ? parsed.filter((row) => isUuid(row?.id)) : parsed;
          return safeRows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        }
      }
    } catch {
      // fallback
    }
    return INITIAL_PROMOTIONAL_BANNERS;
  });

  // 3. Salon Spaces State
  const [salonSpaces, setSalonSpaces] = useState<SalonSpace[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SPACES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const safeRows = isSupabaseConfigured ? parsed.filter((row) => isUuid(row?.id)) : parsed;
          return safeRows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        }
      }
    } catch {
      // fallback
    }
    return INITIAL_SALON_SPACES;
  });

  const [activeShopsCount, setActiveShopsCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sync to localStorage as cache
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DIRECTOR, JSON.stringify(director));
    } catch { /* A full/disabled browser cache must not prevent database-backed content loading. */ }
  }, [director]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROMOS, JSON.stringify(promotionalBanners));
    } catch { /* A full/disabled browser cache must not prevent database-backed content loading. */ }
  }, [promotionalBanners]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SPACES, JSON.stringify(salonSpaces));
    } catch { /* A full/disabled browser cache must not prevent database-backed content loading. */ }
  }, [salonSpaces]);

  // Load authoritative data from Supabase on mount
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let isMounted = true;
    (async () => {
      try {
        setIsLoading(true);

        const [shopResponse, directorResponse, promoResponse, spaceResponse] = await Promise.all([
          supabase.from('shops').select('id', { count: 'exact', head: true }).eq('is_available', true),
          supabase.from('homepage_director_content').select('*').eq('singleton', true).maybeSingle(),
          supabase.from('homepage_promotional_banners').select('*').order('display_order', { ascending: true }),
          supabase.from('homepage_salon_spaces').select('*').order('display_order', { ascending: true }),
        ]);

        const { count: shopCount, error: shopErr } = shopResponse;
        if (!shopErr && typeof shopCount === 'number' && shopCount > 0 && isMounted) {
          setActiveShopsCount(shopCount);
        }

        const { data: directorData, error: directorErr } = directorResponse;

        if (!directorErr && directorData && isMounted) {
          const row = directorData as DirectorRow;
          const mappedDirector: DirectorContent = {
            photoUrl: row.photo_url || INITIAL_DIRECTOR_CONTENT.photoUrl,
            tag: row.tag || INITIAL_DIRECTOR_CONTENT.tag,
            directorName: row.director_name || INITIAL_DIRECTOR_CONTENT.directorName,
            designation: row.designation || INITIAL_DIRECTOR_CONTENT.designation,
            experienceLabel: row.experience_label || INITIAL_DIRECTOR_CONTENT.experienceLabel,
            bio: row.bio || INITIAL_DIRECTOR_CONTENT.bio,
            whatsappUrl: row.whatsapp_url || INITIAL_DIRECTOR_CONTENT.whatsappUrl,
            instagramUrl: row.instagram_url || INITIAL_DIRECTOR_CONTENT.instagramUrl,
            facebookUrl: row.facebook_url || INITIAL_DIRECTOR_CONTENT.facebookUrl,
            youtubeUrl: row.youtube_url || INITIAL_DIRECTOR_CONTENT.youtubeUrl,
            statExperienceValue: row.stat_experience_value || INITIAL_DIRECTOR_CONTENT.statExperienceValue,
            statExperienceLabel: row.stat_experience_label || INITIAL_DIRECTOR_CONTENT.statExperienceLabel,
            statRatingValue: row.stat_rating_value || INITIAL_DIRECTOR_CONTENT.statRatingValue,
            statRatingLabel: row.stat_rating_label || INITIAL_DIRECTOR_CONTENT.statRatingLabel,
            statLocationsValue: row.stat_locations_value !== undefined ? row.stat_locations_value : INITIAL_DIRECTOR_CONTENT.statLocationsValue,
            statLocationsLabel: row.stat_locations_label || INITIAL_DIRECTOR_CONTENT.statLocationsLabel,
            statCertifiedValue: row.stat_certified_value || INITIAL_DIRECTOR_CONTENT.statCertifiedValue,
            statCertifiedLabel: row.stat_certified_label || INITIAL_DIRECTOR_CONTENT.statCertifiedLabel,
            updatedAt: row.updated_at,
          };
          setDirector(mappedDirector);
        }

        const { data: promoData, error: promoErr } = promoResponse;

        if (promoErr) reportPersistenceError('homepage_promotional_banners.load', promoErr);
        if (!promoErr && promoData && isMounted) {
          const mappedPromos: PromotionalBanner[] = promoData.map((row: PromoRow) => ({
            id: row.id,
            imageUrl: row.image_url,
            title: row.title || '',
            order: row.display_order ?? 0,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }));
          setPromotionalBanners(mappedPromos);
        }

        const { data: spaceData, error: spaceErr } = spaceResponse;

        if (spaceErr) reportPersistenceError('homepage_salon_spaces.load', spaceErr);
        if (!spaceErr && spaceData && isMounted) {
          const mappedSpaces: SalonSpace[] = spaceData.map((row: SpaceRow) => ({
            id: row.id,
            title: row.title,
            subtitle: row.subtitle || '',
            imageUrl: row.image_url,
            iconName: row.icon_name || 'Scissors',
            order: row.display_order ?? 0,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }));
          setSalonSpaces(mappedSpaces);
        }
      } catch (err) {
        reportPersistenceError('homepage_content.load', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  // Filter Active collections for public rendering
  const activePromotionalBanners = useMemo(() => {
    const filtered = promotionalBanners.filter((b) => b.isActive);

    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [promotionalBanners]);

  const activeSalonSpaces = useMemo(() => {
    const filtered = salonSpaces.filter((s) => s.isActive);

    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [salonSpaces]);

  // ============================================================================
  // AUTHORITATIVE SUPABASE CRUD OPERATIONS
  // ============================================================================

  // 1. Director Content
  const updateDirector = async (updates: Partial<DirectorContent>) => {
    if (updates.photoUrl !== undefined) requireSalonCloudinaryUrl(updates.photoUrl, 'Director photo');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const payload: Record<string, unknown> = {
          singleton: true,
          updated_at: new Date().toISOString(),
        };
        if (updates.photoUrl !== undefined) payload.photo_url = updates.photoUrl;
        if (updates.tag !== undefined) payload.tag = updates.tag;
        if (updates.directorName !== undefined) payload.director_name = updates.directorName;
        if (updates.designation !== undefined) payload.designation = updates.designation;
        if (updates.experienceLabel !== undefined) payload.experience_label = updates.experienceLabel;
        if (updates.bio !== undefined) payload.bio = updates.bio;
        if (updates.whatsappUrl !== undefined) payload.whatsapp_url = updates.whatsappUrl;
        if (updates.instagramUrl !== undefined) payload.instagram_url = updates.instagramUrl;
        if (updates.facebookUrl !== undefined) payload.facebook_url = updates.facebookUrl;
        if (updates.youtubeUrl !== undefined) payload.youtube_url = updates.youtubeUrl;
        if (updates.statExperienceValue !== undefined) payload.stat_experience_value = updates.statExperienceValue;
        if (updates.statExperienceLabel !== undefined) payload.stat_experience_label = updates.statExperienceLabel;
        if (updates.statRatingValue !== undefined) payload.stat_rating_value = updates.statRatingValue;
        if (updates.statRatingLabel !== undefined) payload.stat_rating_label = updates.statRatingLabel;
        if (updates.statLocationsValue !== undefined) payload.stat_locations_value = updates.statLocationsValue;
        if (updates.statLocationsLabel !== undefined) payload.stat_locations_label = updates.statLocationsLabel;
        if (updates.statCertifiedValue !== undefined) payload.stat_certified_value = updates.statCertifiedValue;
        if (updates.statCertifiedLabel !== undefined) payload.stat_certified_label = updates.statCertifiedLabel;

        const { error } = await supabase
          .from('homepage_director_content')
          .upsert(payload, { onConflict: 'singleton' });

        if (error) {
          reportPersistenceError('homepage_director.upsert', error);
          throw new Error(error.message || 'Failed to persist director content to database.');
        }
      }

      // Update state and cache only after authoritative save succeeds
      setDirector((prev) => ({ ...prev, ...updates }));
    } finally {
      setIsSaving(false);
    }
  };

  // 2. Promotional Banners
  const addPromotionalBanner = async (
    bannerData: Omit<PromotionalBanner, 'id' | 'order' | 'createdAt'>
  ): Promise<PromotionalBanner> => {
    requireSalonCloudinaryUrl(bannerData.imageUrl, 'Promotion image');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { count, error: countError } = await supabase
          .from('homepage_promotional_banners')
          .select('id', { count: 'exact', head: true });
        if (countError) throw new Error('Unable to verify the Promotional Banner upload limit. Please try again.');
        if ((count || 0) >= PROMOTIONAL_BANNER_LIMIT) throw new Error(PROMOTIONAL_BANNER_LIMIT_MESSAGE);
      } else if (promotionalBanners.length >= PROMOTIONAL_BANNER_LIMIT) {
        throw new Error(PROMOTIONAL_BANNER_LIMIT_MESSAGE);
      }

      const newId = createId();
      const maxOrder = promotionalBanners.reduce((acc, b) => Math.max(acc, b.order ?? 0), -1);
      const newBanner: PromotionalBanner = {
        ...bannerData,
        id: newId,
        order: maxOrder + 1,
        createdAt: new Date().toISOString(),
      };

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('homepage_promotional_banners').insert({
          id: newBanner.id,
          image_url: newBanner.imageUrl,
          title: newBanner.title,
          display_order: newBanner.order,
          is_active: newBanner.isActive,
        });

        if (error) {
          reportPersistenceError('homepage_promotional_banners.insert', error);
          throw new Error(error.message || 'Failed to save promotional banner to database.');
        }
      }

      setPromotionalBanners((prev) => [...prev, newBanner]);
      return newBanner;
    } finally {
      setIsSaving(false);
    }
  };

  const updatePromotionalBanner = async (id: string, updates: Partial<PromotionalBanner>) => {
    if (updates.imageUrl !== undefined) requireSalonCloudinaryUrl(updates.imageUrl, 'Promotion image');
    if (isSupabaseConfigured && !isUuid(id)) throw new Error('This banner is a preview, not a saved record. Reload Homepage Content and select a saved banner.');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const payload: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;
        if (updates.title !== undefined) payload.title = updates.title;
        if (updates.order !== undefined) payload.display_order = updates.order;
        if (updates.isActive !== undefined) payload.is_active = updates.isActive;

        const { error } = await supabase
          .from('homepage_promotional_banners')
          .update(payload)
          .eq('id', id).select('id').single();

        if (error) {
          reportPersistenceError('homepage_promotional_banners.update', error);
          throw new Error(error.message || 'Failed to update promotional banner in database.');
        }
      }

      setPromotionalBanners((prev) =>
        prev.map((b) => (b.id === id ? { ...b, ...updates } : b))
      );
    } finally {
      setIsSaving(false);
    }
  };

  const deletePromotionalBanner = async (id: string) => {
    if (isSupabaseConfigured && !isUuid(id)) throw new Error('Only saved banners can be deleted. Reload Homepage Content.');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('homepage_promotional_banners')
          .delete()
          .eq('id', id).select('id').single();

        if (error) {
          reportPersistenceError('homepage_promotional_banners.delete', error);
          throw new Error(error.message || 'Failed to delete promotional banner from database.');
        }
      }

      setPromotionalBanners((prev) => prev.filter((b) => b.id !== id));
    } finally {
      setIsSaving(false);
    }
  };

  const togglePromotionalBanner = async (id: string) => {
    const target = promotionalBanners.find((b) => b.id === id);
    if (!target) return;
    await updatePromotionalBanner(id, { isActive: !target.isActive });
  };

  const reorderPromotionalBanners=async(newList:PromotionalBanner[])=>{
 if(!isSupabaseConfigured||newList.some(item=>!isUuid(item.id)))throw new Error('Reload saved homepage content before reordering.');
 setIsSaving(true);try{const {data,error}=await supabase.rpc('reorder_homepage_collection',{p_kind:'promotions',p_ids:newList.map(item=>item.id)});if(error)throw new Error(error.message);if(!Array.isArray(data)||data.some((r:PromoRow)=>!isUuid(r.id)))throw new Error('Order confirmation was incomplete. Reload content.');setPromotionalBanners(data.map((r:PromoRow)=>({id:r.id,imageUrl:r.image_url,title:r.title||'',order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,updatedAt:r.updated_at})));}finally{setIsSaving(false);}
};

  // 3. Salon Spaces
  const addSalonSpace = async (
    spaceData: Omit<SalonSpace, 'id' | 'order' | 'createdAt'>
  ): Promise<SalonSpace> => {
    requireSalonCloudinaryUrl(spaceData.imageUrl, 'Salon space image');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { count, error: countError } = await supabase
          .from('homepage_salon_spaces')
          .select('id', { count: 'exact', head: true });
        if (countError) throw new Error('Unable to verify the Salon Spaces upload limit. Please try again.');
        if ((count || 0) >= SALON_SPACES_LIMIT) throw new Error(SALON_SPACES_LIMIT_MESSAGE);
      } else if (salonSpaces.length >= SALON_SPACES_LIMIT) {
        throw new Error(SALON_SPACES_LIMIT_MESSAGE);
      }

      const newId = createId();
      const maxOrder = salonSpaces.reduce((acc, s) => Math.max(acc, s.order ?? 0), -1);
      const newSpace: SalonSpace = {
        ...spaceData,
        id: newId,
        order: maxOrder + 1,
        createdAt: new Date().toISOString(),
      };

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('homepage_salon_spaces').insert({
          id: newSpace.id,
          title: newSpace.title,
          subtitle: newSpace.subtitle,
          image_url: newSpace.imageUrl,
          icon_name: newSpace.iconName,
          display_order: newSpace.order,
          is_active: newSpace.isActive,
        });

        if (error) {
          reportPersistenceError('homepage_salon_spaces.insert', error);
          throw new Error(error.message || 'Failed to save salon space to database.');
        }
      }

      setSalonSpaces((prev) => [...prev, newSpace]);
      return newSpace;
    } finally {
      setIsSaving(false);
    }
  };

  const updateSalonSpace = async (id: string, updates: Partial<SalonSpace>) => {
    if (updates.imageUrl !== undefined) requireSalonCloudinaryUrl(updates.imageUrl, 'Salon space image');
    if (isSupabaseConfigured && !isUuid(id)) throw new Error('This salon space is a preview. Reload Homepage Content and select a saved space.');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const payload: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (updates.title !== undefined) payload.title = updates.title;
        if (updates.subtitle !== undefined) payload.subtitle = updates.subtitle;
        if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;
        if (updates.iconName !== undefined) payload.icon_name = updates.iconName;
        if (updates.order !== undefined) payload.display_order = updates.order;
        if (updates.isActive !== undefined) payload.is_active = updates.isActive;

        const { error } = await supabase
          .from('homepage_salon_spaces')
          .update(payload)
          .eq('id', id).select('id').single();

        if (error) {
          reportPersistenceError('homepage_salon_spaces.update', error);
          throw new Error(error.message || 'Failed to update salon space in database.');
        }
      }

      setSalonSpaces((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
      );
    } finally {
      setIsSaving(false);
    }
  };

  const deleteSalonSpace = async (id: string) => {
    if (isSupabaseConfigured && !isUuid(id)) throw new Error('Only saved salon spaces can be deleted. Reload Homepage Content.');
    setIsSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('homepage_salon_spaces')
          .delete()
          .eq('id', id).select('id').single();

        if (error) {
          reportPersistenceError('homepage_salon_spaces.delete', error);
          throw new Error(error.message || 'Failed to delete salon space from database.');
        }
      }

      setSalonSpaces((prev) => prev.filter((s) => s.id !== id));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSalonSpace = async (id: string) => {
    const target = salonSpaces.find((s) => s.id === id);
    if (!target) return;
    await updateSalonSpace(id, { isActive: !target.isActive });
  };

  const reorderSalonSpaces=async(newList:SalonSpace[])=>{
 if(!isSupabaseConfigured||newList.some(item=>!isUuid(item.id)))throw new Error('Reload saved homepage content before reordering.');
 setIsSaving(true);try{const {data,error}=await supabase.rpc('reorder_homepage_collection',{p_kind:'spaces',p_ids:newList.map(item=>item.id)});if(error)throw new Error(error.message);if(!Array.isArray(data)||data.some((r:SpaceRow)=>!isUuid(r.id)))throw new Error('Order confirmation was incomplete. Reload content.');setSalonSpaces(data.map((r:SpaceRow)=>({id:r.id,title:r.title,subtitle:r.subtitle||'',imageUrl:r.image_url,iconName:r.icon_name||'Scissors',order:r.display_order??0,isActive:Boolean(r.is_active),createdAt:r.created_at,updatedAt:r.updated_at})));}finally{setIsSaving(false);}
};

  // ============================================================================
  // RESET ACTIONS WITH DATABASE PERSISTENCE
  // ============================================================================

  const loadSavedDefaults = async (kind: 'director' | 'promotions' | 'spaces'): Promise<unknown> => {
    const { data, error } = await supabase.from('homepage_reset_templates').select('items').eq('kind', kind).single();
    if (error || !data?.items) throw new Error(`Saved ${kind} defaults are unavailable.`);
    return data.items;
  };

  const resetDirectorToDefaults = async () => {
    const defaults = await loadSavedDefaults('director');
    if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults)) throw new Error('Saved director defaults are invalid.');
    await updateDirector(defaults as Partial<DirectorContent>);
  };

  const resetPromotionsToDefaults = async () => {
    if (!isSupabaseConfigured) throw new Error('Homepage resets require a database connection.');
    setIsSaving(true);
    try {
      const defaults = await loadSavedDefaults('promotions');
      if (!Array.isArray(defaults)) throw new Error('Saved promotional defaults are invalid.');
      const {data,error}=await supabase.rpc('reset_homepage_collection',{p_kind:'promotions',p_items:defaults});
      if(error)throw new Error(error.message);
      if(!Array.isArray(data)||data.some((row:PromoRow)=>!isUuid(row.id)))throw new Error('Reset confirmation was incomplete. Reload saved content.');
      setPromotionalBanners(data.map((row:PromoRow)=>({id:row.id,imageUrl:row.image_url,title:row.title||'',order:row.display_order??0,isActive:Boolean(row.is_active),createdAt:row.created_at,updatedAt:row.updated_at})));
    } finally {setIsSaving(false);}
  };
  const resetSpacesToDefaults = async () => {
    if (!isSupabaseConfigured) throw new Error('Homepage resets require a database connection.');
    setIsSaving(true);
    try {
      const defaults = await loadSavedDefaults('spaces');
      if (!Array.isArray(defaults)) throw new Error('Saved space defaults are invalid.');
      const {data,error}=await supabase.rpc('reset_homepage_collection',{p_kind:'spaces',p_items:defaults});
      if(error)throw new Error(error.message);
      if(!Array.isArray(data)||data.some((row:SpaceRow)=>!isUuid(row.id)))throw new Error('Reset confirmation was incomplete. Reload saved content.');
      setSalonSpaces(data.map((row:SpaceRow)=>({id:row.id,title:row.title,subtitle:row.subtitle||'',imageUrl:row.image_url,iconName:row.icon_name||'Scissors',order:row.display_order??0,isActive:Boolean(row.is_active),createdAt:row.created_at,updatedAt:row.updated_at})));
    } finally {setIsSaving(false);}
  };

  return (
    <HomepageContentContext.Provider
      value={{
        director,
        updateDirector,
        promotionalBanners,
        activePromotionalBanners,
        addPromotionalBanner,
        updatePromotionalBanner,
        deletePromotionalBanner,
        togglePromotionalBanner,
        reorderPromotionalBanners,
        salonSpaces,
        activeSalonSpaces,
        addSalonSpace,
        updateSalonSpace,
        deleteSalonSpace,
        toggleSalonSpace,
        reorderSalonSpaces,
        resetDirectorToDefaults,
        resetPromotionsToDefaults,
        resetSpacesToDefaults,
        activeShopsCount,
        isLoading,
        isSaving,
      }}
    >
      {children}
    </HomepageContentContext.Provider>
  );
};

export const useHomepageContent = () => {
  const context = useContext(HomepageContentContext);
  if (!context) {
    throw new Error('useHomepageContent must be used within a HomepageContentProvider');
  }
  return context;
};
