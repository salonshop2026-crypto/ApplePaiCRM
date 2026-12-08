import React, { useState, useEffect, type ChangeEvent } from 'react';
import {
  Image as ImageIcon,
  UserCheck,
  Film,
  Building2,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Calendar,
  Upload,
  AlertCircle,
  Check,
  X,
  Clock,
  Sparkles,
  Award,
  Star,
  ShieldCheck,
  MapPin,
  Save,
  RotateCcw,
  Scissors,
  Droplets,
  Crown,
  Heart,
  Globe,
  MessageCircle
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useHeroBanners, HeroBanner } from '@/contexts/HeroBannersContext';
import {
  useHomepageContent,
  DirectorContent,
  PromotionalBanner,
  SalonSpace,
} from '@/contexts/HomepageContentContext';
import { toast } from 'sonner';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { HomepageLocationsManagement } from '@/components/HomepageLocationsManagement';
import {
  HERO_CAROUSEL_LIMIT,
  HERO_CAROUSEL_LIMIT_MESSAGE,
  PROMOTIONAL_BANNER_LIMIT,
  PROMOTIONAL_BANNER_LIMIT_MESSAGE,
  SALON_SPACES_LIMIT,
  SALON_SPACES_LIMIT_MESSAGE,
} from '@/lib/homepageContentLimits';

// Available icons for Salon Spaces
const SPACE_ICONS = [
  { name: 'Scissors', label: 'Scissors', icon: Scissors },
  { name: 'Droplets', label: 'Droplets / Spa', icon: Droplets },
  { name: 'Crown', label: 'Crown / VIP', icon: Crown },
  { name: 'Award', label: 'Award / Honors', icon: Award },
  { name: 'Star', label: 'Star / Luxury', icon: Star },
  { name: 'Sparkles', label: 'Sparkles / Glow', icon: Sparkles },
  { name: 'MapPin', label: 'Location / Reception', icon: MapPin },
  { name: 'Heart', label: 'Care / Wellness', icon: Heart },
];

function UploadLimitNotice({ id, message }: { id: string; message: string }) {
  return (
    <div
      id={id}
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-950 dark:text-amber-100"
    >
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <p className="text-sm font-semibold leading-5">{message}</p>
    </div>
  );
}

