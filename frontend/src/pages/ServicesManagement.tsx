import React, { useState, useMemo } from 'react';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import {
  Scissors,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  Sparkles,
  Crown,
  Clock,
  IndianRupee,
  Eye,
  EyeOff,
  Flame,
  Smile,
  Loader2,
  ArrowUpDown
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useServices, SalonService, SALON_CATEGORIES, serviceImageForGender } from '@/contexts/ServicesContext';
import { toast } from 'sonner';

export default function ServicesManagement() {
  const {
    services,
    isLoading,
    addService,
    updateService,
    deleteService,
    toggleServiceStatus,
    uploadServiceImage,
  } = useServices();

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [featuredFilter, setFeaturedFilter] = useState('All');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<SalonService | null>(null);
  const [selectedServiceForDetail, setSelectedServiceForDetail] = useState<SalonService | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Form Fields State
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<string>('Hair Cut');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [formPrice, setFormPrice] = useState<number | string>(500);
  const [formPriceMax, setFormPriceMax] = useState<number | string>('');
  const [formPriceType, setFormPriceType] = useState<'fixed' | 'range' | 'starting' | 'tiered'>('fixed');
  const [formPriceNotes, setFormPriceNotes] = useState('');
  const [formDuration, setFormDuration] = useState<number | string>(30);
  const [formGender, setFormGender] = useState<'Women' | 'Men' | ''>('');
  const [formIsFeatured, setFormIsFeatured] = useState(false);
  const [formDisplayOrder, setFormDisplayOrder] = useState<number | string>(0);
  const [formBadge, setFormBadge] = useState<string>('none');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);

  // Delete Confirmation State
  const [deleteConfirmService, setDeleteConfirmService] = useState<SalonService | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Derive unique categories from existing services + defaults
  const allCategories = useMemo(() => {
    const set = new Set<string>();
    SALON_CATEGORIES.forEach(c => {
      if (c !== 'All') set.add(c);
    });
    services.forEach(s => {
      if (s.category) set.add(s.category);
    });
    return Array.from(set);
  }, [services]);

  // Filtered Services List
  const filteredServices = useMemo(() => {
    return services.filter(service => {
      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = service.name?.toLowerCase().includes(q);
        const matchesDesc = service.description?.toLowerCase().includes(q);
        const matchesCat = service.category?.toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesCat) return false;
      }

      // Category
      if (categoryFilter !== 'All' && service.category !== categoryFilter) {
        return false;
      }

      // Gender
      if (genderFilter !== 'All') {
        const currentGender = service.genderApplicable || 'Unisex';
        if (currentGender !== genderFilter && currentGender !== 'Unisex') {
          return false;
        }
      }

      // Status
      if (statusFilter === 'Active' && service.isActive === false) return false;
      if (statusFilter === 'Inactive' && service.isActive !== false) return false;

      // Featured
      if (featuredFilter === 'Featured' && !service.isFeatured) return false;
      if (featuredFilter === 'Non-Featured' && service.isFeatured) return false;

      return true;
    }).sort((a, b) => {
      // Sort by display order first, then name
      const orderA = a.displayOrder ?? 0;
      const orderB = b.displayOrder ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name);
    });
  }, [services, searchQuery, categoryFilter, genderFilter, statusFilter, featuredFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = services.length;
    const active = services.filter(s => s.isActive !== false).length;
    const inactive = total - active;
    const featured = services.filter(s => s.isFeatured).length;
    return { total, active, inactive, featured };
  }, [services]);

  // Open Add Modal
  const handleOpenAdd = () => {
    setEditingService(null);
    setFormName('');
    setFormCategory('Hair Cut');
    setIsCustomCategory(false);
    setCustomCategoryName('');
    setFormPrice(500);
    setFormPriceMax('');
    setFormPriceType('fixed');
    setFormPriceNotes('');
    setFormDuration(30);
    setFormGender('');
    setFormIsFeatured(false);
    setFormDisplayOrder(services.length + 1);
    setFormBadge('none');
    setFormImageUrl('');
    setFormDescription('');
    setFormIsActive(true);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (service: SalonService) => {
    setEditingService(service);
    setFormName(service.name);

    if (allCategories.includes(service.category)) {
      setFormCategory(service.category);
      setIsCustomCategory(false);
      setCustomCategoryName('');
    } else {
      setFormCategory('__CUSTOM__');
      setIsCustomCategory(true);
      setCustomCategoryName(service.category || '');
    }

    setFormPrice(service.price);
    setFormPriceMax(service.priceMax !== undefined ? service.priceMax : '');
    setFormPriceType(service.priceType || (service.priceMax ? 'range' : 'fixed'));
    setFormPriceNotes(service.priceNotes || '');
    setFormDuration(service.duration);
    const serviceGender = service.genderApplicable === 'Women' || service.genderApplicable === 'Men'
      ? service.genderApplicable : genderFilter === 'Women' ? 'Women' : 'Men';
    setFormGender(serviceGender);
    setFormIsFeatured(service.isFeatured ?? false);
    setFormDisplayOrder(service.displayOrder ?? 0);
    setFormBadge(service.badge || 'none');
    setFormImageUrl(serviceImageForGender(service, serviceGender));
    setFormDescription(service.description || '');
    setFormIsActive(service.isActive !== false);
    setIsModalOpen(true);
  };

  // Handle Image File Selection
  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Allow choosing the same photo again after an interrupted upload.
    e.target.value = '';

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image file must be smaller than 5 MB.');
      return;
    }

    try {
      setIsUploadingImage(true);
      const uploadedUrl = await uploadServiceImage(file);
      setFormImageUrl(uploadedUrl);
      toast.success('Service photo uploaded!');
    } catch (err) {
      console.error('Image upload failed:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to upload image. Please try a different photo.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Handle Form Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const name = formName.trim();
    if (!name) {
      toast.error('Please enter a service name.');
      return;
    }

    const priceNum = Number(formPrice);
    if (isNaN(priceNum) || priceNum < 0) {
      toast.error('Please enter a valid price in INR.');
      return;
    }

    const durationNum = Number(formDuration);
    if (isNaN(durationNum) || durationNum <= 0) {
      toast.error('Please enter a valid duration in minutes.');
      return;
    }

    const finalCategory = isCustomCategory ? customCategoryName.trim() : formCategory;
    if (!finalCategory) {
      toast.error('Please select or specify a service category.');
      return;
    }

    if (!formGender) {
      toast.error('Choose Men or Women for this service.');
      return;
    }

    const imageUrl = formImageUrl.trim();

    const finalBadge = formBadge === 'none' ? undefined : formBadge;
    const finalDisplayOrder = Number(formDisplayOrder) || 0;
    const priceMaxNum = formPriceMax !== '' ? Number(formPriceMax) : undefined;

    setIsSaving(true);
    try {
      if (editingService) {
        await updateService(editingService.id, {
          name,
          category: finalCategory,
          price: priceNum,
          priceMax: priceMaxNum,
          priceType: formPriceType,
          priceNotes: formPriceNotes.trim() || undefined,
          duration: durationNum,
          genderApplicable: formGender,
          isFeatured: formIsFeatured,
          displayOrder: finalDisplayOrder,
          badge: finalBadge,
          imageUrl, imageUrlMen: '', imageUrlWomen: '',
          description: formDescription.trim(),
          isActive: formIsActive,
        });
        toast.success(`Updated "${name}" successfully!`);
      } else {
        await addService({
          name,
          category: finalCategory,
          price: priceNum,
          priceMax: priceMaxNum,
          priceType: formPriceType,
          priceNotes: formPriceNotes.trim() || undefined,
          duration: durationNum,
          genderApplicable: formGender,
          isFeatured: formIsFeatured,
          displayOrder: finalDisplayOrder,
          badge: finalBadge,
          imageUrl, imageUrlMen: '', imageUrlWomen: '',
          description: formDescription.trim(),
          isActive: formIsActive,
        });
        toast.success(`Added "${name}" to service catalogue!`);
      }

      setIsModalOpen(false);
    } catch (err) {
      console.error('Save service error:', err);
      toast.error('Failed to save service. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Delete Confirmation
  const handleDeleteConfirm = async () => {
    if (!deleteConfirmService || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteService(deleteConfirmService.id);
      toast.success(`Service "${deleteConfirmService.name}" removed.`);
      setDeleteConfirmService(null);
    } catch (err) {
      console.error('Delete service error:', err);
      toast.error('Failed to delete service.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Helper: Badge Renderer
  const renderBadgeElement = (badge?: string) => {
    if (!badge || badge === 'none') return null;
    switch (badge) {
      case 'Popular':
        return (
          <Badge className="bg-[#FDF3D6] text-[#9A6F1A] border-[#F1E0B0] hover:bg-[#FDF3D6] text-[10px] font-bold gap-1 shadow-2xs">
            <Crown className="h-3 w-3 fill-[#9A6F1A]" />
            <span>Popular</span>
          </Badge>
        );
      case 'Trending':
        return (
          <Badge className="bg-[#FFECE5] text-[#D94F00] border-[#FFD2C2] hover:bg-[#FFECE5] text-[10px] font-bold gap-1 shadow-2xs">
            <Flame className="h-3 w-3 fill-[#D94F00]" />
            <span>Trending</span>
          </Badge>
        );
      case 'Essential':
        return (
          <Badge className="bg-[#FDF3D6] text-[#9A6F1A] border-[#F1E0B0] hover:bg-[#FDF3D6] text-[10px] font-bold gap-1 shadow-2xs">
            <Sparkles className="h-3 w-3 fill-[#9A6F1A]" />
            <span>Essential</span>
          </Badge>
        );
      case 'Relax':
        return (
          <Badge className="bg-[#F5EFE6] text-[#7A6143] border-[#E5DAC8] hover:bg-[#F5EFE6] text-[10px] font-bold gap-1 shadow-2xs">
            <Smile className="h-3 w-3" />
            <span>Relax</span>
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[10px]">
            {badge}
          </Badge>
        );
    }
  };

  return (
    <div className="min-w-0 max-w-7xl mx-auto space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <Scissors className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-foreground">
                Services Management
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Manage your salon services catalogue, pricing, durations, categories, and public website visibility.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <Button
            size="sm"
            onClick={handleOpenAdd}
            className="text-xs h-9 bg-primary text-primary-foreground font-semibold shadow-xs hover:opacity-95"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add New Service
          </Button>
        </div>
      </div>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <Card className="bg-gradient-card border-border/60 shadow-2xs">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Total Services
            </p>
            <p className="text-2xl font-bold font-serif text-foreground mt-1">
              {stats.total}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-card border-border/60 shadow-2xs">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Active Online
              </p>
              <CheckCircle className="h-3.5 w-3.5 text-emerald-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-emerald-600 dark:text-emerald-400 mt-1">
              {stats.active}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-card border-border/60 shadow-2xs">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Inactive
              </p>
              <XCircle className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-amber-600 dark:text-amber-400 mt-1">
              {stats.inactive}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-card border-border/60 shadow-2xs">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Featured
              </p>
              <Crown className="h-3.5 w-3.5 text-[#B38328]" />
            </div>
            <p className="text-2xl font-bold font-serif text-[#B38328] mt-1">
              {stats.featured}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="bg-card border-border/60 shadow-2xs">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            {/* Search Input */}
            <div className="relative sm:col-span-2 xl:col-span-2">
              <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search services by title, category, or notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs h-9 rounded-lg"
              />
            </div>

            {/* Category Filter */}
            <div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="text-xs h-9 rounded-lg">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Categories</SelectItem>
                  {allCategories.map(cat => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Gender Filter */}
            <div>
              <Select value={genderFilter} onValueChange={setGenderFilter}>
                <SelectTrigger className="text-xs h-9 rounded-lg">
                  <SelectValue placeholder="Gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Genders</SelectItem>
                  <SelectItem value="Women">Women</SelectItem>
                  <SelectItem value="Men">Men</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Status Filter */}
            <div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="text-xs h-9 rounded-lg">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Statuses</SelectItem>
                  <SelectItem value="Active">Active Only</SelectItem>
                  <SelectItem value="Inactive">Inactive Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/40">
            <div>
              Showing <span className="font-semibold text-foreground">{filteredServices.length}</span> of {services.length} services
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFeaturedFilter(prev => prev === 'Featured' ? 'All' : 'Featured')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                  featuredFilter === 'Featured'
                    ? 'bg-amber-100 text-amber-900 font-semibold dark:bg-amber-900/40 dark:text-amber-300'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Crown className="h-3 w-3" />
                <span>Featured Only</span>
              </button>

              {(searchQuery || categoryFilter !== 'All' || genderFilter !== 'All' || statusFilter !== 'All' || featuredFilter !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('All');
                    setGenderFilter('All');
                    setStatusFilter('All');
                    setFeaturedFilter('All');
                  }}
                  className="text-primary hover:underline font-medium"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Services Grid */}
      {filteredServices.length === 0 ? (
        <Card className="border-dashed p-12 text-center bg-card">
          <CardContent className="space-y-3">
            <div className="h-12 w-12 rounded-full bg-muted mx-auto flex items-center justify-center text-muted-foreground">
              <Scissors className="h-6 w-6" />
            </div>
            <h3 className="font-semibold text-base text-foreground">No services found</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              No services match your active search filters. Try adjusting your query or create a new salon service.
            </p>
            <Button size="sm" onClick={handleOpenAdd} className="mt-2 text-xs">
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Add First Service
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div 
          className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4 xl:gap-5 items-stretch"
        >
          {filteredServices.map((service) => {
            const isActive = service.isActive !== false;
            return (
              <Card
                key={service.id}
                className={`group flex flex-col h-full overflow-hidden transition-all duration-200 border rounded-xl bg-card shadow-xs hover:shadow-md ${
                  !isActive ? 'opacity-65 border-dashed bg-muted/20' : 'border-border/80'
                }`}
              >
                {/* 1. Consistent Fixed 4:3 Aspect Ratio Image (Clickable for mobile detail view) */}
                <div 
                  onClick={() => setSelectedServiceForDetail(service)}
                  className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-muted rounded-t-xl select-none cursor-pointer"
                  title="Click to view full service details"
                >
                  {serviceImageForGender(service, genderFilter === 'Women' ? 'Women' : 'Men') ? (
                    <img
                      src={serviceImageForGender(service, genderFilter === 'Women' ? 'Women' : 'Men')}
                      alt={service.name}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        const parent = e.currentTarget.parentElement;
                        if (parent) {
                          const fallback = parent.querySelector('.img-fallback');
                          if (fallback) fallback.classList.remove('hidden');
                        }
                      }}
                    />
                  ) : null}
                  <div className={`img-fallback absolute inset-0 h-full w-full flex flex-col items-center justify-center text-muted-foreground/50 bg-muted/70 ${serviceImageForGender(service, genderFilter === 'Women' ? 'Women' : 'Men') ? 'hidden' : ''}`}>
                    <Scissors className="h-6 w-6 sm:h-8 sm:w-8 stroke-1 text-muted-foreground/60" />
                    <span className="text-[9px] sm:text-[10px] mt-1 font-medium">No Image</span>
                  </div>

                  {/* Badges Overlaid Neatly on Image */}
                  <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 flex flex-col gap-1 items-start pointer-events-none z-10">
                    {service.isFeatured && (
                      <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-[#B38328] text-white text-[9px] sm:text-[10px] font-bold shadow-xs">
                        <Crown className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-white" />
                        <span className="hidden xs:inline">Featured</span>
                      </span>
                    )}
                    {renderBadgeElement(service.badge)}
                  </div>

                  <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 pointer-events-none z-10">
                    <span className="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md bg-background/90 text-foreground text-[9px] sm:text-[10px] font-semibold backdrop-blur-xs shadow-xs border border-border/50">
                      {service.genderApplicable === 'Unisex' ? 'Men & Women' : service.genderApplicable || 'Men'}
                    </span>
                  </div>

                  <div className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 pointer-events-none z-10">
                    <span
                      className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-semibold backdrop-blur-xs shadow-xs ${
                        isActive
                          ? 'bg-emerald-600/95 text-white'
                          : 'bg-zinc-800/90 text-zinc-200'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-white' : 'bg-amber-400'}`} />
                      <span>{isActive ? 'Active' : 'Hidden'}</span>
                    </span>
                  </div>

                  {service.displayOrder !== undefined && service.displayOrder > 0 && (
                    <div className="absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 pointer-events-none z-10">
                      <span className="text-[8px] sm:text-[9px] font-mono font-bold px-1 sm:px-1.5 py-0.5 rounded bg-black/70 text-white backdrop-blur-xs">
                        #{service.displayOrder}
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. Content Section: Flex Column filling card height */}
                <CardContent className="p-2.5 sm:p-4 flex flex-col flex-1">
                  {/* Service Name & Category */}
                  <div 
                    onClick={() => setSelectedServiceForDetail(service)}
                    className="cursor-pointer"
                  >
                    <h3 
                      title={service.name}
                      className="font-serif font-bold text-xs sm:text-sm text-foreground leading-snug line-clamp-1 hover:text-primary transition-colors"
                    >
                      {service.name}
                    </h3>
                    <p className="text-[10px] sm:text-[11px] font-semibold text-primary mt-0.5 truncate">
                      {service.category}
                    </p>
                  </div>

                  {/* Reserved Height for Description */}
                  <div className="mt-1 sm:mt-1.5 min-h-[1.5rem] sm:min-h-[2.25rem]">
                    {service.description ? (
                      <p 
                        title={service.description}
                        className="text-[10px] sm:text-[11px] text-muted-foreground line-clamp-1 sm:line-clamp-2 leading-relaxed"
                      >
                        {service.description}
                      </p>
                    ) : (
                      <p className="text-[10px] sm:text-[11px] text-muted-foreground/35 italic leading-relaxed">
                        No description provided
                      </p>
                    )}
                  </div>

                  {/* 3. Price & Duration Row */}
                  <div className="mt-2 sm:mt-2.5 pt-1.5 sm:pt-2 border-t border-border/60 flex items-center justify-between gap-1">
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center text-xs sm:text-sm font-bold text-foreground truncate">
                        <span>
                          {service.priceType === 'range' && service.priceMax
                            ? `₹${service.price.toLocaleString('en-IN')} – ₹${service.priceMax.toLocaleString('en-IN')}`
                            : service.priceType === 'starting'
                              ? `From ₹${service.price.toLocaleString('en-IN')}`
                              : service.priceType === 'tiered' && service.priceMax
                                ? `₹${service.price} – ₹${service.priceMax}`
                                : `₹${service.price.toLocaleString('en-IN')}`}
                        </span>
                      </div>
                      {service.priceNotes && (
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground line-clamp-1 italic">
                          {service.priceNotes}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 sm:gap-1 text-[10px] sm:text-xs text-muted-foreground font-medium shrink-0">
                      <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-amber-500" />
                      <span>{service.duration}m</span>
                    </div>
                  </div>

                  {/* 4. Action Row: Anchored to bottom with mt-auto */}
                  <div className="mt-auto pt-2 sm:pt-2.5 border-t border-border/60 flex items-center justify-between gap-1 sm:gap-2">
                    {/* Active/Inactive Switch */}
                    <div className="flex items-center gap-1 sm:gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={isActive}
                        onCheckedChange={() => toggleServiceStatus(service.id)}
                        aria-label="Toggle active status"
                        className="scale-75 origin-left"
                      />
                      <span className="text-[9px] sm:text-[10px] text-muted-foreground font-medium hidden xs:inline">
                        {isActive ? 'Visible' : 'Hidden'}
                      </span>
                    </div>

                    {/* Edit & Delete Action Buttons */}
                    <div className="flex items-center gap-0.5 sm:gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEdit(service)}
                        className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground hover:text-foreground"
                        title="Edit Service"
                      >
                        <Edit2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteConfirmService(service)}
                        className="h-6 w-6 sm:h-7 sm:w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Delete Service"
                      >
                        <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Service Modal Dialog */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-6 bg-card">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg sm:text-xl font-bold flex items-center gap-2">
              <Scissors className="h-5 w-5 text-primary" />
              <span>{editingService ? 'Edit Salon Service' : 'Add New Salon Service'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Fill in the details below. Active services will immediately appear in your public salon catalog and appointment scheduler.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 mt-2">
            {/* Service Name */}
            <div className="space-y-1">
              <Label htmlFor="srv-name" className="text-xs font-semibold">
                Service Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="srv-name"
                required
                placeholder="e.g., Premium Haircut & Styling"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="text-xs h-9 rounded-lg"
              />
            </div>

            {/* Category & Custom Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="srv-cat" className="text-xs font-semibold">
                  Category <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={isCustomCategory ? '__CUSTOM__' : formCategory}
                  onValueChange={(val) => {
                    if (val === '__CUSTOM__') {
                      setIsCustomCategory(true);
                    } else {
                      setIsCustomCategory(false);
                      setFormCategory(val);
                    }
                  }}
                >
                  <SelectTrigger id="srv-cat" className="text-xs h-9 rounded-lg">
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent>
                    {allCategories.map(cat => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                    <SelectItem value="__CUSTOM__">+ Create Custom Category...</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {isCustomCategory && (
                <div className="space-y-1">
                  <Label htmlFor="srv-custom-cat" className="text-xs font-semibold">
                    New Category Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="srv-custom-cat"
                    required={isCustomCategory}
                    placeholder="e.g., Scalp Therapy"
                    value={customCategoryName}
                    onChange={(e) => setCustomCategoryName(e.target.value)}
                    className="text-xs h-9 rounded-lg"
                  />
                </div>
              )}

              {/* Gender Applicability */}
              <div className="space-y-1">
                <Label htmlFor="srv-gender" className="text-xs font-semibold">
                  Gender Applicability <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formGender}
                  onValueChange={(val: 'Women' | 'Men') => {
                    if (formGender !== val) setFormImageUrl('');
                    setFormGender(val);
                  }}
                >
                  <SelectTrigger id="srv-gender" className="text-xs h-9 rounded-lg">
                    <SelectValue placeholder="Select Men or Women" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Women">Women Only</SelectItem>
                    <SelectItem value="Men">Men Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Price, Pricing Model & Duration */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label htmlFor="srv-price-type" className="text-xs font-semibold">
                  Pricing Model
                </Label>
                <Select
                  value={formPriceType}
                  onValueChange={(val: 'fixed' | 'range' | 'starting' | 'tiered') => setFormPriceType(val)}
                >
                  <SelectTrigger id="srv-price-type" className="text-xs h-9 rounded-lg">
                    <SelectValue placeholder="Pricing Model" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fixed Price</SelectItem>
                    <SelectItem value="range">Variable Range</SelectItem>
                    <SelectItem value="starting">Starting Price</SelectItem>
                    <SelectItem value="tiered">Tiered Variants</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="srv-price" className="text-xs font-semibold">
                  {formPriceType === 'starting' ? 'Starting (₹)' : formPriceType === 'range' ? 'Min Price (₹)' : 'Price (₹)'} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="srv-price"
                  type="number"
                  min="0"
                  required
                  placeholder="e.g., 500"
                  value={formPrice}
                  onChange={(e) => setFormPrice(e.target.value)}
                  className="text-xs h-9 rounded-lg"
                />
              </div>

              {formPriceType !== 'fixed' && (
                <div className="space-y-1">
                  <Label htmlFor="srv-price-max" className="text-xs font-semibold">
                    Max Price (₹)
                  </Label>
                  <Input
                    id="srv-price-max"
                    type="number"
                    min="0"
                    placeholder="e.g., 5000"
                    value={formPriceMax}
                    onChange={(e) => setFormPriceMax(e.target.value)}
                    className="text-xs h-9 rounded-lg"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="srv-dur" className="text-xs font-semibold">
                  Duration (mins) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="srv-dur"
                  type="number"
                  min="5"
                  step="5"
                  required
                  placeholder="e.g., 30"
                  value={formDuration}
                  onChange={(e) => setFormDuration(e.target.value)}
                  className="text-xs h-9 rounded-lg"
                />
              </div>

              <div className="space-y-1 col-span-2 sm:col-span-1">
                <Label htmlFor="srv-order" className="text-xs font-semibold">
                  Display Order
                </Label>
                <Input
                  id="srv-order"
                  type="number"
                  placeholder="e.g., 1"
                  value={formDisplayOrder}
                  onChange={(e) => setFormDisplayOrder(e.target.value)}
                  className="text-xs h-9 rounded-lg"
                />
              </div>
            </div>

            {formPriceType !== 'fixed' && (
              <div className="space-y-1">
                <Label htmlFor="srv-price-notes" className="text-xs font-semibold">
                  Pricing Range Notes / Condition
                </Label>
                <Input
                  id="srv-price-notes"
                  placeholder="e.g., Depends on hair length & product brand"
                  value={formPriceNotes}
                  onChange={(e) => setFormPriceNotes(e.target.value)}
                  className="text-xs h-9 rounded-lg"
                />
              </div>
            )}

            {/* Badges & Featured */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="srv-badge" className="text-xs font-semibold">
                  Promotional Badge
                </Label>
                <Select value={formBadge} onValueChange={setFormBadge}>
                  <SelectTrigger id="srv-badge" className="text-xs h-9 rounded-lg">
                    <SelectValue placeholder="Promotional Badge" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No Badge</SelectItem>
                    <SelectItem value="Popular">Popular (Gold Crown)</SelectItem>
                    <SelectItem value="Trending">Trending (Flame)</SelectItem>
                    <SelectItem value="Essential">Essential (Sparkles)</SelectItem>
                    <SelectItem value="Relax">Relax (Soothing)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg border border-border/80 bg-muted/20">
                <div className="space-y-0.5">
                  <Label htmlFor="srv-feat" className="text-xs font-semibold flex items-center gap-1 cursor-pointer">
                    <Crown className="h-3.5 w-3.5 text-[#B38328]" />
                    <span>Featured Service</span>
                  </Label>
                  <p className="text-[10px] text-muted-foreground">
                    Display prominently in the Featured section on public website.
                  </p>
                </div>
                <Switch
                  id="srv-feat"
                  checked={formIsFeatured}
                  onCheckedChange={setFormIsFeatured}
                />
              </div>
            </div>

            {/* Service Image Section */}
            <div className="space-y-2 pt-1 border-t border-border/40">
              <Label htmlFor="srv-image-file" className="text-xs font-semibold">
                {formGender || 'Selected'} Service Image (Recommended 4:3 or 16:9)
              </Label>

              <div className="space-y-1 max-w-xl">
                <span className="text-[11px] text-muted-foreground">
                  Upload from your device. The image is saved to Cloudinary and its URL is stored in Supabase automatically.
                </span>
                <div className="relative">
                  <Input
                    id="srv-image-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploadingImage}
                    onChange={handleImageFileChange}
                    aria-describedby="srv-image-hint"
                    className="text-xs file:text-xs file:font-semibold file:border-0 file:bg-primary/10 file:text-primary file:rounded-md h-9"
                  />
                  {isUploadingImage && (
                    <div className="absolute right-3 top-2.5" role="status" aria-label="Uploading service image">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    </div>
                  )}
                </div>
                <div id="srv-image-hint">
                  <ImageUploadHint kind="service" />
                </div>
              </div>

              {/* Image Preview */}
              {formImageUrl && (
                <div className="relative mt-2 rounded-xl overflow-hidden border border-border aspect-16/9 max-w-xs bg-muted">
                  <img
                    src={formImageUrl}
                    alt={`${formGender} service preview`}
                    className="h-full w-full object-cover"
                  />
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    className="h-6 w-6 absolute top-1.5 right-1.5 rounded-full shadow-xs"
                    onClick={() => setFormImageUrl('')}
                  >
                    <XCircle className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            {/* Description */}
            <div className="space-y-1">
              <Label htmlFor="srv-desc" className="text-xs font-semibold">
                Description & Benefits (Optional)
              </Label>
              <Textarea
                id="srv-desc"
                rows={2}
                placeholder="Brief description of the service and treatment steps..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                className="text-xs rounded-lg resize-none"
              />
            </div>

            {/* Active Switch */}
            <div className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20">
              <div>
                <Label htmlFor="srv-active" className="text-xs font-semibold cursor-pointer">
                  Service Visibility Status
                </Label>
                <p className="text-[10px] text-muted-foreground">
                  Active services are bookable online and visible to customers.
                </p>
              </div>
              <Switch
                id="srv-active"
                checked={formIsActive}
                onCheckedChange={setFormIsActive}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                className="text-xs h-9"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSaving || isUploadingImage}
                className="text-xs h-9 bg-primary text-primary-foreground font-semibold"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Saving...
                  </>
                ) : (
                  editingService ? 'Update Service' : 'Create Service'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmService} onOpenChange={(open) => !open && !isDeleting && setDeleteConfirmService(null)}>
        <DialogContent className="max-w-md rounded-2xl p-5 bg-card">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              <span>Delete Service?</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Are you sure you want to delete <strong className="text-foreground">"{deleteConfirmService?.name}"</strong>?
              This permanently removes the service from the catalogue and scheduler. Existing appointments are kept.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmService(null)}
              disabled={isDeleting}
              className="text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
              className="text-xs h-9 font-semibold"
            >
              {isDeleting ? 'Deleting…' : 'Delete Service'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mobile-friendly Service Detail Dialog */}
      {selectedServiceForDetail && (
        <Dialog open={Boolean(selectedServiceForDetail)} onOpenChange={(open) => !open && setSelectedServiceForDetail(null)}>
          <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto rounded-2xl p-5 bg-card">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">
                  {selectedServiceForDetail.category}
                </Badge>
                {selectedServiceForDetail.isFeatured && (
                  <Badge className="bg-[#B38328] text-white text-[10px] font-bold">Featured</Badge>
                )}
              </div>
              <DialogTitle className="font-serif text-lg font-bold mt-1 text-foreground">
                {selectedServiceForDetail.name}
              </DialogTitle>
            </DialogHeader>

            {selectedServiceForDetail.imageUrl && (
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-muted mt-2">
                <img
                  src={selectedServiceForDetail.imageUrl}
                  alt={selectedServiceForDetail.name}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="space-y-3 pt-2 text-xs">
              <p className="text-muted-foreground leading-relaxed">
                {selectedServiceForDetail.description || 'Professional salon treatment tailored for you.'}
              </p>

              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-muted/40 border border-border/60">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-bold block">Price</span>
                  <span className="font-extrabold text-sm text-foreground">
                    ₹{selectedServiceForDetail.price.toLocaleString('en-IN')}
                    {selectedServiceForDetail.priceMax ? ` – ₹${selectedServiceForDetail.priceMax.toLocaleString('en-IN')}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-bold block">Duration</span>
                  <span className="font-bold text-sm text-foreground flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    {selectedServiceForDetail.duration} mins
                  </span>
                </div>
              </div>

              {selectedServiceForDetail.priceNotes && (
                <p className="text-[11px] text-muted-foreground italic">
                  Note: {selectedServiceForDetail.priceNotes}
                </p>
              )}

              <div className="flex items-center justify-between p-3 rounded-xl bg-muted/20 border border-border/60">
                <span className="font-semibold text-xs text-foreground">Catalog Visibility</span>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={selectedServiceForDetail.isActive !== false}
                    onCheckedChange={() => {
                      toggleServiceStatus(selectedServiceForDetail.id);
                      setSelectedServiceForDetail(prev => prev ? { ...prev, isActive: prev.isActive === false ? true : false } : null);
                    }}
                  />
                  <span className="text-xs font-medium">
                    {selectedServiceForDetail.isActive !== false ? 'Active' : 'Hidden'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const s = selectedServiceForDetail;
                    setSelectedServiceForDetail(null);
                    handleOpenEdit(s);
                  }}
                  className="flex-1 h-9 text-xs font-semibold"
                >
                  <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit Service
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    const s = selectedServiceForDetail;
                    setSelectedServiceForDetail(null);
                    setDeleteConfirmService(s);
                  }}
                  className="h-9 px-3 text-xs font-semibold"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
