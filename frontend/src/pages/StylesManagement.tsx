import React, { useState } from 'react';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { 
  Sparkles, 
  Plus, 
  Pencil, 
  Trash2, 
  Search, 
  Image as ImageIcon,
  Layers,
  Camera,
  Film,
  Play,
  Eye,
  EyeOff,
  Loader2,
  Youtube,
  AlertTriangle
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  useStyles,
  StyleItem,
  StyleUploadFormat
} from '@/contexts/StylesContext';
import { STYLES_UPLOAD_LIMIT, STYLES_UPLOAD_LIMIT_MESSAGE } from '@/lib/stylesLimits';
import { useServices } from '@/contexts/ServicesContext';
import { uploadShowcaseImage } from '@/services/storageService';
import { extractYouTubeVideoId, getYouTubeThumbnailUrl } from '@/lib/youtube';
import { toast } from 'sonner';

const DEFAULT_CATEGORIES = ['Haircuts', 'Colour', 'Beard', 'Skin', 'Styling', 'Nail Care', 'Spa'];

export default function StylesManagement() {
  const { styles, loading, publicShopId, addStyle, updateStyle, deleteStyle, togglePublishStyle } = useStyles();
  const { services } = useServices();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('All');
  const [uploadingField, setUploadingField] = useState<'beforeImage' | 'afterImage' | null>(null);
  
  // Custom categories list
  const [customCategoryList, setCustomCategoryList] = useState<string[]>(() => {
    const saved = localStorage.getItem('saloniq_custom_categories');
    return saved ? JSON.parse(saved) : [];
  });

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStyle, setEditingStyle] = useState<StyleItem | null>(null);

  // Form state
  const [imageMode, setImageMode] = useState<StyleUploadFormat>('single');
  const [isCustomCategoryMode, setIsCustomCategoryMode] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    category: 'Colour',
    price: 0,
    serviceId: '1',
    beforeImage: '',
    afterImage: '',
    videoUrl: '',
    description: '',
    isPublished: true
  });

  const publicStyles = styles.filter(style => Number(style.shop_id || 1) === publicShopId);
  const hasReachedStyleLimit = publicStyles.length >= STYLES_UPLOAD_LIMIT;
  const allCategories = Array.from(new Set([...DEFAULT_CATEGORIES, ...customCategoryList, ...publicStyles.map(s => s.category).filter(Boolean)]));

  const resetForm = () => {
    setEditingStyle(null);
    setImageMode('single');
    setIsCustomCategoryMode(false);
    setCustomCategoryInput('');
    setFormData({
      title: '',
      category: allCategories[0] || 'Colour',
      price: 0,
      serviceId: services[0]?.id || '1',
      beforeImage: '',
      afterImage: '',
      videoUrl: '',
      description: '',
      isPublished: true
    });
  };

  const handleOpenAddModal = () => {
    if (hasReachedStyleLimit) {
      toast.error(STYLES_UPLOAD_LIMIT_MESSAGE);
      return;
    }
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (style: StyleItem) => {
    setEditingStyle(style);
    const detectedMode: StyleUploadFormat = style.imageMode || (style.videoUrl ? 'video' : (style.beforeImage && style.afterImage && style.beforeImage !== style.afterImage ? 'before_after' : 'single'));
    setImageMode(detectedMode);
    setIsCustomCategoryMode(!allCategories.includes(style.category));
    setCustomCategoryInput(!allCategories.includes(style.category) ? style.category : '');
    setFormData({
      title: style.title,
      category: style.category,
      price: style.price,
      serviceId: style.serviceId || '1',
      beforeImage: style.beforeImage || style.afterImage || '',
      afterImage: style.afterImage || style.beforeImage || '',
      videoUrl: detectedMode === 'video' ? (style.videoUrl || '') : '',
      description: style.description,
      isPublished: style.is_published !== false
    });
    setIsModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, targetField: 'beforeImage' | 'afterImage') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image file must be smaller than 5MB.');
      return;
    }

    try {
      setUploadingField(targetField);
      const publicUrl = await uploadShowcaseImage(file);
      setFormData(prev => ({
        ...prev,
        [targetField]: publicUrl,
        ...(imageMode === 'single' || imageMode === 'video' ? { beforeImage: publicUrl, afterImage: publicUrl } : {})
      }));
      toast.success(imageMode === 'video' ? 'Thumbnail uploaded to storage!' : 'Photo uploaded to storage!');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStyle && hasReachedStyleLimit) {
      toast.error(STYLES_UPLOAD_LIMIT_MESSAGE);
      return;
    }
    if (!formData.title.trim()) {
      toast.error('Please enter a style title.');
      return;
    }

    const finalCategory = isCustomCategoryMode
      ? customCategoryInput.trim()
      : formData.category;

    if (!finalCategory) {
      toast.error('Please select or enter a category.');
      return;
    }

    // Validate according to selected format
    if (imageMode === 'single') {
      const singleImg = formData.afterImage || formData.beforeImage;
      if (!singleImg) {
        toast.error('Please upload a photo for the style.');
        return;
      }
    } else if (imageMode === 'before_after') {
      if (!formData.beforeImage || !formData.afterImage) {
        toast.error('Please upload both Before and After photos for the transformation.');
        return;
      }
    } else if (imageMode === 'video') {
      const thumb = formData.afterImage || formData.beforeImage;
      if (!thumb) {
        toast.error('Please upload a thumbnail image for the video showcase.');
        return;
      }
      const trimmedVideoUrl = formData.videoUrl.trim();
      if (!trimmedVideoUrl) {
        toast.error('Please enter a YouTube video URL for the video showcase.');
        return;
      }
      if (!extractYouTubeVideoId(trimmedVideoUrl)) {
        toast.error('Please enter a valid YouTube Shorts, watch link, or youtu.be URL.');
        return;
      }
    }

    // Save custom category if new
    if (isCustomCategoryMode && customCategoryInput.trim()) {
      const newCat = customCategoryInput.trim();
      if (!customCategoryList.includes(newCat)) {
        const updatedList = [...customCategoryList, newCat];
        setCustomCategoryList(updatedList);
        localStorage.setItem('saloniq_custom_categories', JSON.stringify(updatedList));
      }
    }

    const thumbOrSingle = formData.afterImage || formData.beforeImage;
    const payload = {
      title: formData.title.trim(),
      category: finalCategory,
      price: formData.price,
      serviceId: formData.serviceId,
      imageMode,
      beforeImage: imageMode === 'before_after' ? formData.beforeImage : thumbOrSingle,
      afterImage: imageMode === 'before_after' ? formData.afterImage : thumbOrSingle,
      videoUrl: imageMode === 'video' ? formData.videoUrl.trim() : undefined,
      description: formData.description.trim(),
      is_published: formData.isPublished
    };

    try {
      if (editingStyle) {
        await updateStyle(editingStyle.id, payload);
        toast.success('Style showcase item updated successfully!');
      } else {
        await addStyle({ ...payload, shop_id: publicShopId });
        toast.success('New style showcase item published!');
      }
      setIsModalOpen(false);
      resetForm();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save style.';
      if (message.includes('Video showcases are not enabled') || message.includes('video_url') || message.includes('20261028_styles_video_showcase_format.sql') || message.includes('20261024_add_video_url_to_styles_showcase.sql')) {
        toast.error(message, { duration: 8000 });
      } else {
        toast.error(message);
      }
    }
  };

  const handleDelete = async (style: StyleItem) => {
    if (window.confirm(`Are you sure you want to delete "${style.title}" from the styles showcase?`)) {
      await deleteStyle(style.id);
      toast.success(`Deleted "${style.title}"`);
    }
  };

  const handleTogglePublish = async (style: StyleItem) => {
    await togglePublishStyle(style.id);
    const newStatus = style.is_published === false;
    toast.success(newStatus ? `Published "${style.title}" to public showcase` : `Moved "${style.title}" to drafts`);
  };

  const filteredStyles = publicStyles.filter(s => {
    const matchesSearch = s.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          s.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = selectedCategoryFilter === 'All' || s.category === selectedCategoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="min-w-0 max-w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Sparkles className="h-7 w-7 text-primary" />
            Public Styles Showcase
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Upload and publish hairstyle photos and Before & After transformations to the public customer portal.
          </p>
        </div>

        <Button 
          onClick={handleOpenAddModal}
          disabled={loading || hasReachedStyleLimit}
          aria-describedby={hasReachedStyleLimit ? 'styles-upload-limit-notice' : undefined}
          title={hasReachedStyleLimit ? STYLES_UPLOAD_LIMIT_MESSAGE : undefined}
          className="bg-primary text-primary-foreground font-bold shadow-md hover:opacity-95"
        >
          <Plus className="h-4 w-4 mr-2" />
          Add New Style
        </Button>
      </div>

      {hasReachedStyleLimit && (
        <div
          id="styles-upload-limit-notice"
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-950 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-sm font-semibold leading-5">{STYLES_UPLOAD_LIMIT_MESSAGE}</p>
        </div>
      )}

      {/* Filters Bar */}
      <Card className="bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex flex-col xl:flex-row gap-4 justify-between items-stretch xl:items-center">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search style title or category..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1">
              {['All', ...allCategories].map((cat) => (
                <Badge
                  key={cat}
                  variant={selectedCategoryFilter === cat ? "default" : "outline"}
                  className="cursor-pointer px-3 py-1 text-xs font-semibold whitespace-nowrap"
                  onClick={() => setSelectedCategoryFilter(cat)}
                >
                  {cat}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Styles Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
        {filteredStyles.map((style) => {
          const isVideo = style.imageMode === 'video' || (style.videoUrl && style.imageMode !== 'before_after');
          const isBeforeAfter = style.imageMode === 'before_after';
          const isSingle = !isVideo && !isBeforeAfter;
          const isPublished = style.is_published !== false;

          return (
            <Card key={style.id} className="bg-card/50 dark:bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-lg font-bold">{style.title}</CardTitle>
                    <CardDescription className="text-xs">
                      Category: <span className="font-semibold text-foreground">{style.category}</span>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {isVideo ? (
                      <Badge className="bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] gap-1 px-2 py-0.5 shadow-xs">
                        <Youtube className="h-3 w-3 fill-white" /> Video
                      </Badge>
                    ) : isBeforeAfter ? (
                      <Badge variant="outline" className="border-amber-500/50 text-amber-600 dark:text-amber-400 font-bold text-[10px] gap-1 px-2 py-0.5 shadow-xs">
                        <Layers className="h-3 w-3" /> Before/After
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] font-bold gap-1 px-2 py-0.5 shadow-xs">
                        <Camera className="h-3 w-3" /> Photo
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
                {/* Image Display */}
                {isVideo ? (
                  <div className="relative rounded-2xl overflow-hidden bg-black/5 aspect-[16/10] border border-border/50 group">
                    <img src={style.afterImage || style.beforeImage} alt={style.title} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <div className="h-10 w-10 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow-lg backdrop-blur-xs">
                        <Play className="h-5 w-5 fill-white ml-0.5" />
                      </div>
                    </div>
                    <span className="absolute top-2 right-2 px-2.5 py-0.5 rounded-full bg-red-600/90 backdrop-blur-xs text-[10px] font-bold text-white flex items-center gap-1 shadow-xs">
                      <Youtube className="h-3 w-3 fill-white" /> Video Showcase
                    </span>
                  </div>
                ) : isBeforeAfter ? (
                  <div className="relative rounded-2xl overflow-hidden bg-black/5 aspect-[16/10] grid grid-cols-2 gap-1 p-1 border border-border/50">
                    <div className="relative h-full w-full overflow-hidden rounded-l-xl">
                      <img src={style.beforeImage} alt={`${style.title} before`} className="w-full h-full object-cover" />
                      <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[10px] font-semibold text-white">
                        Before
                      </span>
                    </div>
                    <div className="relative h-full w-full overflow-hidden rounded-r-xl">
                      <img src={style.afterImage} alt={`${style.title} after`} className="w-full h-full object-cover" />
                      <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded bg-primary text-[10px] font-semibold text-white shadow-xs">
                        After
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="relative rounded-2xl overflow-hidden bg-black/5 aspect-[16/10] border border-border/50">
                    <img src={style.afterImage || style.beforeImage} alt={style.title} className="w-full h-full object-cover" />
                    <span className="absolute top-2 right-2 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-[10px] font-semibold text-white">
                      Style Photo
                    </span>
                  </div>
                )}

                {style.description && (
                  <p className="text-xs text-muted-foreground line-clamp-2 italic">
                    "{style.description}"
                  </p>
                )}

                {/* Status Toggle & Action Buttons */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-300 dark:border-slate-700 mt-auto">
                  {/* 1-Click Publish / Draft Toggle */}
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(style)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all shadow-xs ${
                      isPublished
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 border border-amber-500/30'
                    }`}
                    title={isPublished ? 'Click to unpublish (hide from public portal)' : 'Click to publish on public portal'}
                  >
                    {isPublished ? (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Published
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Draft (Hidden)
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenEditModal(style)}
                      className="h-8 text-xs font-semibold"
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDelete(style)}
                      className="h-8 text-xs font-semibold text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {filteredStyles.length === 0 && (
        <Card className="bg-muted/20 border-2 border-dashed border-slate-300 dark:border-slate-700 text-center py-12">
          <CardContent>
            <Sparkles className="h-12 w-12 mx-auto text-muted-foreground opacity-50 mb-3" />
            <p className="text-base font-bold">No style items found</p>
            <p className="text-xs text-muted-foreground mt-1">Click "Add New Style" above to publish your first hairstyle photo.</p>
          </CardContent>
        </Card>
      )}

      {/* Add / Edit Style Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              {editingStyle ? 'Edit Style Showcase' : 'Add New Style Showcase'}
            </DialogTitle>
            <DialogDescription>
              Upload hairstyle images or Before & After transformations to feature on the public customer portal.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            {/* Title */}
            <div className="space-y-2">
              <Label htmlFor="styleTitle">Style Title</Label>
              <Input
                id="styleTitle"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g., Caramel Balayage / Layered Haircut"
                required
              />
            </div>

            {/* Category */}
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              {isCustomCategoryMode ? (
                <div className="space-y-1.5">
                  <Input
                    placeholder="Enter custom category name..."
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setIsCustomCategoryMode(false)}
                    className="text-[11px] text-primary hover:underline font-semibold"
                  >
                    ← Select existing category
                  </button>
                </div>
              ) : (
                <Select
                  value={formData.category}
                  onValueChange={(val) => {
                    if (val === '__custom__') {
                      setIsCustomCategoryMode(true);
                    } else {
                      setFormData({ ...formData, category: val });
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent>
                    {allCategories.map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                    <SelectItem value="__custom__" className="font-bold text-primary">
                      + Add Custom Category...
                    </SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Upload Format Switcher: Single Style Photo vs Before & After vs Video Showcase */}
            <div className="space-y-3 pt-2 border-t">
              <Label className="font-bold block">Upload Format</Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setImageMode('single')}
                  className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                    imageMode === 'single'
                      ? 'bg-primary/10 border-primary text-primary shadow-xs'
                      : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  <span>Single Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImageMode('before_after')}
                  className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                    imageMode === 'before_after'
                      ? 'bg-primary/10 border-primary text-primary shadow-xs'
                      : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                  <span>Before & After</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImageMode('video')}
                  className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                    imageMode === 'video'
                      ? 'bg-red-500/10 border-red-500 text-red-600 dark:text-red-400 shadow-xs'
                      : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  <Film className="h-4 w-4 text-red-500" />
                  <span>Video Showcase</span>
                </button>
              </div>
            </div>

            {/* Format 1: Single Style Photo */}
            {imageMode === 'single' && (
              <div className="space-y-2">
                <Label className="font-bold flex items-center justify-between">
                  <span>Style Photo</span>
                  <span className="text-[11px] font-normal text-muted-foreground">Upload file</span>
                </Label>
                <ImageUploadHint kind="style" maxCount={1} />

                <div className="relative aspect-[16/9] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-muted/20 flex flex-col items-center justify-center overflow-hidden p-2 text-center">
                  {uploadingField === 'afterImage' ? (
                    <div className="flex flex-col items-center gap-2 p-4">
                      <Loader2 className="h-8 w-8 animate-spin text-primary" />
                      <p className="text-xs font-bold text-foreground">Uploading photo to storage...</p>
                    </div>
                  ) : (formData.afterImage || formData.beforeImage) ? (
                    <div className="relative w-full h-full">
                      <img src={formData.afterImage || formData.beforeImage} alt="Style preview" className="w-full h-full object-cover rounded-xl" />
                      <Button
                        type="button"
                        size="icon"
                        variant="destructive"
                        className="absolute top-2 right-2 h-7 w-7 rounded-full"
                        onClick={() => setFormData(prev => ({ ...prev, beforeImage: '', afterImage: '' }))}
                      >
                        ×
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2 p-4">
                      <Camera className="h-10 w-10 mx-auto text-muted-foreground opacity-60" />
                      <p className="text-xs font-medium text-muted-foreground">Click to upload hairstyle photo</p>
                      <input
                        type="file"
                        accept="image/*"
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        onChange={(e) => handleImageFileUpload(e, 'afterImage')}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Format 2: Before & After Transformation */}
            {imageMode === 'before_after' && (
              <div className="grid grid-cols-2 gap-4">
                {/* BEFORE Image Upload */}
                <div className="space-y-2">
                  <Label className="font-bold flex items-center justify-between">
                    <span>1. Before Photo</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Upload file</span>
                  </Label>
                  <ImageUploadHint kind="style" maxCount={2} />
                  
                  <div className="relative aspect-square rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-muted/20 flex flex-col items-center justify-center overflow-hidden p-2 text-center">
                    {uploadingField === 'beforeImage' ? (
                      <div className="flex flex-col items-center gap-2 p-2">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <p className="text-[10px] font-bold text-foreground">Uploading...</p>
                      </div>
                    ) : formData.beforeImage ? (
                      <div className="relative w-full h-full">
                        <img src={formData.beforeImage} alt="Before preview" className="w-full h-full object-cover rounded-xl" />
                        <Button
                          type="button"
                          size="icon"
                          variant="destructive"
                          className="absolute top-1 right-1 h-6 w-6 rounded-full"
                          onClick={() => setFormData(prev => ({ ...prev, beforeImage: '' }))}
                        >
                          ×
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2 p-2">
                        <ImageIcon className="h-8 w-8 mx-auto text-muted-foreground opacity-60" />
                        <p className="text-[11px] text-muted-foreground">Click to upload photo</p>
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          onChange={(e) => handleImageFileUpload(e, 'beforeImage')}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* AFTER Image Upload */}
                <div className="space-y-2">
                  <Label className="font-bold flex items-center justify-between">
                    <span>2. After Photo</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Upload file</span>
                  </Label>
                  <ImageUploadHint kind="style" maxCount={2} />

                  <div className="relative aspect-square rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-muted/20 flex flex-col items-center justify-center overflow-hidden p-2 text-center">
                    {uploadingField === 'afterImage' ? (
                      <div className="flex flex-col items-center gap-2 p-2">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <p className="text-[10px] font-bold text-foreground">Uploading...</p>
                      </div>
                    ) : formData.afterImage ? (
                      <div className="relative w-full h-full">
                        <img src={formData.afterImage} alt="After preview" className="w-full h-full object-cover rounded-xl" />
                        <Button
                          type="button"
                          size="icon"
                          variant="destructive"
                          className="absolute top-1 right-1 h-6 w-6 rounded-full"
                          onClick={() => setFormData(prev => ({ ...prev, afterImage: '' }))}
                        >
                          ×
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2 p-2">
                        <ImageIcon className="h-8 w-8 mx-auto text-muted-foreground opacity-60" />
                        <p className="text-[11px] text-muted-foreground">Click to upload photo</p>
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          onChange={(e) => handleImageFileUpload(e, 'afterImage')}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Format 3: Video Showcase (Thumbnail Image + YouTube Video URL) */}
            {imageMode === 'video' && (
              <div className="space-y-4 pt-1">
                {/* 1. Thumbnail Image Upload */}
                <div className="space-y-2">
                  <Label className="font-bold flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon className="h-4 w-4 text-primary" />
                      <span>Thumbnail Image</span>
                      <Badge className="bg-primary/20 text-primary text-[10px] font-bold py-0">Required</Badge>
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">Upload file</span>
                  </Label>
                  <ImageUploadHint kind="style" maxCount={1} />

                  <div className="relative aspect-[16/9] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-muted/20 flex flex-col items-center justify-center overflow-hidden p-2 text-center">
                    {uploadingField === 'afterImage' ? (
                      <div className="flex flex-col items-center gap-2 p-4">
                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        <p className="text-xs font-bold text-foreground">Uploading thumbnail to storage...</p>
                      </div>
                    ) : (formData.afterImage || formData.beforeImage) ? (
                      <div className="relative w-full h-full group">
                        <img src={formData.afterImage || formData.beforeImage} alt="Thumbnail preview" className="w-full h-full object-cover rounded-xl" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                          <div className="h-12 w-12 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow-lg backdrop-blur-xs">
                            <Play className="h-6 w-6 fill-white ml-0.5" />
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="destructive"
                          className="absolute top-2 right-2 h-7 w-7 rounded-full"
                          onClick={() => setFormData(prev => ({ ...prev, beforeImage: '', afterImage: '' }))}
                        >
                          ×
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2 p-4">
                        <ImageIcon className="h-10 w-10 mx-auto text-muted-foreground opacity-60" />
                        <p className="text-xs font-medium text-muted-foreground">Click to upload video thumbnail cover</p>
                        <p className="text-[10px] text-muted-foreground">Recommended ratio: 9:16 for Shorts or 16:9 for standard video</p>
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          onChange={(e) => handleImageFileUpload(e, 'afterImage')}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. YouTube Video URL */}
                <div className="space-y-2 pt-1 border-t">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="youtubeUrl" className="font-bold flex items-center gap-1.5">
                      <Youtube className="h-4 w-4 text-red-600" />
                      <span>YouTube Video URL</span>
                      <Badge className="bg-red-600 text-white text-[10px] font-bold py-0">Required</Badge>
                    </Label>
                    {formData.videoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, videoUrl: '' }))}
                        className="text-[11px] text-muted-foreground hover:text-destructive"
                      >
                        Clear link
                      </button>
                    )}
                  </div>
                  <Input
                    id="youtubeUrl"
                    placeholder="https://www.youtube.com/shorts/VIDEO_ID, watch?v=ID, or youtu.be/ID"
                    value={formData.videoUrl}
                    onChange={(e) => setFormData(prev => ({ ...prev, videoUrl: e.target.value }))}
                    className="text-xs h-9"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Accepts YouTube Shorts, standard watch URLs, and youtu.be links. Plays seamlessly inside the public website's in-app player.
                  </p>

                  {/* Live Validation & Preview */}
                  {formData.videoUrl.trim() !== '' && (
                    extractYouTubeVideoId(formData.videoUrl) ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30">
                        <div className="relative h-14 w-10 shrink-0 rounded-lg overflow-hidden bg-black border border-red-500/40 shadow-xs">
                          <img
                            src={getYouTubeThumbnailUrl(extractYouTubeVideoId(formData.videoUrl)!) || ''}
                            alt="YouTube Preview"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <Play className="h-4 w-4 fill-white text-white drop-shadow" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Badge className="bg-red-600 text-white text-[10px] py-0 px-1.5 font-bold">
                              Valid YouTube Video
                            </Badge>
                            <span className="text-[11px] text-muted-foreground font-mono">
                              ID: {extractYouTubeVideoId(formData.videoUrl)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            Embeds official in-app player with sound and accessible controls.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                        ⚠️ Invalid YouTube URL. Please enter a valid YouTube Shorts, watch link, or youtu.be URL.
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="description">Style Description</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Describe the haircut, coloring, or styling details..."
                rows={3}
              />
            </div>

            {/* Visibility Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-muted/40 border border-border">
              <div className="space-y-0.5">
                <Label className="text-sm font-bold text-foreground flex items-center gap-2">
                  {formData.isPublished ? <Eye className="h-4 w-4 text-emerald-500" /> : <EyeOff className="h-4 w-4 text-amber-500" />}
                  {formData.isPublished ? 'Published on Public Portal' : 'Draft (Hidden from Public)'}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {formData.isPublished 
                    ? 'This style is visible to customers on the public styles showcase.' 
                    : 'This style is saved as a draft and hidden from public visitors.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, isPublished: !prev.isPublished }))}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  formData.isPublished ? 'bg-primary' : 'bg-muted-foreground/30'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    formData.isPublished ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <DialogFooter className="pt-4 border-t flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-primary text-primary-foreground font-bold">
                {editingStyle ? 'Save Changes' : (formData.isPublished ? 'Publish Style' : 'Save Draft')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