export default function HomepageContentManagement() {
  const [activeTab, setActiveTab] = useState<'hero' | 'director' | 'promotions' | 'spaces' | 'locations'>('hero');

  // Hero Banners Context
  const {
    banners: heroBanners,
    activeBanners: activeHeroBanners,
    addBanner: addHeroBanner,
    updateBanner: updateHeroBanner,
    deleteBanner: deleteHeroBanner,
    togglePublish: togglePublishHero,
    reorderBanners: reorderHeroBanners,
    resetToDefaults: resetHeroDefaults,
  } = useHeroBanners();

  // Homepage Content Context (Director, Promotional Scrolling Banners, Salon Spaces)
  const {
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
    isSaving,
  } = useHomepageContent();

  const hasReachedHeroLimit = heroBanners.length >= HERO_CAROUSEL_LIMIT;
  const hasReachedPromoLimit = promotionalBanners.length >= PROMOTIONAL_BANNER_LIMIT;
  const hasReachedSpaceLimit = salonSpaces.length >= SALON_SPACES_LIMIT;

  // ============================================================================
  // TAB 1: HERO CAROUSEL STATE & HANDLERS
  // ============================================================================
  const [isHeroFormOpen, setIsHeroFormOpen] = useState(false);
  const [editingHeroBanner, setEditingHeroBanner] = useState<HeroBanner | null>(null);
  const [deleteHeroConfirmId, setDeleteHeroConfirmId] = useState<string | null>(null);
  const [resetHeroConfirmOpen, setResetHeroConfirmOpen] = useState(false);
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [heroDurationType, setHeroDurationType] = useState<'permanent' | 'specific_date'>('permanent');
  const [heroEndDate, setHeroEndDate] = useState('');
  const [heroIsActive, setHeroIsActive] = useState(true);
  const [isUploadingHero, setIsUploadingHero] = useState(false);

  const resetHeroForm = () => {
    setEditingHeroBanner(null);
    setHeroImageUrl('');
    setHeroDurationType('permanent');
    setHeroEndDate('');
    setHeroIsActive(true);
  };

  const handleOpenAddHero = () => {
    if (hasReachedHeroLimit) {
      toast.error(HERO_CAROUSEL_LIMIT_MESSAGE);
      return;
    }
    resetHeroForm();
    setIsHeroFormOpen(true);
  };

  const handleOpenEditHero = (b: HeroBanner) => {
    setEditingHeroBanner(b);
    setHeroImageUrl(b.src);
    setHeroDurationType(b.durationType || (b.endDate ? 'specific_date' : 'permanent'));
    setHeroEndDate(b.endDate ? b.endDate.slice(0, 16) : '');
    setHeroIsActive(b.isActive);
    setIsHeroFormOpen(true);
  };

  const handleHeroImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please choose a JPG, PNG, or WebP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5 MB');
      return;
    }

    try {
      setIsUploadingHero(true);
      const uploadedUrl = await uploadImageToCloudinary(file, 'saloniq/public/banners', 'hero_banner');
      setHeroImageUrl(uploadedUrl);
      toast.success('Hero image uploaded to Cloudinary');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Image upload failed.');
    } finally {
      setIsUploadingHero(false);
    }
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHeroBanner && hasReachedHeroLimit) {
      toast.error(HERO_CAROUSEL_LIMIT_MESSAGE);
      return;
    }
    if (!heroImageUrl.trim()) {
      toast.error('Please upload an image or provide an image URL');
      return;
    }
    if (heroDurationType === 'specific_date' && !heroEndDate) {
      toast.error('Please select an end date for the promotion');
      return;
    }

    try {
      if (editingHeroBanner) {
        await updateHeroBanner(editingHeroBanner.id, {
          src: heroImageUrl.trim(),
          durationType: heroDurationType,
          endDate: heroDurationType === 'specific_date' && heroEndDate ? new Date(heroEndDate).toISOString() : undefined,
          isActive: heroIsActive,
        });
        toast.success('Hero banner updated successfully');
      } else {
        await addHeroBanner({
          src: heroImageUrl.trim(),
          durationType: heroDurationType,
          endDate: heroDurationType === 'specific_date' && heroEndDate ? new Date(heroEndDate).toISOString() : undefined,
          isActive: heroIsActive,
        });
        toast.success('Hero banner added to carousel');
      }
      setIsHeroFormOpen(false);
      resetHeroForm();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save hero banner');
    }
  };

  const handleDeleteHero = async () => {
    if (!deleteHeroConfirmId) return;
    try {
      await deleteHeroBanner(deleteHeroConfirmId);
      toast.success('Hero banner deleted');
      setDeleteHeroConfirmId(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete hero banner');
    }
  };

  const handleMoveHero = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= heroBanners.length) return;
    const list = [...heroBanners];
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;
    try {
      await reorderHeroBanners(list);
      toast.success(`Slide moved ${direction}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to reorder hero slides');
    }
  };

  // ============================================================================
  // TAB 2: DIRECTOR / ABOUT STATE & HANDLERS
  // ============================================================================
  const [directorForm, setDirectorForm] = useState<DirectorContent>(director);
  const [isUploadingDirector, setIsUploadingDirector] = useState(false);
  const [resetDirectorConfirmOpen, setResetDirectorConfirmOpen] = useState(false);

  useEffect(() => {
    setDirectorForm(director);
  }, [director]);

  const handleDirectorImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please choose a JPG, PNG, or WebP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5 MB');
      return;
    }

    try {
      setIsUploadingDirector(true);
      const uploadedUrl = await uploadImageToCloudinary(file, 'saloniq/public/director', 'director_profile');
      setDirectorForm((prev) => ({ ...prev, photoUrl: uploadedUrl }));
      toast.success('Director portrait uploaded to Cloudinary');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Portrait upload failed.');
    } finally {
      setIsUploadingDirector(false);
    }
  };

  const handleSaveDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateDirector(directorForm);
      toast.success('Director / About details saved to database');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save director content');
    }
  };

  const handleConfirmResetDirector = async () => {
    try {
      await resetDirectorToDefaults();
      toast.success('Director content restored to defaults');
      setResetDirectorConfirmOpen(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset director content');
    }
  };

  // ============================================================================
  // TAB 3: PROMOTIONAL SCROLLING BANNER STATE & HANDLERS
  // ============================================================================
  const [isPromoFormOpen, setIsPromoFormOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<PromotionalBanner | null>(null);
  const [deletePromoConfirmId, setDeletePromoConfirmId] = useState<string | null>(null);
  const [resetPromoConfirmOpen, setResetPromoConfirmOpen] = useState(false);
  const [promoImageUrl, setPromoImageUrl] = useState('');
  const [promoTitle, setPromoTitle] = useState('');
  const [promoIsActive, setPromoIsActive] = useState(true);
  const [isUploadingPromo, setIsUploadingPromo] = useState(false);

  const resetPromoForm = () => {
    setEditingPromo(null);
    setPromoImageUrl('');
    setPromoTitle('');
    setPromoIsActive(true);
  };

  const handleOpenAddPromo = () => {
    if (hasReachedPromoLimit) {
      toast.error(PROMOTIONAL_BANNER_LIMIT_MESSAGE);
      return;
    }
    resetPromoForm();
    setIsPromoFormOpen(true);
  };

  const handleOpenEditPromo = (p: PromotionalBanner) => {
    setEditingPromo(p);
    setPromoImageUrl(p.imageUrl);
    setPromoTitle(p.title);
    setPromoIsActive(p.isActive);
    setIsPromoFormOpen(true);
  };

  const handlePromoImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please choose a JPG, PNG, or WebP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5 MB');
      return;
    }

    try {
      setIsUploadingPromo(true);
      const uploadedUrl = await uploadImageToCloudinary(file, 'saloniq/public/promotions', 'promo_banner');
      setPromoImageUrl(uploadedUrl);
      toast.success('Promotional banner uploaded to Cloudinary');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setIsUploadingPromo(false);
    }
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPromo && hasReachedPromoLimit) {
      toast.error(PROMOTIONAL_BANNER_LIMIT_MESSAGE);
      return;
    }
    if (!promoImageUrl.trim()) {
      toast.error('Please upload an image or provide an image URL');
      return;
    }

    try {
      if (editingPromo) {
        await updatePromotionalBanner(editingPromo.id, {
          imageUrl: promoImageUrl.trim(),
          title: promoTitle.trim(),
          isActive: promoIsActive,
        });
        toast.success('Promotional banner updated in database');
      } else {
        await addPromotionalBanner({
          imageUrl: promoImageUrl.trim(),
          title: promoTitle.trim(),
          isActive: promoIsActive,
        });
        toast.success('Promotional banner added to database');
      }
      setIsPromoFormOpen(false);
      resetPromoForm();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save promotional banner');
    }
  };

  const handleDeletePromo = async () => {
    if (!deletePromoConfirmId) return;
    try {
      await deletePromotionalBanner(deletePromoConfirmId);
      toast.success('Promotional banner deleted from database');
      setDeletePromoConfirmId(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete banner');
    }
  };

  const handleMovePromo = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= promotionalBanners.length) return;
    const list = [...promotionalBanners];
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;
    try {
      await reorderPromotionalBanners(list);
      toast.success(`Banner moved ${direction}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to reorder banners');
    }
  };

  // ============================================================================
  // TAB 4: SALON SPACES STATE & HANDLERS
  // ============================================================================
  const [isSpaceFormOpen, setIsSpaceFormOpen] = useState(false);
  const [editingSpace, setEditingSpace] = useState<SalonSpace | null>(null);
  const [deleteSpaceConfirmId, setDeleteSpaceConfirmId] = useState<string | null>(null);
  const [resetSpaceConfirmOpen, setResetSpaceConfirmOpen] = useState(false);
  const [spaceTitle, setSpaceTitle] = useState('');
  const [spaceSubtitle, setSpaceSubtitle] = useState('');
  const [spaceImageUrl, setSpaceImageUrl] = useState('');
  const [spaceIconName, setSpaceIconName] = useState('Scissors');
  const [spaceIsActive, setSpaceIsActive] = useState(true);
  const [isUploadingSpace, setIsUploadingSpace] = useState(false);

  const resetSpaceForm = () => {
    setEditingSpace(null);
    setSpaceTitle('');
    setSpaceSubtitle('');
    setSpaceImageUrl('');
    setSpaceIconName('Scissors');
    setSpaceIsActive(true);
  };

  const handleOpenAddSpace = () => {
    if (hasReachedSpaceLimit) {
      toast.error(SALON_SPACES_LIMIT_MESSAGE);
      return;
    }
    resetSpaceForm();
    setIsSpaceFormOpen(true);
  };

  const handleOpenEditSpace = (s: SalonSpace) => {
    setEditingSpace(s);
    setSpaceTitle(s.title);
    setSpaceSubtitle(s.subtitle);
    setSpaceImageUrl(s.imageUrl);
    setSpaceIconName(s.iconName || 'Scissors');
    setSpaceIsActive(s.isActive);
    setIsSpaceFormOpen(true);
  };

  const handleSpaceImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please choose a JPG, PNG, or WebP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5 MB');
      return;
    }

    try {
      setIsUploadingSpace(true);
      const uploadedUrl = await uploadImageToCloudinary(file, 'saloniq/public/spaces', 'salon_space');
      setSpaceImageUrl(uploadedUrl);
      toast.success('Salon space image uploaded to Cloudinary');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setIsUploadingSpace(false);
    }
  };

  const handleSaveSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpace && hasReachedSpaceLimit) {
      toast.error(SALON_SPACES_LIMIT_MESSAGE);
      return;
    }
    if (!spaceTitle.trim()) {
      toast.error('Please enter a space title');
      return;
    }
    if (!spaceImageUrl.trim()) {
      toast.error('Please upload an image or provide an image URL');
      return;
    }

    try {
      if (editingSpace) {
        await updateSalonSpace(editingSpace.id, {
          title: spaceTitle.trim(),
          subtitle: spaceSubtitle.trim(),
          imageUrl: spaceImageUrl.trim(),
          iconName: spaceIconName,
          isActive: spaceIsActive,
        });
        toast.success('Salon space updated in database');
      } else {
        await addSalonSpace({
          title: spaceTitle.trim(),
          subtitle: spaceSubtitle.trim(),
          imageUrl: spaceImageUrl.trim(),
          iconName: spaceIconName,
          isActive: spaceIsActive,
        });
        toast.success('Salon space added to database');
      }
      setIsSpaceFormOpen(false);
      resetSpaceForm();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save salon space');
    }
  };

  const handleDeleteSpace = async () => {
    if (!deleteSpaceConfirmId) return;
    try {
      await deleteSalonSpace(deleteSpaceConfirmId);
      toast.success('Salon space deleted from database');
      setDeleteSpaceConfirmId(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete space');
    }
  };

  const handleMoveSpace = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= salonSpaces.length) return;
    const list = [...salonSpaces];
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;
    try {
      await reorderSalonSpaces(list);
      toast.success(`Space moved ${direction}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to reorder spaces');
    }
  };

  return (
    <div className="min-w-0 max-w-6xl mx-auto space-y-5 sm:space-y-6 pb-28 md:pb-16 px-1 sm:px-0">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 border-b border-border/40 pb-4 sm:pb-5">
        <div className="flex items-start sm:items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0 mt-0.5 sm:mt-0">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              Homepage Content
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              Manage all hero carousel images, director bio, promotional banners, and salon spaces with real-time Cloudinary uploads.
            </p>
          </div>
        </div>

        {/* Global Action indicator */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isSaving && (
            <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-400 border-amber-500/30 animate-pulse">
              Saving to database...
            </Badge>
          )}
        </div>
      </div>

      {/* Tabs Navigation: 2 x 2 grid on mobile (< 768px), inline-flex on desktop (>= 768px) */}
      <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as typeof activeTab)} className="space-y-5 sm:space-y-6">
        <div className="w-full md:overflow-x-auto md:no-scrollbar md:-mx-2 md:px-2 lg:mx-0 lg:px-0">
          <TabsList className="grid grid-cols-2 gap-1.5 w-full h-auto p-1.5 rounded-xl bg-card/80 border border-border/60 md:inline-flex md:w-auto md:min-w-[500px] md:h-10 md:p-1 md:gap-0">
            <TabsTrigger
              value="hero"
              className="data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto"
            >
              <ImageIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Hero Carousel ({heroBanners.length})</span>
            </TabsTrigger>
            <TabsTrigger
              value="director"
              className="data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto"
            >
              <UserCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Director / About</span>
            </TabsTrigger>
            <TabsTrigger
              value="promotions"
              className="data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto"
            >
              <Film className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Promotional Banner ({promotionalBanners.length})</span>
            </TabsTrigger>
            <TabsTrigger
              value="spaces"
              className="data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto"
            >
              <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Salon Spaces ({salonSpaces.length})</span>
            </TabsTrigger>
            <TabsTrigger
              value="locations"
              className="data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 w-full h-11 px-2 py-1.5 rounded-lg text-center leading-tight transition-all md:flex-initial md:h-8 md:text-xs md:w-auto"
            >
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Locations & Branches</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ==================================================================== */}
        {/* TAB 1: HERO CAROUSEL                                                 */}
        {/* ==================================================================== */}
        <TabsContent value="hero" className="space-y-6 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Hero Promotional Carousel</h2>
              <p className="text-xs text-muted-foreground">
                Images shown in the main fullscreen header carousel of the public website.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                onClick={() => setResetHeroConfirmOpen(true)}
                variant="outline"
                size="sm"
                className="text-xs text-muted-foreground flex-1 sm:flex-initial h-9 sm:h-8"
              >
                Reset Defaults
              </Button>
              <Button
                onClick={handleOpenAddHero}
                disabled={hasReachedHeroLimit}
                aria-describedby={hasReachedHeroLimit ? 'hero-carousel-limit-notice' : undefined}
                title={hasReachedHeroLimit ? HERO_CAROUSEL_LIMIT_MESSAGE : undefined}
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex-1 sm:flex-initial h-9 sm:h-8"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Hero Image
              </Button>
            </div>
          </div>

          {hasReachedHeroLimit && (
            <UploadLimitNotice id="hero-carousel-limit-notice" message={HERO_CAROUSEL_LIMIT_MESSAGE} />
          )}

          {/* Stats Summary: 2-col on mobile with Card 3 spanning, 3-col on desktop */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
            <div>
              <Card className="h-full bg-card/60 border-border/60">
                <CardContent className="p-3 sm:p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">Total Carousel Slides</p>
                    <h3 className="text-lg sm:text-xl font-bold text-foreground mt-0.5">{heroBanners.length}</h3>
                  </div>
                  <ImageIcon className="h-4 w-4 sm:h-5 sm:w-5 text-amber-400 shrink-0" />
                </CardContent>
              </Card>
            </div>
            <div>
              <Card className="h-full bg-card/60 border-border/60">
                <CardContent className="p-3 sm:p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">Live on Public Site</p>
                    <h3 className="text-lg sm:text-xl font-bold text-emerald-500 mt-0.5">{activeHeroBanners.length}</h3>
                  </div>
                  <Check className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-500 shrink-0" />
                </CardContent>
              </Card>
            </div>
            <div className="col-span-2 md:col-span-1">
              <Card className="h-full bg-card/60 border-border/60">
                <CardContent className="p-3 sm:p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">Expiring / Scheduled</p>
                    <h3 className="text-lg sm:text-xl font-bold text-amber-500 mt-0.5">
                      {heroBanners.filter((b) => b.durationType === 'specific_date' && b.endDate).length}
                    </h3>
                  </div>
                  <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-amber-500 shrink-0" />
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Hero Banners List */}
          <div className="space-y-3">
            {heroBanners.length === 0 ? (
              <Card className="p-8 text-center bg-card/40 border-dashed border-border/80">
                <ImageIcon className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-40" />
                <h3 className="text-sm font-semibold text-foreground">No hero images configured</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Add a promotional image to display in the public homepage carousel.
                </p>
                <Button onClick={handleOpenAddHero} size="sm" className="mt-4 bg-amber-500 text-slate-950 font-bold">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Image
                </Button>
              </Card>
            ) : (
              heroBanners.map((banner, index) => {
                const now = Date.now();
                const isExpired =
                  banner.durationType === 'specific_date' && banner.endDate && new Date(banner.endDate).getTime() < now;

                return (
                  <Card
                    key={banner.id}
                    className="overflow-hidden bg-card/80 border-border/70 hover:border-amber-500/40 transition-all shadow-xs"
                  >
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between p-3 sm:p-4 gap-3 md:gap-4">
                      {/* Left: Reorder + Thumbnail + Duration Status */}
                      <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                        {/* Reorder Buttons */}
                        <div className="flex flex-col gap-0.5 shrink-0 pt-0.5 sm:pt-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                            disabled={index === 0}
                            onClick={() => handleMoveHero(index, 'up')}
                            title="Move Up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <span className="text-[10px] text-center font-bold text-muted-foreground">#{index + 1}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                            disabled={index === heroBanners.length - 1}
                            onClick={() => handleMoveHero(index, 'down')}
                            title="Move Down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        {/* Thumbnail */}
                        <div className="relative w-28 sm:w-36 md:w-44 aspect-[16/9] rounded-lg overflow-hidden bg-stone-900 border border-border/80 shrink-0">
                          <img src={banner.src} alt="Hero Banner" className="w-full h-full object-cover" />
                        </div>

                        {/* Duration Info */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap mb-1">
                            {banner.durationType === 'permanent' || !banner.endDate ? (
                              <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30 font-semibold px-1.5 py-0">
                                Permanent
                              </Badge>
                            ) : isExpired ? (
                              <Badge variant="outline" className="text-[10px] bg-rose-500/10 text-rose-400 border-rose-500/30 font-semibold px-1.5 py-0">
                                Expired
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-400 border-amber-500/30 font-semibold px-1.5 py-0">
                                Until {new Date(banner.endDate).toLocaleDateString()}
                              </Badge>
                            )}

                            {banner.isActive ? (
                              <span className="text-[10px] sm:text-[11px] font-medium text-emerald-400 flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Published
                              </span>
                            ) : (
                              <span className="text-[10px] sm:text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full bg-stone-500" /> Hidden
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] sm:text-xs text-muted-foreground line-clamp-2">
                            {banner.durationType === 'permanent'
                              ? 'Visible until manually disabled'
                              : banner.endDate
                              ? `Auto-expires: ${new Date(banner.endDate).toLocaleString()}`
                              : 'Permanent duration'}
                          </p>
                        </div>
                      </div>

                      {/* Right / Bottom Actions */}
                      <div className="flex items-center justify-between md:justify-end gap-2 shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-border/40 w-full md:w-auto">
                        <div className="flex items-center gap-2">
                          <Switch
                            id={`hero-switch-${banner.id}`}
                            checked={banner.isActive}
                            onCheckedChange={() => { void togglePublishHero(banner.id).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Banner update failed.')); }}
                            aria-label="Toggle active status"
                          />
                          <span className="text-xs text-muted-foreground md:hidden font-medium">
                            {banner.isActive ? 'Active' : 'Hidden'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditHero(banner)}
                            className="text-xs h-8 px-2.5"
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Replace
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteHeroConfirmId(banner.id)}
                            className="text-xs h-8 px-2 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Delete Hero Banner"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 2: DIRECTOR / ABOUT                                              */}
        {/* ==================================================================== */}
        <TabsContent value="director" className="space-y-6 mt-0">
          <form onSubmit={handleSaveDirector} className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/40 pb-4">
              <div>
                <h2 className="text-base font-bold text-foreground">Director / Founder Information</h2>
                <p className="text-xs text-muted-foreground">
                  Update the founder profile portrait, credentials, biography quote, social links, and metric cards.
                </p>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSaving || isUploadingDirector}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex-1 sm:flex-initial h-9 sm:h-8"
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Left Column: Portrait & Basic Credentials */}
              <div className="xl:col-span-5 space-y-4">
                <Card className="bg-card/70 border-border/70 p-4 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Portrait & Header
                  </h3>

                  {/* Photo Preview & Upload */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                    <div className="relative shrink-0 self-center sm:self-auto">
                      <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-[#D4A33B] via-[#F8E7BE] to-[#B8872B] shadow-md overflow-hidden flex items-center justify-center">
                        <img
                          src={directorForm.photoUrl}
                          alt={directorForm.directorName}
                          className="h-full w-full rounded-full object-cover scale-[1.06]"
                        />
                      </div>
                    </div>
                    <div className="flex-1 space-y-2 text-center sm:text-left">
                      <Label className="text-xs font-semibold">Director Portrait</Label>
                      <div>
                        <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-medium cursor-pointer transition-colors w-full sm:w-auto">
                          <Upload className="h-3.5 w-3.5" />
                          {isUploadingDirector ? 'Uploading to Cloudinary...' : 'Upload New Photo'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleDirectorImageFileChange}
                            disabled={isUploadingDirector}
                          />
                        </label>
                      </div>
                      <p className="text-[10px] text-muted-foreground">Max 5MB. Cloudinary folder: saloniq/public/director</p>
                      <ImageUploadHint kind="profile" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Section Badge Tag</Label>
                    <Input
                      value={directorForm.tag}
                      onChange={(e) => setDirectorForm({ ...directorForm, tag: e.target.value })}
                      placeholder="e.g. FOUNDER & DIRECTOR"
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Director Name *</Label>
                    <Input
                      value={directorForm.directorName}
                      onChange={(e) => setDirectorForm({ ...directorForm, directorName: e.target.value })}
                      placeholder="e.g. Salon Director"
                      required
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Designation / Role *</Label>
                    <Input
                      value={directorForm.designation}
                      onChange={(e) => setDirectorForm({ ...directorForm, designation: e.target.value })}
                      placeholder="e.g. Salon Director & Creative Hair Specialist"
                      required
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Experience Tagline</Label>
                    <Input
                      value={directorForm.experienceLabel}
                      onChange={(e) => setDirectorForm({ ...directorForm, experienceLabel: e.target.value })}
                      placeholder="e.g. 8+ Years of Artistry"
                      className="text-xs h-8.5"
                    />
                  </div>
                </Card>

                {/* Social Media Links */}
                <Card className="bg-card/70 border-border/70 p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Connect With Director Links
                  </h3>

                  <div className="space-y-1.5">
                    <Label className="text-xs flex items-center gap-1.5">
                      <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" /> WhatsApp URL
                    </Label>
                    <Input
                      value={directorForm.whatsappUrl}
                      onChange={(e) => setDirectorForm({ ...directorForm, whatsappUrl: e.target.value })}
                      placeholder="https://wa.me/<country-code-and-number>"
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-sm bg-gradient-to-tr from-amber-500 to-rose-500 inline-block" /> Instagram URL
                    </Label>
                    <Input
                      value={directorForm.instagramUrl}
                      onChange={(e) => setDirectorForm({ ...directorForm, instagramUrl: e.target.value })}
                      placeholder="https://www.instagram.com/..."
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-full bg-[#1877F2] inline-block" /> Facebook URL
                    </Label>
                    <Input
                      value={directorForm.facebookUrl}
                      onChange={(e) => setDirectorForm({ ...directorForm, facebookUrl: e.target.value })}
                      placeholder="https://www.facebook.com/..."
                      className="text-xs h-8.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-sm bg-[#FF0000] inline-block" /> YouTube URL
                    </Label>
                    <Input
                      value={directorForm.youtubeUrl}
                      onChange={(e) => setDirectorForm({ ...directorForm, youtubeUrl: e.target.value })}
                      placeholder="https://youtube.com/@..."
                      className="text-xs h-8.5"
                    />
                  </div>
                </Card>
              </div>

              {/* Right Column: Bio Quote & 4 Metric Cards */}
              <div className="xl:col-span-7 space-y-4">
                <Card className="bg-card/70 border-border/70 p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Biography Quote / Narrative
                  </h3>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Introductory Bio Narrative *</Label>
                    <Textarea
                      rows={5}
                      value={directorForm.bio}
                      onChange={(e) => setDirectorForm({ ...directorForm, bio: e.target.value })}
                      placeholder="Write the director's philosophy and vision..."
                      required
                      className="text-xs leading-relaxed"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Appears under the director title on the public homepage.
                    </p>
                  </div>
                </Card>

                {/* 4 Metric Highlight Cards */}
                <Card className="bg-card/70 border-border/70 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                      Metric Highlight Cards
                    </h3>
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      Database shops count: {activeShopsCount}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Metric 1: Experience */}
                    <div className="p-3 rounded-xl border border-border/60 bg-muted/20 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Calendar className="h-4 w-4 text-amber-500" />
                        Card 1: Experience
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Value</Label>
                          <Input
                            value={directorForm.statExperienceValue}
                            onChange={(e) => setDirectorForm({ ...directorForm, statExperienceValue: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Label</Label>
                          <Input
                            value={directorForm.statExperienceLabel}
                            onChange={(e) => setDirectorForm({ ...directorForm, statExperienceLabel: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Metric 2: Rating */}
                    <div className="p-3 rounded-xl border border-border/60 bg-muted/20 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                        Card 2: Rating
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Rating (e.g. 4.9)</Label>
                          <Input
                            value={directorForm.statRatingValue}
                            onChange={(e) => setDirectorForm({ ...directorForm, statRatingValue: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Label</Label>
                          <Input
                            value={directorForm.statRatingLabel}
                            onChange={(e) => setDirectorForm({ ...directorForm, statRatingLabel: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Metric 3: Locations */}
                    <div className="p-3 rounded-xl border border-border/60 bg-muted/20 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <MapPin className="h-4 w-4 text-amber-500" />
                        Card 3: Locations
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Count or text</Label>
                          <Input
                            value={directorForm.statLocationsValue}
                            onChange={(e) => setDirectorForm({ ...directorForm, statLocationsValue: e.target.value })}
                            placeholder={String(activeShopsCount)}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Label</Label>
                          <Input
                            value={directorForm.statLocationsLabel}
                            onChange={(e) => setDirectorForm({ ...directorForm, statLocationsLabel: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        Leave blank to dynamically display the number of active branches from the shops table ({activeShopsCount}).
                      </p>
                    </div>

                    {/* Metric 4: Certified */}
                    <div className="p-3 rounded-xl border border-border/60 bg-muted/20 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <ShieldCheck className="h-4 w-4 text-amber-500" />
                        Card 4: Certification
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Value (e.g. 100%)</Label>
                          <Input
                            value={directorForm.statCertifiedValue}
                            onChange={(e) => setDirectorForm({ ...directorForm, statCertifiedValue: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">Label</Label>
                          <Input
                            value={directorForm.statCertifiedLabel}
                            onChange={(e) => setDirectorForm({ ...directorForm, statCertifiedLabel: e.target.value })}
                            className="text-xs h-8 mt-1"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </form>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 3: PROMOTIONAL BANNER                                            */}
        {/* ==================================================================== */}
        <TabsContent value="promotions" className="space-y-6 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Promotional Scrolling Banner (Train Marquee)</h2>
              <p className="text-xs text-muted-foreground">
                Panoramic showcase carriages that scroll smoothly in an infinite loop below the Founder section.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                onClick={() => setResetPromoConfirmOpen(true)}
                variant="outline"
                size="sm"
                className="text-xs text-muted-foreground flex-1 sm:flex-initial h-9 sm:h-8"
              >
                Reset Defaults
              </Button>
              <Button
                onClick={handleOpenAddPromo}
                disabled={isSaving || hasReachedPromoLimit}
                aria-describedby={hasReachedPromoLimit ? 'promotional-banner-limit-notice' : undefined}
                title={hasReachedPromoLimit ? PROMOTIONAL_BANNER_LIMIT_MESSAGE : undefined}
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex-1 sm:flex-initial h-9 sm:h-8"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Promotional Banner
              </Button>
            </div>
          </div>

          {hasReachedPromoLimit && (
            <UploadLimitNotice id="promotional-banner-limit-notice" message={PROMOTIONAL_BANNER_LIMIT_MESSAGE} />
          )}

          {/* Promotional Banners List */}
          <div className="space-y-3">
            {promotionalBanners.length === 0 ? (
              <Card className="p-8 text-center bg-card/40 border-dashed border-border/80">
                <Film className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-40" />
                <h3 className="text-sm font-semibold text-foreground">No promotional banners configured</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Add panoramic images to show in the infinite marquee loop.
                </p>
                <Button onClick={handleOpenAddPromo} size="sm" className="mt-4 bg-amber-500 text-slate-950 font-bold">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Banner
                </Button>
              </Card>
            ) : (
              promotionalBanners.map((banner, index) => (
                <Card
                  key={banner.id}
                  className="overflow-hidden bg-card/80 border-border/70 hover:border-amber-500/40 transition-all shadow-xs"
                >
                  <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between p-3 sm:p-4 gap-3 md:gap-4">
                    <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                      {/* Reorder Buttons */}
                      <div className="flex flex-col gap-0.5 shrink-0 pt-0.5 sm:pt-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                          disabled={index === 0}
                          onClick={() => handleMovePromo(index, 'up')}
                          title="Move Up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <span className="text-[10px] text-center font-bold text-muted-foreground">#{index + 1}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                          disabled={index === promotionalBanners.length - 1}
                          onClick={() => handleMovePromo(index, 'down')}
                          title="Move Down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      {/* Wide Thumbnail */}
                      <div className="relative w-32 sm:w-44 md:w-56 aspect-[932/499] rounded-lg overflow-hidden bg-stone-900 border border-border/80 shrink-0">
                        <img src={banner.imageUrl} alt={banner.title} className="w-full h-full object-cover" />
                      </div>

                      {/* Details */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 mb-1 flex-wrap">
                          {banner.isActive ? (
                            <span className="text-[10px] sm:text-[11px] font-medium text-emerald-400 flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Active in Marquee
                            </span>
                          ) : (
                            <span className="text-[10px] sm:text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-stone-500" /> Hidden
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs sm:text-sm font-semibold text-foreground truncate">
                          {banner.title || 'Untitled Banner'}
                        </h4>
                        <p className="text-[10px] sm:text-[11px] text-muted-foreground truncate max-w-md mt-0.5">
                          {banner.imageUrl}
                        </p>
                      </div>
                    </div>

                    {/* Right / Bottom Actions */}
                    <div className="flex items-center justify-between md:justify-end gap-2 shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-border/40 w-full md:w-auto">
                      <div className="flex items-center gap-2">
                        <Switch
                          id={`promo-switch-${banner.id}`}
                          checked={banner.isActive}
                          onCheckedChange={() => { void togglePromotionalBanner(banner.id).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Failed to update banner')); }}
                          aria-label="Toggle active status"
                        />
                        <span className="text-xs text-muted-foreground md:hidden font-medium">
                          {banner.isActive ? 'Active' : 'Hidden'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEditPromo(banner)}
                          className="text-xs h-8 px-2.5"
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1" /> Replace
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeletePromoConfirmId(banner.id)}
                          className="text-xs h-8 px-2 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10"
                          title="Delete Banner"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 4: SALON SPACES                                                  */}
        {/* ==================================================================== */}
        <TabsContent value="spaces" className="space-y-6 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">Our Salon Spaces Collection</h2>
              <p className="text-xs text-muted-foreground">
                Manage the salon zones, lounges, and facilities showcased on the public homepage.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                onClick={() => setResetSpaceConfirmOpen(true)}
                variant="outline"
                size="sm"
                className="text-xs text-muted-foreground flex-1 sm:flex-initial h-9 sm:h-8"
              >
                Reset Defaults
              </Button>
              <Button
                onClick={handleOpenAddSpace}
                disabled={isSaving || hasReachedSpaceLimit}
                aria-describedby={hasReachedSpaceLimit ? 'salon-spaces-limit-notice' : undefined}
                title={hasReachedSpaceLimit ? SALON_SPACES_LIMIT_MESSAGE : undefined}
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex-1 sm:flex-initial h-9 sm:h-8"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Salon Space
              </Button>
            </div>
          </div>

          {hasReachedSpaceLimit && (
            <UploadLimitNotice id="salon-spaces-limit-notice" message={SALON_SPACES_LIMIT_MESSAGE} />
          )}

          {/* Salon Spaces List */}
          <div className="space-y-3">
            {salonSpaces.length === 0 ? (
              <Card className="p-8 text-center bg-card/40 border-dashed border-border/80">
                <Building2 className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-40" />
                <h3 className="text-sm font-semibold text-foreground">No salon spaces configured</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Add salon lounges and styling areas to present to clients.
                </p>
                <Button onClick={handleOpenAddSpace} size="sm" className="mt-4 bg-amber-500 text-slate-950 font-bold">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Space
                </Button>
              </Card>
            ) : (
              salonSpaces.map((space, index) => {
                const IconComponent =
                  SPACE_ICONS.find((item) => item.name === space.iconName)?.icon || Scissors;

                return (
                  <Card
                    key={space.id}
                    className="overflow-hidden bg-card/80 border-border/70 hover:border-amber-500/40 transition-all shadow-xs"
                  >
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between p-3 sm:p-4 gap-3 md:gap-4">
                      <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                        {/* Reorder Buttons */}
                        <div className="flex flex-col gap-0.5 shrink-0 pt-0.5 sm:pt-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                            disabled={index === 0}
                            onClick={() => handleMoveSpace(index, 'up')}
                            title="Move Up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <span className="text-[10px] text-center font-bold text-muted-foreground">#{index + 1}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-amber-400 disabled:opacity-30"
                            disabled={index === salonSpaces.length - 1}
                            onClick={() => handleMoveSpace(index, 'down')}
                            title="Move Down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        {/* Thumbnail */}
                        <div className="relative w-28 sm:w-36 md:w-44 aspect-[16/10] rounded-lg overflow-hidden bg-stone-900 border border-border/80 shrink-0">
                          <img src={space.imageUrl} alt={space.title} className="w-full h-full object-cover" />
                        </div>

                        {/* Details */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 mb-1 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded-md border border-amber-500/20">
                              <IconComponent className="h-3 w-3" />
                              {space.iconName}
                            </span>
                            {space.isActive ? (
                              <span className="text-[10px] sm:text-[11px] font-medium text-emerald-400 flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Published
                              </span>
                            ) : (
                              <span className="text-[10px] sm:text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full bg-stone-500" /> Hidden
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs sm:text-sm font-semibold text-foreground truncate">{space.title}</h4>
                          <p className="text-[11px] text-muted-foreground line-clamp-1 max-w-lg mt-0.5">
                            {space.subtitle || 'No description entered'}
                          </p>
                        </div>
                      </div>

                      {/* Right / Bottom Actions */}
                      <div className="flex items-center justify-between md:justify-end gap-2 shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-border/40 w-full md:w-auto">
                        <div className="flex items-center gap-2">
                          <Switch
                            id={`space-switch-${space.id}`}
                            checked={space.isActive}
                            onCheckedChange={() => { void toggleSalonSpace(space.id).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Failed to update salon space')); }}
                            aria-label="Toggle active status"
                          />
                          <span className="text-xs text-muted-foreground md:hidden font-medium">
                            {space.isActive ? 'Active' : 'Hidden'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditSpace(space)}
                            className="text-xs h-8 px-2.5"
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteSpaceConfirmId(space.id)}
                            className="text-xs h-8 px-2 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Delete Salon Space"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        <TabsContent value="locations" className="space-y-6 mt-0">
          <HomepageLocationsManagement />
        </TabsContent>
      </Tabs>

      {/* ==================================================================== */}
      {/* MODAL: HERO BANNER ADD / EDIT                                        */}
      {/* ==================================================================== */}
      <Dialog open={isHeroFormOpen} onOpenChange={setIsHeroFormOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg bg-card border-border p-4 sm:p-5 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              {editingHeroBanner ? 'Replace Hero Carousel Image' : 'Upload Hero Carousel Image'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Main fullscreen header carousel image for the public homepage.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveHero} className="space-y-4 mt-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Hero Image *</Label>
                <label className="text-xs text-amber-500 hover:text-amber-400 font-medium cursor-pointer inline-flex items-center gap-1">
                  <Upload className="h-3 w-3" />
                  {isUploadingHero ? 'Uploading to Cloudinary...' : 'Upload File'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleHeroImageFileChange}
                    disabled={isUploadingHero}
                  />
                </label>
              </div>
              <ImageUploadHint kind="hero" />

              <Input
                placeholder="Paste Cloudinary URL or click Upload File"
                value={heroImageUrl}
                onChange={(e) => setHeroImageUrl(e.target.value)}
                className="text-xs h-9"
                required
              />

              {heroImageUrl ? (
                <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden bg-black/40 border border-border/80">
                  <img src={heroImageUrl} alt="Preview" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-full aspect-[16/9] rounded-xl border border-dashed border-border/80 flex flex-col items-center justify-center text-muted-foreground p-4 bg-muted/20">
                  <ImageIcon className="h-8 w-8 mb-1 opacity-50" />
                  <p className="text-xs">No image selected</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Recommended 16:9 or 21:9 ratio (Max 5MB)</p>
                </div>
              )}
            </div>

            {/* Duration Type */}
            <div className="space-y-2 pt-2 border-t border-border/50">
              <Label className="text-xs font-semibold">Display Duration</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHeroDurationType('permanent')}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left transition-all ${
                    heroDurationType === 'permanent'
                      ? 'border-amber-500 bg-amber-500/10 text-foreground font-bold shadow-xs'
                      : 'border-border/60 hover:border-border text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span>Permanent</span>
                    {heroDurationType === 'permanent' && <Check className="h-3 w-3 text-amber-500" />}
                  </div>
                  <p className="text-[10px] text-muted-foreground font-normal">Show until manually disabled</p>
                </button>

                <button
                  type="button"
                  onClick={() => setHeroDurationType('specific_date')}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left transition-all ${
                    heroDurationType === 'specific_date'
                      ? 'border-amber-500 bg-amber-500/10 text-foreground font-bold shadow-xs'
                      : 'border-border/60 hover:border-border text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span>Specific Date</span>
                    {heroDurationType === 'specific_date' && <Calendar className="h-3 w-3 text-amber-500" />}
                  </div>
                  <p className="text-[10px] text-muted-foreground font-normal">Auto-hide after end date</p>
                </button>
              </div>

              {heroDurationType === 'specific_date' && (
                <div className="space-y-1 mt-2 p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20">
                  <Label className="text-[11px] font-semibold text-amber-500">End Date & Time *</Label>
                  <Input
                    type="datetime-local"
                    value={heroEndDate}
                    onChange={(e) => setHeroEndDate(e.target.value)}
                    className="text-xs h-8.5 bg-card"
                    required
                  />
                </div>
              )}
            </div>

            {/* Publish Immediately Toggle */}
            <div className="flex items-center justify-between pt-2 border-t border-border/50">
              <Label htmlFor="hero-active-switch" className="text-xs font-medium cursor-pointer">
                {heroIsActive ? 'Published to homepage immediately' : 'Save as Hidden'}
              </Label>
              <Switch id="hero-active-switch" checked={heroIsActive} onCheckedChange={setHeroIsActive} />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsHeroFormOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isUploadingHero}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {editingHeroBanner ? 'Update Image' : 'Save Image'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* MODAL: PROMOTIONAL BANNER ADD / EDIT                                 */}
      {/* ==================================================================== */}
      <Dialog open={isPromoFormOpen} onOpenChange={setIsPromoFormOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg bg-card border-border p-4 sm:p-5 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Film className="h-4 w-4 text-amber-500" />
              {editingPromo ? 'Replace Promotional Banner' : 'Upload Promotional Banner'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Panoramic carriage image for the infinite marquee below the Founder section.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSavePromo} className="space-y-4 mt-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Banner Image *</Label>
                <label className="text-xs text-amber-500 hover:text-amber-400 font-medium cursor-pointer inline-flex items-center gap-1">
                  <Upload className="h-3 w-3" />
                  {isUploadingPromo ? 'Uploading to Cloudinary...' : 'Upload File'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePromoImageFileChange}
                    disabled={isUploadingPromo}
                  />
                </label>
              </div>
              <ImageUploadHint kind="promotion" />

              <Input
                placeholder="Paste Cloudinary URL or click Upload File"
                value={promoImageUrl}
                onChange={(e) => setPromoImageUrl(e.target.value)}
                className="text-xs h-9"
                required
              />

              {promoImageUrl ? (
                <div className="relative w-full aspect-[932/499] rounded-xl overflow-hidden bg-black/40 border border-border/80">
                  <img src={promoImageUrl} alt="Preview" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-full aspect-[932/499] rounded-xl border border-dashed border-border/80 flex flex-col items-center justify-center text-muted-foreground p-4 bg-muted/20">
                  <Film className="h-8 w-8 mb-1 opacity-50" />
                  <p className="text-xs">No banner selected</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Recommended 16:9 or 2:1 panoramic ratio</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Banner Title / Alt Description</Label>
              <Input
                value={promoTitle}
                onChange={(e) => setPromoTitle(e.target.value)}
                placeholder="e.g. ApplePai Team - Teamwork is the Key to Success"
                className="text-xs h-8.5"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border/50">
              <Label htmlFor="promo-active-switch" className="text-xs font-medium cursor-pointer">
                {promoIsActive ? 'Published to Marquee immediately' : 'Save as Hidden'}
              </Label>
              <Switch id="promo-active-switch" checked={promoIsActive} onCheckedChange={setPromoIsActive} />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsPromoFormOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isUploadingPromo}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {editingPromo ? 'Update Banner' : 'Save Banner'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* MODAL: SALON SPACE ADD / EDIT                                        */}
      {/* ==================================================================== */}
      <Dialog open={isSpaceFormOpen} onOpenChange={setIsSpaceFormOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg bg-card border-border p-4 sm:p-5 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Building2 className="h-4 w-4 text-amber-500" />
              {editingSpace ? 'Edit Salon Space' : 'Add Salon Space'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Lounge or grooming arena displayed in the Our Salon Spaces section.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSpace} className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Space Title *</Label>
              <Input
                value={spaceTitle}
                onChange={(e) => setSpaceTitle(e.target.value)}
                placeholder="e.g. Styling Arena, Executive Floor"
                required
                className="text-xs h-8.5"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Subtitle Description</Label>
              <Input
                value={spaceSubtitle}
                onChange={(e) => setSpaceSubtitle(e.target.value)}
                placeholder="e.g. Ergonomic hydraulic chairs, ambient vanity mirrors..."
                className="text-xs h-8.5"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Icon Representation</Label>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {SPACE_ICONS.map((item) => {
                  const ItemIcon = item.icon;
                  const isSelected = spaceIconName === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => setSpaceIconName(item.name)}
                      className={`p-2 rounded-lg border text-xs flex flex-col items-center gap-1 transition-all ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold'
                          : 'border-border/60 hover:border-border text-muted-foreground'
                      }`}
                    >
                      <ItemIcon className="h-4 w-4" />
                      <span className="text-[10px] truncate max-w-full">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/50">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Space Photo *</Label>
                <label className="text-xs text-amber-500 hover:text-amber-400 font-medium cursor-pointer inline-flex items-center gap-1">
                  <Upload className="h-3 w-3" />
                  {isUploadingSpace ? 'Uploading to Cloudinary...' : 'Upload File'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleSpaceImageFileChange}
                    disabled={isUploadingSpace}
                  />
                </label>
              </div>
              <ImageUploadHint kind="space" />

              <Input
                placeholder="Paste Cloudinary URL or click Upload File"
                value={spaceImageUrl}
                onChange={(e) => setSpaceImageUrl(e.target.value)}
                className="text-xs h-9"
                required
              />

              {spaceImageUrl ? (
                <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-black/40 border border-border/80">
                  <img src={spaceImageUrl} alt="Preview" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-full aspect-[16/10] rounded-xl border border-dashed border-border/80 flex flex-col items-center justify-center text-muted-foreground p-4 bg-muted/20">
                  <Building2 className="h-8 w-8 mb-1 opacity-50" />
                  <p className="text-xs">No space image selected</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Recommended 16:10 ratio</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border/50">
              <Label htmlFor="space-active-switch" className="text-xs font-medium cursor-pointer">
                {spaceIsActive ? 'Published to homepage immediately' : 'Save as Hidden'}
              </Label>
              <Switch id="space-active-switch" checked={spaceIsActive} onCheckedChange={setSpaceIsActive} />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsSpaceFormOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isUploadingSpace}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {editingSpace ? 'Update Space' : 'Save Space'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* DELETE DIALOGS (With explicit confirmation)                         */}
      {/* ==================================================================== */}
      {/* Delete Hero Dialog */}
      <Dialog open={Boolean(deleteHeroConfirmId)} onOpenChange={() => setDeleteHeroConfirmId(null)}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-rose-500">
              <AlertCircle className="h-4 w-4" /> Delete Hero Image?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This image will immediately be removed from the public carousel in the database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setDeleteHeroConfirmId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteHero} className="bg-rose-600 font-bold">
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Promo Dialog */}
      <Dialog open={Boolean(deletePromoConfirmId)} onOpenChange={() => setDeletePromoConfirmId(null)}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-rose-500">
              <AlertCircle className="h-4 w-4" /> Delete Promotional Banner?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This banner carriage will immediately be removed from the marquee in the database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setDeletePromoConfirmId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeletePromo} className="bg-rose-600 font-bold">
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Space Dialog */}
      <Dialog open={Boolean(deleteSpaceConfirmId)} onOpenChange={() => setDeleteSpaceConfirmId(null)}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-rose-500">
              <AlertCircle className="h-4 w-4" /> Delete Salon Space?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This space entry will immediately be removed from the public website in the database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setDeleteSpaceConfirmId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteSpace} className="bg-rose-600 font-bold">
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* RESET TO DEFAULTS CONFIRMATION DIALOGS                              */}
      {/* ==================================================================== */}
      <Dialog open={resetHeroConfirmOpen} onOpenChange={setResetHeroConfirmOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-amber-500">
              <AlertCircle className="h-4 w-4" /> Reset Hero Banners to Defaults?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This will restore the 3 original verified salon banners in the carousel.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setResetHeroConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => { try { await resetHeroDefaults(); setResetHeroConfirmOpen(false); toast.success('Hero carousel restored to saved defaults'); } catch(error) { toast.error(error instanceof Error ? error.message : 'Reset failed.'); } }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              Confirm Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetDirectorConfirmOpen} onOpenChange={setResetDirectorConfirmOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-amber-500">
              <AlertCircle className="h-4 w-4" /> Reset Director Details to Defaults?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This will overwrite director portrait, credentials, and quote in the database with the verified default settings.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setResetDirectorConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmResetDirector}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              Confirm Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetPromoConfirmOpen} onOpenChange={setResetPromoConfirmOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-amber-500">
              <AlertCircle className="h-4 w-4" /> Reset Promotional Banners?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This will re-seed the 3 default panoramic marquee banners in the database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setResetPromoConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await resetPromotionsToDefaults();
                setResetPromoConfirmOpen(false);
                toast.success('Promotional banners restored to defaults');
              }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              Confirm Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetSpaceConfirmOpen} onOpenChange={setResetSpaceConfirmOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-amber-500">
              <AlertCircle className="h-4 w-4" /> Reset Salon Spaces?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This will restore the 4 default signature salon spaces in the database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setResetSpaceConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await resetSpacesToDefaults();
                setResetSpaceConfirmOpen(false);
                toast.success('Salon spaces restored to defaults');
              }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              Confirm Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
