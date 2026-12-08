import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Store as StoreIcon, 
  Plus, 
  Search, 
  Pencil, 
  Trash2, 
  ShoppingBag, 
  CheckCircle2, 
  Clock, 
  XCircle, 
  Upload, 
  Image as ImageIcon, 
  Truck, 
  MapPin, 
  CreditCard,
  DollarSign,
  Package,
  Layers,
  ChevronRight,
  BarChart3,
  TrendingUp,
  CalendarDays,
  Receipt,
  Percent,
  ToggleLeft,
  ToggleRight,
  Boxes,
  ArrowRight,
  Globe2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as ThemeCalendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { useStore, StoreProduct, StoreOrder, StoreTaxFeeConfig } from '@/contexts/StoreContext';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { isSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { useInventory, InventoryItem } from '@/contexts/InventoryContext';
import { businessCalendarDate, businessDay } from '@/utils/reporting';
import { filterStoreOrdersByPeriod, summarizeStoreSales } from '@/utils/storeSalesAnalytics';
import type { StoreSalesTimeframe } from '@/utils/storeSalesAnalytics';

export default function Store() {
  const { 
    products, 
    orders, 
    addProduct, 
    updateProduct, 
    deleteProduct, 
    updateOrderStatus,
    taxFeeConfigs,
    addTaxFeeConfig,
    updateTaxFeeConfig,
    deleteTaxFeeConfig,
    toggleTaxFeeConfig,
  } = useStore();
  const { items: inventoryItems } = useInventory();

  const navigate = useNavigate();

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeTab, setActiveTab] = useState<'products' | 'orders'>('products');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'ready_for_pickup' | 'processing' | 'completed' | 'cancelled'>('all');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isTaxModalOpen, setIsTaxModalOpen] = useState(false);
  const [isInventoryPickerOpen, setIsInventoryPickerOpen] = useState(false);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string | null>(null);
  const [inventorySearch, setInventorySearch] = useState('');
  const [isPublishingProduct, setIsPublishingProduct] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);

  // Form state (Supports up to 3 images per product, 10MB limit each)
  // Tax/Fee form state
  const [newTaxName, setNewTaxName] = useState('');
  const [newTaxType, setNewTaxType] = useState<'tax_percentage' | 'fixed_fee'>('tax_percentage');
  const [newTaxRate, setNewTaxRate] = useState<number | string>(18);
  const [newTaxAppliesTo, setNewTaxAppliesTo] = useState<'all' | 'delivery' | 'pickup'>('all');
  const [newTaxIsActive, setNewTaxIsActive] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    category: 'Hair Care',
    brand: 'ApplePai',
    price: 499,
    stock: 15,
    image: '',
    images: [] as string[],
    description: '',
    status: 'active' as 'active' | 'out_of_stock' | 'draft'
  });

  const [imagePreview, setImagePreview] = useState<string>('');
  const [urlInput, setUrlInput] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  const defaultCategories = ['Hair Care', 'Skin Care', 'Nails', 'Color & Chemical', 'Accessories'];
  const availableCategories = Array.from(new Set([
    ...defaultCategories,
    ...products.map(p => p.category).filter(Boolean)
  ]));
  const categoriesForFilter = ['All', ...availableCategories];
  const postedInventoryIds = useMemo(
    () => new Set(products.map(product => product.inventoryItemId).filter(Boolean)),
    [products]
  );
  const unpostedInventoryCount = useMemo(
    () => inventoryItems.filter(item => !postedInventoryIds.has(item.id)).length,
    [inventoryItems, postedInventoryIds]
  );
  const filteredInventoryItems = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase();
    return inventoryItems.filter(item => !postedInventoryIds.has(item.id))
      .filter(item => !query || [item.name, item.brand, item.category, item.sku]
        .some(value => value?.toLowerCase().includes(query)));
  }, [inventoryItems, inventorySearch, postedInventoryIds]);

  // Handle Photo Upload (Strict 10MB per image, Max 3 images per product)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const currentImages = formData.images && formData.images.length > 0 
      ? formData.images 
      : (formData.image ? [formData.image] : []);

    const remainingSlots = 3 - currentImages.length;
    if (remainingSlots <= 0) {
      toast.error('Maximum 3 images allowed per product. Please remove an existing image before adding a new one.');
      if (e.target) e.target.value = '';
      return;
    }

    const filesToUpload = Array.from(files).slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast.warning(`Maximum 3 images allowed. Only the first ${remainingSlots} image${remainingSlots > 1 ? 's' : ''} will be uploaded.`);
    }

    // Strict 10MB check on all selected files
    for (const file of filesToUpload) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`Image "${file.name}" exceeds the 10 MB limit. Please select an image under 10MB.`);
        if (e.target) e.target.value = '';
        return;
      }
    }

    setIsUploading(true);
    const uploadedUrls: string[] = [];
    try {
      for (const file of filesToUpload) {
        const result = await uploadImageToCloudinary(file, 'saloniq/admin/products', 'product');
        uploadedUrls.push(result);
      }
      const updated = [...currentImages, ...uploadedUrls].slice(0, 3);
      setFormData(prev => ({
        ...prev,
        images: updated,
        image: updated[0] || ''
      }));
      setImagePreview(updated[0] || '');
      toast.success(`Uploaded ${uploadedUrls.length} image${uploadedUrls.length > 1 ? 's' : ''} successfully.`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Image upload failed.');
    } finally {
      setIsUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!isSalonCloudinaryUrl(trimmed)) { toast.error('Upload this image to the salon Cloudinary account first.'); return; }
    const currentImages = formData.images && formData.images.length > 0 
      ? formData.images 
      : (formData.image ? [formData.image] : []);

    if (currentImages.length >= 3) {
      toast.error('Maximum 3 images allowed per product.');
      return;
    }
    const updated = [...currentImages, trimmed].slice(0, 3);
    setFormData(prev => ({
      ...prev,
      images: updated,
      image: updated[0] || ''
    }));
    setImagePreview(updated[0] || '');
    setUrlInput('');
    toast.success('Image URL added.');
  };

  const handleRemoveImage = (indexToRemove: number) => {
    const currentImages = formData.images && formData.images.length > 0 
      ? formData.images 
      : (formData.image ? [formData.image] : []);
    const updated = currentImages.filter((_, idx) => idx !== indexToRemove);
    setFormData(prev => ({
      ...prev,
      images: updated,
      image: updated[0] || ''
    }));
    setImagePreview(updated[0] || '');
  };

  const openEditModal = (product: StoreProduct) => {
    setSelectedProduct(product);
    const isCustom = !defaultCategories.includes(product.category);
    // Legacy support: preserve all existing images even if product originally had > 3
    const initialImgs = product.images && product.images.length > 0 
      ? product.images 
      : (product.image ? [product.image] : []);

    setFormData({
      name: product.name,
      category: product.category,
      brand: product.brand,
      price: product.price,
      stock: product.stock,
      image: product.image,
      images: initialImgs,
      description: product.description,
      status: product.status
    });
    setIsCustomCategory(isCustom);
    setCustomCategoryInput(isCustom ? product.category : '');
    setImagePreview(product.image || initialImgs[0] || '');
    setUrlInput('');
    setIsEditModalOpen(true);
  };

  const resetForm = () => {
    const defaultImg = '';
    setFormData({
      name: '',
      category: 'Hair Care',
      brand: 'ApplePai',
      price: 499,
      stock: 15,
      image: defaultImg,
      images: [],
      description: '',
      status: 'active'
    });
    setIsCustomCategory(false);
    setCustomCategoryInput('');
    setImagePreview('');
    setUrlInput('');
    setSelectedInventoryItemId(null);
  };

  const selectInventoryProduct = (item: InventoryItem) => {
    const images = item.image ? [item.image] : [];
    setSelectedInventoryItemId(item.id);
    setFormData({
      name: item.name,
      category: item.category || 'Hair Care',
      brand: item.brand || 'Salon Brand',
      price: item.sellingPrice || item.price || 0,
      stock: item.stock,
      image: item.image || '',
      images,
      description: item.description || '',
      status: item.stock > 0 ? 'active' : 'out_of_stock',
    });
    const customCategory = !defaultCategories.includes(item.category);
    setIsCustomCategory(customCategory);
    setCustomCategoryInput(customCategory ? item.category : '');
    setImagePreview(item.image || '');
    setUrlInput('');
    setIsInventoryPickerOpen(false);
    setIsAddModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Please enter product name.');
      return;
    }
    const currentImgs = formData.images && formData.images.length > 0 ? formData.images : (formData.image ? [formData.image] : []);
    if (currentImgs.length > 3) { toast.error('Maximum 3 images allowed per product.'); return; }
    if (currentImgs.some(url => !isSalonCloudinaryUrl(url))) { toast.error('Store images must be in the salon Cloudinary account.'); return; }
    const primaryImg = currentImgs[0] || '';

    setIsPublishingProduct(true);
    try {
      const inventorySource = selectedInventoryItemId
        ? inventoryItems.find(item => item.id === selectedInventoryItemId)
        : undefined;
      await addProduct({
        name: formData.name.trim(),
        category: formData.category,
        brand: formData.brand.trim() || 'Salon Brand',
        price: Number(formData.price) || 0,
        stock: Number(formData.stock) || 0,
        image: primaryImg,
        images: currentImgs.length > 0 ? currentImgs : [primaryImg],
        description: formData.description.trim(),
        status: formData.status,
        inventoryItemId: selectedInventoryItemId,
      }, inventorySource ? {
        id: inventorySource.id,
        sku: inventorySource.sku,
        unit: inventorySource.unit,
        cost: inventorySource.cost,
      } : undefined);
      toast.success(`Published product "${formData.name}" to store! Customers can now purchase it on the public site.`);
      setIsAddModalOpen(false);
      resetForm();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to publish product.');
    } finally {
      setIsPublishingProduct(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !formData.name.trim()) return;

    const currentImgs = formData.images && formData.images.length > 0 ? formData.images : (formData.image ? [formData.image] : []);
    if (currentImgs.length > 3) { toast.error('Maximum 3 images allowed per product.'); return; }
    if (currentImgs.some(url => !isSalonCloudinaryUrl(url))) { toast.error('Store images must be in the salon Cloudinary account.'); return; }
    const primaryImg = currentImgs[0] || formData.image || '';

    try {
    await updateProduct(selectedProduct.id, {
      name: formData.name.trim(),
      category: formData.category,
      brand: formData.brand.trim(),
      price: Number(formData.price),
      stock: Number(formData.stock),
      image: primaryImg,
      images: currentImgs,
      description: formData.description.trim(),
      status: formData.status
    });

    toast.success(`Updated "${formData.name}" in store.`);
    setIsEditModalOpen(false);
    setSelectedProduct(null);
    resetForm();
    }catch(error){toast.error(error instanceof Error?error.message:'Product could not be saved.');}
  };

  const handleDeleteConfirm = () => {
    if (!selectedProduct) return;
    deleteProduct(selectedProduct.id);
    toast.success(`Removed "${selectedProduct.name}" from store.`);
    setIsDeleteModalOpen(false);
    setSelectedProduct(null);
  };

  const handleCreateTaxFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaxName.trim()) {
      toast.error('Please enter a tax/fee name.');
      return;
    }
    const rateNum = Number(newTaxRate);
    if (isNaN(rateNum) || rateNum < 0) {
      toast.error('Rate must be a non-negative number (0 or higher).');
      return;
    }

    try {
      await addTaxFeeConfig({
        name: newTaxName.trim(),
        type: newTaxType,
        rate: rateNum,
        appliesTo: newTaxAppliesTo,
        isActive: newTaxIsActive,
      });
      toast.success(`Added ${newTaxType === 'tax_percentage' ? 'tax' : 'fee'} "${newTaxName}".`);
      setNewTaxName('');
      setNewTaxRate(newTaxType === 'tax_percentage' ? 18 : 50);
      setNewTaxAppliesTo('all');
      setNewTaxIsActive(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to add tax/fee configuration.');
    }
  };

  // Filter products
  const filteredProducts = products.filter(prod => {
    const matchesSearch = prod.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          prod.brand.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || prod.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // Filter orders with pending on top and completed down
  const filteredOrders = useMemo(() => {
    const list = orders.filter(ord => {
      if (orderStatusFilter === 'all') return true;
      return ord.orderStatus === orderStatusFilter;
    });

    const statusPriority: Record<string, number> = {
      pending: 1,
      accepted: 2,
      processing: 3,
      ready_for_pickup: 4,
      completed: 5,
      cancelled: 6,
    };

    return list.sort((a, b) => {
      const priorityA = statusPriority[a.orderStatus] ?? 99;
      const priorityB = statusPriority[b.orderStatus] ?? 99;
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      const timeA = new Date(a.orderDate || 0).getTime();
      const timeB = new Date(b.orderDate || 0).getTime();
      return timeB - timeA;
    });
  }, [orders, orderStatusFilter]);

  // Store Sales Analytics Modal state
  const [isSalesAnalyticsOpen, setIsSalesAnalyticsOpen] = useState(false);
  const [salesTimeframe, setSalesTimeframe] = useState<StoreSalesTimeframe>('daily');
  const [selectedSalesDate, setSelectedSalesDate] = useState<string>(() => businessDay(new Date().toISOString()));
  const [selectedSalesMonth, setSelectedSalesMonth] = useState<string>(() => String(businessCalendarDate().getMonth() + 1).padStart(2, '0'));
  const [selectedSalesYear, setSelectedSalesYear] = useState<string>(() => String(businessCalendarDate().getFullYear()));

  const totalStoreRevenue = useMemo(() => summarizeStoreSales(orders).totalRevenue, [orders]);

  const pendingOrdersCount = orders.filter(o =>
    o.orderStatus === 'pending' ||
    o.orderStatus === 'accepted' ||
    o.orderStatus === 'ready_for_pickup' ||
    o.orderStatus === 'processing'
  ).length;

  const analyticsOrdersToDisplay = useMemo(() => filterStoreOrdersByPeriod(orders, {
    timeframe: salesTimeframe,
    selectedDate: selectedSalesDate,
    selectedMonth: selectedSalesMonth,
    selectedYear: selectedSalesYear,
  }), [orders, salesTimeframe, selectedSalesDate, selectedSalesMonth, selectedSalesYear]);

  const {
    totalRevenue: totalAnalyticsRevenue,
    totalOrders: totalAnalyticsOrders,
    averageOrderValue: avgOrderValue,
    completedPayments: completedPaymentsCount,
    topSellingProducts,
  } = useMemo(() => summarizeStoreSales(analyticsOrdersToDisplay), [analyticsOrdersToDisplay]);

  const availableSalesYears = useMemo(() => {
    const years = new Set<string>([String(businessCalendarDate().getFullYear())]);
    orders.forEach((order) => {
      const year = businessDay(order.orderDate).slice(0, 4);
      if (/^\d{4}$/.test(year)) years.add(year);
    });
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [orders]);

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col gap-5 bg-card/60 dark:bg-card/40 p-5 rounded-xl border-2 border-slate-300 dark:border-slate-700 shadow-md">
        <div className="flex flex-col xl:flex-row xl:items-baseline gap-1.5 xl:gap-4 min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2 shrink-0">
            <StoreIcon className="h-6 w-6 text-amber-500" />
            Salon Store & Orders Panel
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-3xl">
            Post products to your online salon shop and manage customer orders placed from the public side.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3 w-full">
          <Button
            onClick={() => setIsTaxModalOpen(true)}
            variant="outline"
            className="w-full justify-center border-indigo-500/40 text-indigo-600 dark:text-indigo-400 font-semibold text-xs sm:text-sm hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
          >
            <Receipt className="h-4 w-4 mr-1.5 shrink-0" />
            <span>Taxes & Fees ({taxFeeConfigs.filter(c => c.isActive).length} Active)</span>
          </Button>

          <Button
            onClick={() => window.open('/products', '_blank')}
            variant="outline"
            className="w-full justify-center border-amber-500/40 text-amber-600 dark:text-amber-400 font-semibold text-xs sm:text-sm hover:bg-amber-50 dark:hover:bg-amber-950/30"
          >
            <Globe2 className="h-4 w-4 mr-1.5 shrink-0" />
            <span>View Public Store</span>
          </Button>

          <Button
            onClick={() => {
              setInventorySearch('');
              setIsInventoryPickerOpen(true);
            }}
            variant="outline"
            className="w-full justify-center border-emerald-500/50 text-emerald-700 dark:text-emerald-400 font-semibold text-xs sm:text-sm hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            <Boxes className="h-4 w-4 mr-1.5 shrink-0" />
            <span>Post from Inventory</span>
          </Button>

          <Button
            onClick={() => {
              resetForm();
              setIsAddModalOpen(true);
            }}
            className="w-full justify-center bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm shadow-md shadow-amber-500/20"
          >
            <Plus className="h-4 w-4 mr-1.5 shrink-0" />
            <span>Create New Product</span>
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Store Products Posted -> Routes to Posted Products Catalog tab */}
        <Card 
          onClick={() => setActiveTab('products')} 
          className={cn(
            "border-2 border-slate-300 dark:border-slate-700 shadow-md bg-card cursor-pointer transition-all hover:shadow-lg hover:border-blue-500/50 group",
            activeTab === 'products' && "ring-2 ring-blue-500/40 border-blue-500/50"
          )}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium flex items-center gap-1 group-hover:text-blue-600 transition-colors">
                Store Products Posted
                <ChevronRight className="h-3 w-3 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
              </p>
              <h3 className="text-xl font-extrabold text-foreground mt-0.5">{products.length} Items</h3>
              <p className="text-[11px] text-emerald-600 font-semibold mt-1 flex items-center gap-1">
                <span>Live on Public Store</span>
                <span className="text-[10px] text-muted-foreground font-normal">(Click to View Catalog)</span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600 group-hover:scale-105 transition-transform">
              <ShoppingBag className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Active Customer Orders -> Routes to Customer Orders tab */}
        <Card 
          onClick={() => setActiveTab('orders')} 
          className={cn(
            "border-2 border-amber-500/60 bg-amber-50/30 dark:bg-amber-950/20 shadow-md cursor-pointer transition-all hover:shadow-lg hover:border-amber-500/80 group",
            activeTab === 'orders' && "ring-2 ring-amber-500/50 border-amber-500"
          )}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1 group-hover:text-amber-600 transition-colors">
                Active Customer Orders
                <ChevronRight className="h-3 w-3 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
              </p>
              <h3 className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">{pendingOrdersCount} Orders</h3>
              <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-1 flex items-center gap-1">
                <span>Needs fulfill / delivery</span>
                <span className="text-[10px] font-bold text-amber-600">(Click to View Orders)</span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center text-amber-600 group-hover:scale-105 transition-transform">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Total Store Sales -> Opens Store Sales Analytics Dialog */}
        <Card 
          onClick={() => setIsSalesAnalyticsOpen(true)} 
          className="border-2 border-emerald-500/60 bg-emerald-50/20 dark:bg-emerald-950/20 shadow-md cursor-pointer transition-all hover:shadow-lg hover:border-emerald-500/80 group"
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 group-hover:text-emerald-600 transition-colors">
                Total Store Sales
                <BarChart3 className="h-3.5 w-3.5 ml-0.5 text-emerald-500" />
              </p>
              <h3 className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                ₹{totalStoreRevenue.toLocaleString('en-IN')}
              </h3>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-1 flex items-center gap-1 font-semibold">
                <span>Analytics Report</span>
                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">(Daily / Monthly / Yearly)</span>
                <ChevronRight className="h-3 w-3" />
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center text-emerald-600 group-hover:scale-105 transition-transform">
              <DollarSign className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="products" value={activeTab} onValueChange={(val: typeof activeTab) => setActiveTab(val)} className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b-2 border-slate-300 dark:border-slate-700 pb-3 lg:sticky lg:top-[60px] lg:z-30 lg:bg-background/95 lg:backdrop-blur-md lg:px-2 lg:pt-2 lg:-mx-2 lg:rounded-b-xl lg:shadow-sm">
          <TabsList className="bg-muted/60 p-1 border-2 border-slate-300 dark:border-slate-700">
            <TabsTrigger value="products" className="text-xs sm:text-sm font-semibold flex items-center gap-1.5">
              <ShoppingBag className="h-4 w-4" />
              <span>Posted Products Catalog ({products.length})</span>
            </TabsTrigger>
            <TabsTrigger value="orders" className="text-xs sm:text-sm font-semibold flex items-center gap-1.5 data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950">
              <Package className="h-4 w-4" />
              <span>Customer Orders ({orders.length})</span>
              {pendingOrdersCount > 0 && (
                <Badge className="ml-1 bg-rose-500 text-white text-[10px] font-extrabold px-1.5 py-0.2">
                  {pendingOrdersCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {activeTab === 'products' && (
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search store products..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="pl-8 h-8 text-xs w-[160px] sm:w-[200px]"
                />
              </div>

              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="h-8 text-xs w-[130px]">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  {categoriesForFilter.map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {activeTab === 'orders' && (
            <Select value={orderStatusFilter} onValueChange={(val: typeof orderStatusFilter) => setOrderStatusFilter(val)}>
              <SelectTrigger className="h-8 text-xs w-[150px]">
                <SelectValue placeholder="Filter by Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Orders</SelectItem>
                <SelectItem value="pending">Order Pending</SelectItem>
                <SelectItem value="accepted">Order Accepted</SelectItem>
                <SelectItem value="ready_for_pickup">Ready for Pickup</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Order Cancelled</SelectItem>
                <SelectItem value="processing">Processing (Legacy)</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Tab 1: Posted Products Management */}
        <TabsContent value="products" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProducts.map(product => (
              <Card key={product.id} className="border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between bg-card">
                <div>
                  <div className="relative h-44 w-full bg-muted/30 overflow-hidden">
                    {product.image && <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />}
                    <Badge className="absolute top-2 left-2 bg-slate-950/80 text-amber-400 text-[10px] border-amber-500/30">
                      {product.brand}
                    </Badge>
                    <Badge className={cn("absolute top-2 right-2 text-[10px] font-bold", 
                      product.status === 'active' ? "bg-emerald-600 text-white" : 
                      product.status === 'out_of_stock' ? "bg-rose-600 text-white" : "bg-muted text-muted-foreground")}>
                      {product.status === 'active' ? 'Live on Store' : product.status === 'out_of_stock' ? 'Out of Stock' : 'Draft'}
                    </Badge>
                  </div>

                  <CardContent className="p-4 space-y-2">
                    <div>
                      <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">{product.category}</span>
                      <h4 className="font-bold text-base text-foreground line-clamp-1">{product.name}</h4>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{product.description}</p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border/40">
                      <div>
                        <span className="text-[10px] text-muted-foreground block">Stock</span>
                        <span className="font-bold text-xs text-foreground">{product.stock} units</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-muted-foreground block">Selling Price</span>
                        <span className="font-extrabold text-amber-600 dark:text-amber-400 text-base">₹{product.price.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </CardContent>
                </div>

                <CardFooter className="p-3 bg-muted/20 border-t border-border/40 flex items-center justify-between gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditModal(product)}
                    className="flex-1 text-xs h-8 font-semibold"
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit Product
                  </Button>

                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      setSelectedProduct(product);
                      setIsDeleteModalOpen(true);
                    }}
                    className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Tab 2: Customer Orders Management */}
        <TabsContent value="orders" className="space-y-4">
          {filteredOrders.length === 0 ? (
            <div className="text-center py-12 border border-dashed rounded-xl p-8 bg-card">
              <Package className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-60" />
              <h3 className="font-bold text-foreground text-base">No Customer Orders Found</h3>
              <p className="text-xs text-muted-foreground mt-1">Orders placed by customers on the public store will automatically appear here in real-time.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map(order => {
                const statusBadgeStyle = 
                  order.orderStatus === 'completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300' :
                  order.orderStatus === 'accepted' ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-300' :
                  order.orderStatus === 'ready_for_pickup' ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-300' :
                  order.orderStatus === 'processing' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300' :
                  order.orderStatus === 'cancelled' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300' :
                  'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300';

                const statusLabel =
                  order.orderStatus === 'ready_for_pickup' ? 'READY FOR PICKUP' :
                  order.orderStatus === 'accepted' ? 'ORDER ACCEPTED' :
                  order.orderStatus === 'completed' ? 'COMPLETED' :
                  order.orderStatus === 'cancelled' ? 'ORDER CANCELLED' :
                  order.orderStatus === 'processing' ? 'PROCESSING' :
                  'ORDER PENDING';

                return (
                  <Card key={order.id} className="border-border/70 shadow-xs bg-card overflow-hidden">
                    <CardHeader className="p-4 pb-3 bg-muted/30 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className="font-mono font-extrabold text-xs bg-background">
                          {order.orderNumber}
                        </Badge>
                        <div>
                          <h4 className="font-bold text-sm text-foreground">{order.customerName}</h4>
                          <p className="text-xs text-muted-foreground">{order.customerPhone} • Placed on {order.orderDate}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <Badge className={cn('text-xs font-bold px-2.5 py-0.5 border', statusBadgeStyle)}>
                          {statusLabel}
                        </Badge>

                        {/* Order Status Update Dropdown */}
                        <Select 
                          value={order.orderStatus} 
                          disabled={updatingOrderId === order.id}
                          onValueChange={async (val: StoreOrder['orderStatus']) => {
                            setUpdatingOrderId(order.id);
                            try {
                              await updateOrderStatus(order.id, val);
                              toast.success(`Updated order #${order.orderNumber} status to "${val.toUpperCase()}".`);
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : 'Failed to update order status.');
                            } finally {
                              setUpdatingOrderId(null);
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs w-[145px] font-semibold bg-background">
                            <SelectValue placeholder="Update status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pending">Order Pending</SelectItem>
                            <SelectItem value="accepted">Order Accepted</SelectItem>
                            <SelectItem value="ready_for_pickup">Ready for Pickup</SelectItem>
                            <SelectItem value="completed">Completed</SelectItem>
                            <SelectItem value="cancelled">Order Cancelled</SelectItem>
                            <SelectItem value="processing">Processing (Legacy)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </CardHeader>

                    <CardContent className="p-4 space-y-3">
                      {/* Purchased Items List */}
                      <div className="divide-y divide-border/30">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                              <img src={item.productImage} alt={item.productName} className="w-10 h-10 rounded-md object-cover border bg-muted" />
                              <div>
                                <p className="font-bold text-foreground text-xs">{item.productName}</p>
                                <p className="text-[11px] text-muted-foreground">Qty: {item.quantity} × ₹{item.price.toLocaleString('en-IN')}</p>
                              </div>
                            </div>
                            <span className="font-bold text-foreground">₹{(item.price * item.quantity).toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                      </div>

                      {/* Order Summary, Breakdown & Delivery Details */}
                      <div className="pt-3 border-t border-border/40 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-muted/20 p-3 rounded-lg">
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-medium">Delivery Method</span>
                          <span className="font-semibold text-foreground flex items-center gap-1 mt-0.5">
                            {order.deliveryType === 'delivery' ? <Truck className="h-3.5 w-3.5 text-amber-500" /> : <MapPin className="h-3.5 w-3.5 text-blue-500" />}
                            {order.deliveryType === 'delivery' ? 'Home Delivery' : 'Salon Pickup'}
                          </span>
                          {order.address && <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">{order.address}</p>}
                        </div>

                        <div>
                          <span className="text-[10px] text-muted-foreground block font-medium">Payment Info</span>
                          <span className="font-semibold text-foreground uppercase">{order.paymentMethod}</span>
                          <Badge variant="outline" className={cn("ml-2 text-[10px] py-0", order.paymentStatus === 'completed' ? "bg-emerald-50 text-emerald-600 border-emerald-200" : "bg-amber-50 text-amber-600 border-amber-200")}>
                            {order.paymentStatus}
                          </Badge>
                          {order.notes && <p className="text-[10px] text-muted-foreground mt-1 italic">Note: {order.notes}</p>}
                        </div>

                        <div className="space-y-1">
                          <span className="text-[10px] text-muted-foreground block font-medium">Price Breakdown</span>
                          <div className="text-[11px] space-y-0.5">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Subtotal:</span>
                              <span className="font-semibold">₹{(order.subtotalAmount ?? order.items.reduce((acc, i) => acc + i.price * i.quantity, 0)).toLocaleString('en-IN')}</span>
                            </div>
                            {order.taxDetails && order.taxDetails.length > 0 ? (
                              order.taxDetails.map((t, idx) => (
                                <div key={idx} className="flex justify-between text-muted-foreground text-[10px]">
                                  <span>{t.name} ({t.rate}%):</span>
                                  <span>₹{t.amount.toLocaleString('en-IN')}</span>
                                </div>
                              ))
                            ) : (order.taxAmount ?? 0) > 0 ? (
                              <div className="flex justify-between text-muted-foreground text-[10px]">
                                <span>Taxes:</span>
                                <span>₹{(order.taxAmount ?? 0).toLocaleString('en-IN')}</span>
                              </div>
                            ) : null}
                            {order.feeDetails && order.feeDetails.length > 0 ? (
                              order.feeDetails.map((f, idx) => (
                                <div key={idx} className="flex justify-between text-muted-foreground text-[10px]">
                                  <span>{f.name}:</span>
                                  <span>₹{f.amount.toLocaleString('en-IN')}</span>
                                </div>
                              ))
                            ) : (order.feeAmount ?? 0) > 0 ? (
                              <div className="flex justify-between text-muted-foreground text-[10px]">
                                <span>Fees:</span>
                                <span>₹{(order.feeAmount ?? 0).toLocaleString('en-IN')}</span>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-right flex flex-col justify-end">
                          <span className="text-[10px] text-muted-foreground block font-medium">Total Amount</span>
                          <span className="font-extrabold text-amber-600 dark:text-amber-400 text-lg">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Inventory product picker */}
      <Dialog open={isInventoryPickerOpen} onOpenChange={setIsInventoryPickerOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-5 pt-5 pb-4 border-b bg-emerald-50/60 dark:bg-emerald-950/20">
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Boxes className="h-5 w-5 text-emerald-600" />
              Post from Inventory
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select a branch inventory product. Its details and live stock will stay connected to the public store listing.
            </DialogDescription>
          </DialogHeader>

          <div className="px-5 pt-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={inventorySearch}
                onChange={event => setInventorySearch(event.target.value)}
                placeholder="Search inventory by product, brand, category, or SKU..."
                className="pl-9 text-sm"
                autoFocus
              />
            </div>
          </div>

          <div className="px-5 pb-5 pt-3 overflow-y-auto space-y-2">
            {filteredInventoryItems.length === 0 ? (
              <div className="py-12 text-center border border-dashed rounded-xl">
                <Package className="h-8 w-8 mx-auto text-muted-foreground/60 mb-2" />
                <p className="text-sm font-semibold">
                  {inventoryItems.length > 0 && unpostedInventoryCount === 0 ? 'All inventory products are already posted' : 'No inventory products found'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {inventoryItems.length > 0 && unpostedInventoryCount === 0
                    ? 'Add a new product to this branch inventory to publish another store item.'
                    : 'Add products to this branch inventory or change your search.'}
                </p>
              </div>
            ) : filteredInventoryItems.map(item => {
              return (
                <div key={item.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 hover:border-emerald-500/50 transition-colors">
                  <div className="h-14 w-14 rounded-lg bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                    {item.image ? <img src={item.image} alt="" className="h-full w-full object-cover" /> : <Package className="h-5 w-5 text-muted-foreground" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold truncate">{item.name}</p>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{item.brand || 'No brand'} · {item.category}</p>
                    <div className="flex items-center gap-3 mt-1 text-[11px]">
                      <span className={item.stock > 0 ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-red-600'}>
                        {item.stock} {item.unit || 'units'} available
                      </span>
                      <span className="text-muted-foreground">₹{Number(item.sellingPrice || item.price || 0).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => selectInventoryProduct(item)}
                    className="shrink-0 text-xs font-semibold"
                  >
                    Select <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal 1: Add Store Product */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-amber-500" />
              Post Product to Store
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedInventoryItemId
                ? 'Review the inventory details and set the public selling price before publishing.'
                : 'Upload photo and details to list this item on the public customer store.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddSubmit} className="space-y-4 pt-2">
            {selectedInventoryItemId && (
              <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900 px-3 py-2.5">
                <Boxes className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Linked to branch inventory</p>
                  <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">Stock stays synchronized. Completed orders deduct this inventory item automatically.</p>
                </div>
              </div>
            )}
            <div>
              <Label className="text-xs font-bold">Product Title *</Label>
              <Input
                placeholder="e.g. Keratin Smooth Hair Care Kit"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="text-xs mt-1"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Category</Label>
                <Select 
                  value={isCustomCategory ? '__custom__' : formData.category} 
                  onValueChange={val => {
                    if (val === '__custom__') {
                      setIsCustomCategory(true);
                      setFormData(prev => ({ ...prev, category: customCategoryInput || '' }));
                    } else {
                      setIsCustomCategory(false);
                      setFormData(prev => ({ ...prev, category: val }));
                    }
                  }}
                >
                  <SelectTrigger className="text-xs mt-1"><SelectValue placeholder="Select Category" /></SelectTrigger>
                  <SelectContent>
                    {availableCategories.map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                    <SelectItem value="__custom__" className="text-amber-600 font-bold dark:text-amber-400">+ Add Custom Category...</SelectItem>
                  </SelectContent>
                </Select>
                {isCustomCategory && (
                  <Input
                    placeholder="Enter custom category..."
                    value={customCategoryInput}
                    onChange={e => {
                      setCustomCategoryInput(e.target.value);
                      setFormData(prev => ({ ...prev, category: e.target.value }));
                    }}
                    className="text-xs mt-1.5 border-amber-500/50 focus:border-amber-500"
                    required
                  />
                )}
              </div>

              <div>
                <Label className="text-xs font-bold">Brand</Label>
                <Input
                  placeholder="e.g. ApplePai"
                  value={formData.brand}
                  onChange={e => setFormData({ ...formData, brand: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-bold">Price (₹) *</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.price}
                  onChange={e => setFormData({ ...formData, price: parseInt(e.target.value) || 0 })}
                  className="text-xs mt-1 font-bold text-amber-600"
                  required
                />
              </div>

              <div>
                <Label className="text-xs font-bold">{selectedInventoryItemId ? 'Inventory Stock' : 'Stock Qty'}</Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.stock}
                  onChange={e => setFormData({ ...formData, stock: parseInt(e.target.value) || 0 })}
                  className="text-xs mt-1"
                  disabled={Boolean(selectedInventoryItemId)}
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Status</Label>
                <Select value={formData.status} onValueChange={(val: typeof formData.status) => setFormData({ ...formData, status: val })}>
                  <SelectTrigger className="text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active (Live)</SelectItem>
                    <SelectItem value="out_of_stock">Out of Stock</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Photo Upload Option (Max 3 images, Max 10MB each) */}
            <div className="space-y-3 border-t pt-3 border-border/40">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4 text-amber-500" />
                  Product Images (Max 3, up to 10MB each)
                </Label>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  (formData.images?.length || 0) >= 3 
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400' 
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {formData.images?.length || 0} / 3 images
                </span>
              </div>

              {/* Thumbnail Gallery */}
              <div className="grid grid-cols-3 gap-2.5">
                {(formData.images || []).map((imgUrl, idx) => (
                  <div key={`${imgUrl}-${idx}`} className="relative group rounded-lg border bg-muted/40 aspect-square overflow-hidden flex items-center justify-center">
                    <img src={imgUrl} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 bg-amber-500 text-slate-950 text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs">
                        Primary
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="absolute top-1 right-1 bg-red-600/90 hover:bg-red-600 text-white p-1 rounded-md opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity shadow-xs"
                      title="Remove image"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}

                {/* Upload Slot if less than 3 */}
                {(formData.images?.length || 0) < 3 && (
                  <label
                    htmlFor="store-product-photo-add"
                    className={`cursor-pointer rounded-lg border-2 border-dashed border-amber-500/40 hover:border-amber-500 bg-amber-500/5 hover:bg-amber-500/10 flex flex-col items-center justify-center aspect-square transition-all ${
                      isUploading ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="h-5 w-5 text-amber-500 mb-1" />
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 text-center px-1">
                      {isUploading ? 'Uploading...' : `Add Photo (${(formData.images?.length || 0)}/3)`}
                    </span>
                    <span className="text-[9px] text-muted-foreground">Max 10MB</span>
                  </label>
                )}
              </div>

              <input 
                type="file" 
                accept="image/*"
                multiple
                onChange={handleImageUpload}
                disabled={isUploading || (formData.images?.length || 0) >= 3}
                className="hidden" 
                id="store-product-photo-add"
              />
              <ImageUploadHint kind="product" />

              {/* Add by URL input */}
              {(formData.images?.length || 0) < 3 && (
                <div className="flex gap-2 pt-1">
                  <Input
                    placeholder="or paste image URL..."
                    value={urlInput}
                    onChange={e => setUrlInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImageUrl();
                      }
                    }}
                    className="text-xs h-8 flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddImageUrl}
                    className="text-xs h-8 px-3 font-semibold"
                  >
                    Add URL
                  </Button>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-bold">Product Description</Label>
              <Textarea
                placeholder="Details, ingredients, or usage instructions..."
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                className="text-xs mt-1 h-20"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAddModalOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={isPublishingProduct} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                {isPublishingProduct ? 'Publishing...' : 'Publish Product to Store'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Edit Store Product */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Pencil className="h-5 w-5 text-amber-500" />
              Edit Store Product
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold">Product Title *</Label>
              <Input
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="text-xs mt-1"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Category</Label>
                <Select 
                  value={isCustomCategory ? '__custom__' : formData.category} 
                  onValueChange={val => {
                    if (val === '__custom__') {
                      setIsCustomCategory(true);
                      setFormData(prev => ({ ...prev, category: customCategoryInput || '' }));
                    } else {
                      setIsCustomCategory(false);
                      setFormData(prev => ({ ...prev, category: val }));
                    }
                  }}
                >
                  <SelectTrigger className="text-xs mt-1"><SelectValue placeholder="Select Category" /></SelectTrigger>
                  <SelectContent>
                    {availableCategories.map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                    <SelectItem value="__custom__" className="text-amber-600 font-bold dark:text-amber-400">+ Add Custom Category...</SelectItem>
                  </SelectContent>
                </Select>
                {isCustomCategory && (
                  <Input
                    placeholder="Enter custom category..."
                    value={customCategoryInput}
                    onChange={e => {
                      setCustomCategoryInput(e.target.value);
                      setFormData(prev => ({ ...prev, category: e.target.value }));
                    }}
                    className="text-xs mt-1.5 border-amber-500/50 focus:border-amber-500"
                    required
                  />
                )}
              </div>

              <div>
                <Label className="text-xs font-bold">Brand</Label>
                <Input
                  value={formData.brand}
                  onChange={e => setFormData({ ...formData, brand: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-bold">Price (₹)</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.price}
                  onChange={e => setFormData({ ...formData, price: parseInt(e.target.value) || 0 })}
                  className="text-xs mt-1 font-bold text-amber-600"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">{selectedProduct?.inventoryItemId ? 'Inventory Stock' : 'Stock Qty'}</Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.stock}
                  onChange={e => setFormData({ ...formData, stock: parseInt(e.target.value) || 0 })}
                  className="text-xs mt-1"
                  disabled={Boolean(selectedProduct?.inventoryItemId)}
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Status</Label>
                <Select value={formData.status} onValueChange={(val: typeof formData.status) => setFormData({ ...formData, status: val })}>
                  <SelectTrigger className="text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active (Live)</SelectItem>
                    <SelectItem value="out_of_stock">Out of Stock</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Photo Upload in Edit (Max 3 images, Max 10MB each) */}
            <div className="space-y-3 border-t pt-3 border-border/40">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4 text-amber-500" />
                  Product Images (Max 3, up to 10MB each)
                </Label>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  (formData.images?.length || 0) >= 3 
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400' 
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {(formData.images?.length || 0) > 3 
                    ? `Legacy: ${formData.images?.length} images` 
                    : `${formData.images?.length || 0} / 3 images`}
                </span>
              </div>

              {/* Thumbnail Gallery */}
              <div className="grid grid-cols-3 gap-2.5">
                {(formData.images || []).map((imgUrl, idx) => (
                  <div key={`${imgUrl}-${idx}`} className="relative group rounded-lg border bg-muted/40 aspect-square overflow-hidden flex items-center justify-center">
                    <img src={imgUrl} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 bg-amber-500 text-slate-950 text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs">
                        Primary
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="absolute top-1 right-1 bg-red-600/90 hover:bg-red-600 text-white p-1 rounded-md opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity shadow-xs"
                      title="Remove image"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}

                {/* Upload Slot if less than 3 */}
                {(formData.images?.length || 0) < 3 && (
                  <label
                    htmlFor="edit-store-photo"
                    className={`cursor-pointer rounded-lg border-2 border-dashed border-amber-500/40 hover:border-amber-500 bg-amber-500/5 hover:bg-amber-500/10 flex flex-col items-center justify-center aspect-square transition-all ${
                      isUploading ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="h-5 w-5 text-amber-500 mb-1" />
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 text-center px-1">
                      {isUploading ? 'Uploading...' : `Add Photo (${(formData.images?.length || 0)}/3)`}
                    </span>
                    <span className="text-[9px] text-muted-foreground">Max 10MB</span>
                  </label>
                )}
              </div>

              <input 
                type="file" 
                accept="image/*"
                multiple
                onChange={handleImageUpload}
                disabled={isUploading || (formData.images?.length || 0) >= 3}
                className="hidden" 
                id="edit-store-photo"
              />
              <ImageUploadHint kind="product" />

              {/* Add by URL input */}
              {(formData.images?.length || 0) < 3 && (
                <div className="flex gap-2 pt-1">
                  <Input
                    placeholder="or paste image URL..."
                    value={urlInput}
                    onChange={e => setUrlInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImageUrl();
                      }
                    }}
                    className="text-xs h-8 flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddImageUrl}
                    className="text-xs h-8 px-3 font-semibold"
                  >
                    Add URL
                  </Button>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-bold">Description</Label>
              <Textarea
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                className="text-xs mt-1 h-20"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 3: Delete Confirmation */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" /> Delete Product
            </DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to remove "{selectedProduct?.name}" from store?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button variant="outline" size="sm" onClick={() => setIsDeleteModalOpen(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteConfirm}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 4: Store Sales Analytics & Reports */}
      <Dialog open={isSalesAnalyticsOpen} onOpenChange={setIsSalesAnalyticsOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 border-border/80 bg-card shadow-2xl">
          <DialogHeader className="border-b pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 grid place-items-center text-emerald-600">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                    Store Sales Analytics & Revenue Reports
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    Analyze daily, monthly, and yearly online salon store performance, revenue trends, and top products.
                  </DialogDescription>
                </div>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-6 pt-2">
            {/* Timeframe & Date Selector Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-4 rounded-xl bg-muted/40 border border-border/60">
              <div className="flex items-center gap-2">
                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Analytics Period:</Label>
                <div className="flex bg-background border border-border/60 rounded-lg p-1 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setSalesTimeframe('daily')}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer",
                      salesTimeframe === 'daily' ? "bg-amber-500 text-slate-950 shadow-xs" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalesTimeframe('monthly')}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer",
                      salesTimeframe === 'monthly' ? "bg-amber-500 text-slate-950 shadow-xs" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalesTimeframe('yearly')}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer",
                      salesTimeframe === 'yearly' ? "bg-amber-500 text-slate-950 shadow-xs" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Yearly
                  </button>
                </div>
              </div>

              {/* Date / Month / Year Specific Controls */}
              <div className="flex items-center gap-2">
                {salesTimeframe === 'daily' && (
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-semibold">Select Date:</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 bg-background border-border/60 text-foreground font-semibold text-xs px-3 shadow-xs hover:border-amber-500/50 cursor-pointer"
                        >
                          <CalendarDays className="h-3.5 w-3.5 mr-2 text-amber-500" />
                          {selectedSalesDate ? format(new Date(selectedSalesDate + 'T00:00:00'), 'EEE, dd MMM yyyy') : 'Select Date'}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-2 border border-border/80 shadow-2xl rounded-2xl bg-card z-50" align="end">
                        <ThemeCalendar
                          mode="single"
                          selected={selectedSalesDate ? new Date(selectedSalesDate + 'T00:00:00') : undefined}
                          onSelect={(date) => {
                            if (date) {
                              const yyyy = date.getFullYear();
                              const mm = String(date.getMonth() + 1).padStart(2, '0');
                              const dd = String(date.getDate()).padStart(2, '0');
                              setSelectedSalesDate(`${yyyy}-${mm}-${dd}`);
                            }
                          }}
                          initialFocus
                          className="p-1"
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                )}

                {salesTimeframe === 'monthly' && (
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-semibold font-medium">Select Month & Year:</Label>
                    <Select value={selectedSalesMonth} onValueChange={setSelectedSalesMonth}>
                      <SelectTrigger className="h-9 text-xs w-32 bg-background border-border/60 rounded-lg font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="01">January</SelectItem>
                        <SelectItem value="02">February</SelectItem>
                        <SelectItem value="03">March</SelectItem>
                        <SelectItem value="04">April</SelectItem>
                        <SelectItem value="05">May</SelectItem>
                        <SelectItem value="06">June</SelectItem>
                        <SelectItem value="07">July</SelectItem>
                        <SelectItem value="08">August</SelectItem>
                        <SelectItem value="09">September</SelectItem>
                        <SelectItem value="10">October</SelectItem>
                        <SelectItem value="11">November</SelectItem>
                        <SelectItem value="12">December</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={selectedSalesYear} onValueChange={setSelectedSalesYear}>
                      <SelectTrigger className="h-9 text-xs w-24 bg-background border-border/60 rounded-lg font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableSalesYears.map((year) => <SelectItem key={year} value={year}>{year}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {salesTimeframe === 'yearly' && (
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-semibold">Select Year:</Label>
                    <Select value={selectedSalesYear} onValueChange={setSelectedSalesYear}>
                      <SelectTrigger className="h-9 text-xs w-28 bg-background border-border/60 rounded-lg font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableSalesYears.map((year) => <SelectItem key={year} value={year}>{year}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {/* KPI Overview Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Card className="border-emerald-500/30 bg-emerald-500/5 p-4 space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Sales Revenue</p>
                <h4 className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  ₹{totalAnalyticsRevenue.toLocaleString('en-IN')}
                </h4>
                <p className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" /> {salesTimeframe.toUpperCase()} PERFORMANCE
                </p>
              </Card>

              <Card className="border-blue-500/30 bg-blue-500/5 p-4 space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Orders Placed</p>
                <h4 className="text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                  {totalAnalyticsOrders} {totalAnalyticsOrders === 1 ? 'Order' : 'Orders'}
                </h4>
                <p className="text-[10px] text-blue-600 font-semibold">Customer Store Purchases</p>
              </Card>

              <Card className="border-purple-500/30 bg-purple-500/5 p-4 space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Avg Order Value (AOV)</p>
                <h4 className="text-2xl font-extrabold text-purple-600 dark:text-purple-400">
                  ₹{avgOrderValue.toLocaleString('en-IN')}
                </h4>
                <p className="text-[10px] text-purple-600 font-semibold">Revenue / Order</p>
              </Card>

              <Card className="border-amber-500/30 bg-amber-500/5 p-4 space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Completed Payments</p>
                <h4 className="text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                  {completedPaymentsCount}/{totalAnalyticsOrders}
                </h4>
                <p className="text-[10px] text-amber-600 font-semibold">Online / Cash Paid</p>
              </Card>
            </div>

            {/* Top Selling Products & Order History Split */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              {/* Top Selling Products */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-amber-500" />
                  Top Performing Store Products
                </h3>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {topSellingProducts.length > 0 ? (
                    topSellingProducts.map((prod, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-card border border-border/60 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <img src={prod.image} alt={prod.name} className="w-9 h-9 rounded-lg object-cover" />
                          <div className="min-w-0">
                            <p className="font-bold truncate text-foreground">{prod.name}</p>
                            <p className="text-muted-foreground text-[11px]">{prod.quantity} {prod.quantity === 1 ? 'unit sold' : 'units sold'}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-extrabold text-emerald-600 dark:text-emerald-400">₹{prod.revenue}</p>
                          <Badge variant="outline" className="text-[9px] border-emerald-500/30 text-emerald-600">Top Seller #{idx + 1}</Badge>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-6 text-center rounded-xl bg-muted/20 border border-border/40 text-xs text-muted-foreground">
                      No product sales recorded for this period.
                    </div>
                  )}
                </div>
              </div>

              {/* Detailed Orders Breakdown */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-500" />
                  Orders Log ({salesTimeframe.toUpperCase()})
                </h3>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {analyticsOrdersToDisplay.length > 0 ? (
                    analyticsOrdersToDisplay.map((ord) => (
                      <div key={ord.id} className="p-3 rounded-xl bg-card border border-border/60 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-foreground">{ord.orderNumber}</span>
                          <Badge className={cn(
                            "text-[10px] capitalize border-none font-bold",
                            ord.paymentStatus === 'completed' ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"
                          )}>
                            {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus}
                          </Badge>
                        </div>
                        <div className="flex justify-between text-muted-foreground text-[11px]">
                          <span>Customer: <strong className="text-foreground">{ord.customerName}</strong></span>
                          <span>Date: <strong className="text-foreground">{ord.orderDate}</strong></span>
                        </div>
                        <div className="flex justify-between items-center pt-1 border-t border-border/40 font-bold text-xs">
                          <span className="text-muted-foreground text-[11px]">{ord.items.length} item(s)</span>
                          <span className="text-emerald-600 dark:text-emerald-400">₹{ord.totalAmount}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-6 text-center rounded-xl bg-muted/20 border border-border/40 text-xs text-muted-foreground">
                      No orders found for the selected {salesTimeframe} timeframe.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t pt-4">
            <Button
              onClick={() => setIsSalesAnalyticsOpen(false)}
              className="w-full sm:w-auto bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl cursor-pointer"
            >
              Close Analytics Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 5: Tax & Fee Management Dialog */}
      <Dialog open={isTaxModalOpen} onOpenChange={setIsTaxModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Receipt className="h-5 w-5 text-indigo-500" />
              Tax & Fee Management
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure percentage-based taxes (e.g. GST) and fixed fees (e.g. delivery fee) applied dynamically to customer store orders.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 pt-2">
            {/* Existing Configurations Table/List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Configured Taxes & Fees ({taxFeeConfigs.length})
                </h4>
                <Badge variant="outline" className="text-[10px] text-indigo-600 border-indigo-300">
                  {taxFeeConfigs.filter(c => c.isActive).length} Active
                </Badge>
              </div>

              {taxFeeConfigs.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-muted/20 border border-border/40 text-xs text-muted-foreground">
                  No taxes or fees configured. Orders will have no additional charges.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {taxFeeConfigs.map(config => (
                    <div
                      key={config.id}
                      className={cn(
                        "flex items-center justify-between p-3 rounded-xl border text-xs transition-colors",
                        config.isActive ? "bg-card border-border/70" : "bg-muted/30 border-border/40 opacity-70"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0",
                          config.type === 'tax_percentage' ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        )}>
                          {config.type === 'tax_percentage' ? <Percent className="h-4 w-4" /> : '₹'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-foreground">{config.name}</span>
                            <Badge className={cn("text-[9px] px-1.5 py-0", config.type === 'tax_percentage' ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300")}>
                              {config.type === 'tax_percentage' ? 'Percentage Tax' : 'Fixed Fee'}
                            </Badge>
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 text-muted-foreground">
                              {config.appliesTo === 'delivery' ? 'Delivery Only' : config.appliesTo === 'pickup' ? 'Pickup Only' : 'All Orders'}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Rate: <strong className="text-foreground">{config.type === 'tax_percentage' ? `${config.rate}%` : `₹${config.rate}`}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleTaxFeeConfig(config.id, !config.isActive)}
                          className={cn("h-8 text-xs font-semibold gap-1", config.isActive ? "text-emerald-600 hover:text-emerald-700" : "text-muted-foreground hover:text-foreground")}
                          title={config.isActive ? "Disable this tax/fee" : "Enable this tax/fee"}
                        >
                          {config.isActive ? (
                            <>
                              <ToggleRight className="h-4 w-4 text-emerald-500" />
                              <span className="hidden sm:inline text-[11px]">Active</span>
                            </>
                          ) : (
                            <>
                              <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                              <span className="hidden sm:inline text-[11px]">Disabled</span>
                            </>
                          )}
                        </Button>

                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            if (window.confirm(`Delete "${config.name}"? Historical orders will retain their saved calculations.`)) {
                              deleteTaxFeeConfig(config.id);
                            }
                          }}
                          className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                          title="Delete configuration"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add New Configuration Form */}
            <div className="pt-4 border-t border-border/40">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5 text-indigo-500" />
                Add New Tax or Fee
              </h4>

              <form onSubmit={handleCreateTaxFee} className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold">Tax / Fee Name *</Label>
                    <Input
                      placeholder="e.g. GST (18%) or Handling Fee"
                      value={newTaxName}
                      onChange={e => setNewTaxName(e.target.value)}
                      className="text-xs mt-1"
                      required
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-bold">Configuration Type *</Label>
                    <Select
                      value={newTaxType}
                      onValueChange={(val: 'tax_percentage' | 'fixed_fee') => {
                        setNewTaxType(val);
                        if (val === 'tax_percentage' && Number(newTaxRate) > 100) {
                          setNewTaxRate(18);
                        }
                      }}
                    >
                      <SelectTrigger className="text-xs mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tax_percentage">Percentage Tax (% on items)</SelectItem>
                        <SelectItem value="fixed_fee">Fixed Fee (₹ flat charge)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold">
                      {newTaxType === 'tax_percentage' ? 'Tax Percentage (%) *' : 'Fixed Fee Amount (₹) *'}
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      step={newTaxType === 'tax_percentage' ? '0.1' : '1'}
                      placeholder={newTaxType === 'tax_percentage' ? 'e.g. 18' : 'e.g. 50'}
                      value={newTaxRate}
                      onChange={e => setNewTaxRate(e.target.value)}
                      className="text-xs mt-1 font-bold text-indigo-600 dark:text-indigo-400"
                      required
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-bold">Applies To *</Label>
                    <Select
                      value={newTaxAppliesTo}
                      onValueChange={(val: 'all' | 'delivery' | 'pickup') => setNewTaxAppliesTo(val)}
                    >
                      <SelectTrigger className="text-xs mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Orders</SelectItem>
                        <SelectItem value="delivery">Home Delivery Only</SelectItem>
                        <SelectItem value="pickup">Salon Pickup Only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={newTaxIsActive}
                      onChange={e => setNewTaxIsActive(e.target.checked)}
                      className="rounded border-border h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Active Immediately upon creation</span>
                  </label>

                  <Button
                    type="submit"
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Save Configuration
                  </Button>
                </div>
              </form>
            </div>
          </div>

          <DialogFooter className="border-t pt-4">
            <Button
              variant="outline"
              onClick={() => setIsTaxModalOpen(false)}
              className="w-full sm:w-auto text-xs"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
