import React, { useEffect, useState, useRef } from 'react';
import { 
  Package, 
  Plus, 
  Search, 
  Filter, 
  AlertTriangle, 
  CheckCircle2, 
  Flame, 
  Pencil, 
  Trash2, 
  ArrowRightLeft, 
  Upload, 
  Image as ImageIcon, 
  RotateCcw, 
  CheckCheck, 
  DollarSign, 
  Layers, 
  Grid, 
  List, 
  X,
  Sparkles,
  Send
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
import { useInventory, InventoryItem, InUseRecord } from '@/contexts/InventoryContext';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { cn } from '@/lib/utils';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { isSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getActiveShopIdSync, createId, subscribeToActiveShop } from '@/services/salonDataService';

export default function Inventory({ inUseOnly = false }: { inUseOnly?: boolean }) {
  const { 
    items, 
    inUseRecords, 
    addItem, 
    updateItem, 
    deleteItem, 
    moveToInUse, 
    returnToStock, 
    markFinishedInUse,
    sendSupply
  } = useInventory();

  const [isSupplyModalOpen, setIsSupplyModalOpen] = useState(false);
  const [supplyTargetShop, setSupplyTargetShop] = useState('');
  const [supplyQuantities, setSupplyQuantities] = useState<Record<string, number>>({});
  const [supplyShops, setSupplyShops] = useState<Array<{ id: number; name: string }>>([]);
  const [isLoadingSupplyShops, setIsLoadingSupplyShops] = useState(false);
  const [supplyShopsError, setSupplyShopsError] = useState('');
  const [supplyShopsLoadKey, setSupplyShopsLoadKey] = useState(0);
  const [isSendingSupply, setIsSendingSupply] = useState(false);
  const activeShopId = getActiveShopIdSync();
  const {user}=useAuth();
  const isAdmin=user?.role==='ADMIN';

  useEffect(() => {
    if (!isSupplyModalOpen) return;
    if (!isSupabaseConfigured || !supabase) {
      toast.error('Branch supplies require a connected inventory database.');
      setIsSupplyModalOpen(false);
      return;
    }

    let cancelled = false;
    setIsLoadingSupplyShops(true);
    setSupplyShopsError('');

    void supabase
      .from('shops')
      .select('id, shop_name')
      .eq('is_available', true)
      .order('shop_name')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setSupplyShops([]);
          setSupplyShopsError('Branches could not be loaded. Check your connection and try again.');
          toast.error(`Could not load branches: ${error.message}`);
          return;
        }

        const availableBranches = (data || [])
          .filter(shop => Number(shop.id) !== activeShopId)
          .map(shop => ({ id: Number(shop.id), name: String(shop.shop_name || `Branch ${shop.id}`) }));

        setSupplyShops(availableBranches);
        setSupplyTargetShop(current =>
          current && availableBranches.some(branch => String(branch.id) === current) ? current : ''
        );
      })
      .then(() => {
        if (!cancelled) setIsLoadingSupplyShops(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSupplyModalOpen, activeShopId, supplyShopsLoadKey]);

  const handleSendSupply = async () => {
    if (isSendingSupply) return;
    if (!supplyTargetShop) { toast.error('Choose a receiving branch.'); return; }
    const lines = items
      .map(item => ({ itemId: item.id, quantity: Number(supplyQuantities[item.id] || 0) }))
      .filter(line => line.quantity > 0);
    if (!lines.length) { toast.error('Enter a quantity for at least one item.'); return; }
    setIsSendingSupply(true);
    try {
      await sendSupply(Number(supplyTargetShop), lines,{requestId:operationId.current});
      toast.success('Supply sent. Both branch inventories have been updated.');
      setIsSupplyModalOpen(false);
      setSupplyTargetShop('');
      setSupplyQuantities({});
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not send supply.');
    } finally { setIsSendingSupply(false); }
  };

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeTab, setActiveTab] = useState<'all' | 'in-use' | 'low-stock'>(inUseOnly ? 'in-use' : 'all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isInUseModalOpen, setIsInUseModalOpen] = useState(false);
  const [isFinishModalOpen, setIsFinishModalOpen] = useState(false);
  const [finishRecordId, setFinishRecordId] = useState<string | null>(null);
  const [finishQuantity, setFinishQuantity] = useState('1');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const operationId=useRef(createId());
  const pending=useRef(false);
  const [busy,setBusy]=useState(false);
  const [stockReason,setStockReason]=useState('');
  useEffect(()=>{operationId.current=createId();setStockReason('');},[isAddModalOpen,isEditModalOpen,isInUseModalOpen,isFinishModalOpen,isDeleteModalOpen,isSupplyModalOpen]);
  const perform = async (operation:()=>Promise<void>) => {
    if(pending.current)return;pending.current=true;setBusy(true);
    try{await operation();}catch(error){toast.error(error instanceof Error?error.message:'Inventory could not be saved.');}
    finally{pending.current=false;setBusy(false);}
  };
  useEffect(()=>subscribeToActiveShop(()=>{setIsAddModalOpen(false);setIsEditModalOpen(false);setIsInUseModalOpen(false);setIsFinishModalOpen(false);setFinishRecordId(null);setIsDeleteModalOpen(false);setIsSupplyModalOpen(false);}),[]);
  // Selected item for edit, delete, or move-to-in-use
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  // Form states for Add / Edit
  const [formData, setFormData] = useState({
    name: '',
    category: 'Hair Care',
    brand: '',
    stock: '', unit: 'pcs', cost: 0,
    minThreshold: 5,
    price: 0,
    image: '',
    description: ''
  });

  // Image upload preview state
  const [imagePreview, setImagePreview] = useState<string>('');

  // Form states for Move to In-Use
  const [inUseQty, setInUseQty] = useState('');
  const [inUseStation, setInUseStation] = useState<string>('Station 1');
  const [inUseNotes, setInUseNotes] = useState<string>('');

  // Preset categories
  const categories = ['All', 'Hair Care', 'Skin Care', 'Nails', 'Color & Chemical', 'Consumables & Tools'];

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error('File size too large. Please select an image smaller than 10MB.');
        return;
      }
      try {
        const result = await uploadImageToCloudinary(file, 'saloniq/admin/inventory', 'inventory');
        setImagePreview(result);
        setFormData(prev => ({ ...prev, image: result }));
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Image upload failed.');
      }
    }
  };

  // Open Edit Modal
  const openEditModal = (item: InventoryItem) => {
    setSelectedItem(item);
    setFormData({
      name: item.name,
      category: item.category,
      brand: item.brand,
      stock: String(item.stock), unit:item.unit || 'pcs',cost:item.cost || 0,
      minThreshold: item.minThreshold,
      price: item.price,
      image: item.image,
      description: item.description || ''
    });
    setImagePreview(item.image);
    setIsEditModalOpen(true);
  };

  // Open Move to In-Use Modal
  const openMoveInUseModal = (item: InventoryItem) => {
    setSelectedItem(item);
    setInUseQty('');
    setInUseStation('Station 1');
    setInUseNotes('');
    setIsInUseModalOpen(true);
  };

  // Submit Add Material
  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.image && !isSalonCloudinaryUrl(formData.image)) { toast.error('Upload the inventory image to the salon Cloudinary account first.'); return; }
    if (!formData.name.trim()) {
      toast.error('Please provide a material name.');
      return;
    }
    void perform(async()=>{
    await addItem({
      name: formData.name.trim(),
      category: formData.category,
      brand: formData.brand.trim() || 'General Salon',
      stock: Number(formData.stock) || 0,
      minThreshold: Number(formData.minThreshold) || 0,
      price: Number(formData.price) || 0,
      image: formData.image,
      description: formData.description.trim(), unit:formData.unit, cost:Number(formData.cost)
    },{requestId:operationId.current});
    toast.success(`Added "${formData.name}" to inventory!`);
    setIsAddModalOpen(false);
    resetForm();
    });
  };

  // Submit Edit Material
  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.image && !isSalonCloudinaryUrl(formData.image)) { toast.error('Upload the inventory image to the salon Cloudinary account first.'); return; }
    if (!selectedItem || !formData.name.trim()) return;
    if (formData.stock.trim() === '' || !Number.isFinite(Number(formData.stock)) || Number(formData.stock) < 0) {
      toast.error('Enter a valid available stock quantity.');
      return;
    }

    void perform(async()=>{
    await updateItem(selectedItem.id, {
      name: formData.name.trim(),
      category: formData.category,
      brand: formData.brand.trim(),
      stock: Number(formData.stock),
      minThreshold: Number(formData.minThreshold),
      price: Number(formData.price),
      image: formData.image,
      description: formData.description.trim(), reason:stockReason, cost:Number(formData.cost)
    },{requestId:operationId.current,expectedVersion:selectedItem.stockVersion});

    toast.success(`Updated "${formData.name}" details.`);
    setIsEditModalOpen(false);
    setSelectedItem(null);
    resetForm();
    });
  };

  // Submit Move to In-Use (Auto-updates quantity)
  const handleMoveInUseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;

    const quantity = Number(inUseQty);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      toast.error('Please enter a whole number of units.');
      return;
    }

    if (quantity > selectedItem.stock) {
      toast.error(`Only ${selectedItem.stock} items available in stock.`);
      return;
    }

    void perform(async()=>{
    await moveToInUse(selectedItem.id, quantity, inUseStation, inUseNotes,{requestId:operationId.current,expectedVersion:selectedItem.stockVersion});
    toast.success(`Moved ${quantity} unit(s) of "${selectedItem.name}" to (In Used)! Quantity in stock updated automatically.`);
    setIsInUseModalOpen(false);
    setSelectedItem(null);
    });
  };

  const handleAddNewItemForUse = () => {
    const availableItem = items.find(item => item.stock > 0);
    if (!availableItem) { toast.error('No inventory items are currently available to move into use.'); return; }
    setSelectedItem(availableItem);
    setInUseQty('');
    setInUseStation('General Station');
    setInUseNotes('');
    setIsInUseModalOpen(true);
  };

  const finishRecord = inUseRecords.find(record => record.id === finishRecordId);
  const handleFinishSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!finishRecord) { toast.error('This in-use item changed. Refresh inventory and try again.'); return; }
    const quantity = Number(finishQuantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > finishRecord.quantity) {
      toast.error(`Enter a whole number from 1 to ${finishRecord.quantity}.`);
      return;
    }
    void perform(async () => {
      await markFinishedInUse(finishRecord.id, quantity, { requestId: operationId.current });
      toast.success(`${quantity} unit${quantity === 1 ? '' : 's'} of "${finishRecord.itemName}" marked empty. ${finishRecord.quantity - quantity} remain in use.`);
      setIsFinishModalOpen(false);
      setFinishRecordId(null);
    });
  };

  // Confirm Delete
  const handleDeleteConfirm = () => {
    if (!selectedItem) return;
    void perform(async()=>{
    await deleteItem(selectedItem.id,{requestId:operationId.current});
    toast.success(`Removed "${selectedItem.name}" from inventory.`);
    setIsDeleteModalOpen(false);
    setSelectedItem(null);
    });
  };

  const resetForm = () => {
    setFormData({
      name: '',
      category: 'Hair Care',
      brand: '',
      stock: '', unit: 'pcs', cost: 0,
      minThreshold: 5,
      price: 0,
      image: '',
      description: ''
    });
    setImagePreview('');
  };

  // Filter items
  const filteredItems = items.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          item.brand.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;

    if (activeTab === 'low-stock') {
      return matchesSearch && matchesCategory && item.stock <= item.minThreshold;
    }

    return matchesSearch && matchesCategory;
  });

  // Calculate Metrics
  // Include opened materials until they are consumed; "Mark Empty" removes them from this total.
  const totalStockCount = items.reduce((sum, item) => sum + item.stock + item.inUseStock, 0);
  const totalInUseCount = items.reduce((sum, item) => sum + item.inUseStock, 0);
  const totalValuation = items.reduce((sum, item) => sum + (item.stock * item.price), 0);
  const lowStockCount = items.filter(item => item.stock <= item.minThreshold).length;

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-card/60 dark:bg-card/40 p-4 sm:p-5 rounded-xl border border-border/60 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Package className="h-6 w-6 text-amber-500" />
            {inUseOnly ? 'In Use Products' : 'Inventory & Material Management'}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {inUseOnly ? 'Track materials currently open and in use at your branch.' : 'Manage salon materials, update products with photos, and track active workstation (In Used) items.'}
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:shrink-0">
          {!inUseOnly && isAdmin && <Button variant="outline" onClick={() => setIsSupplyModalOpen(true)} className="text-xs sm:text-sm font-bold border-sky-500/50 text-sky-700 dark:text-sky-300 whitespace-nowrap">
            <Send className="h-4 w-4 mr-1.5" /> New Supply
          </Button>}
          {!inUseOnly && <Button
            onClick={() => {
              resetForm();
              setIsAddModalOpen(true);
            }}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-md shadow-amber-500/20 text-xs sm:text-sm whitespace-nowrap"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add New Material
          </Button>}
        </div>
      </div>

      {/* Metrics Row */}
      {!inUseOnly && <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md bg-card">
          <CardContent className="p-3 sm:p-4 flex items-center justify-between">
            <div className="min-w-0 flex-1 pr-1">
              <p className="text-[11px] sm:text-xs text-muted-foreground font-medium truncate">Total Products</p>
              <h3 className="text-base sm:text-xl font-extrabold text-foreground mt-0.5 truncate">{items.length}</h3>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 truncate">{totalStockCount} units</p>
            </div>
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600 shrink-0">
              <Layers className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md bg-card">
          <CardContent className="p-3 sm:p-4 flex items-center justify-between">
            <div className="min-w-0 flex-1 pr-1">
              <p className="text-[11px] sm:text-xs text-muted-foreground font-medium truncate">Valuation</p>
              <h3 className="text-base sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                ₹{totalValuation.toLocaleString('en-IN')}
              </h3>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 truncate">Unopened stock</p>
            </div>
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600 shrink-0">
              <DollarSign className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-amber-500/60 bg-amber-50/40 dark:bg-amber-950/20 shadow-md">
          <CardContent className="p-3 sm:p-4 flex items-center justify-between">
            <div className="min-w-0 flex-1 pr-1">
              <p className="text-[11px] sm:text-xs font-semibold text-amber-700 dark:text-amber-300 truncate">Active In-Use</p>
              <h3 className="text-base sm:text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 truncate">{totalInUseCount} units</h3>
              <p className="text-[10px] sm:text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-0.5 sm:mt-1 truncate">At stations</p>
            </div>
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-amber-500/20 flex items-center justify-center text-amber-600 shrink-0">
              <Flame className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className={cn("border-2 border-slate-300 dark:border-slate-700 shadow-md bg-card", lowStockCount > 0 && "border-rose-500 bg-rose-50/30 dark:bg-rose-950/20")}>
          <CardContent className="p-3 sm:p-4 flex items-center justify-between">
            <div className="min-w-0 flex-1 pr-1">
              <p className="text-[11px] sm:text-xs text-muted-foreground font-medium truncate">Low Stock Alert</p>
              <h3 className={cn("text-base sm:text-xl font-extrabold mt-0.5 truncate", lowStockCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                {lowStockCount} items
              </h3>
              <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 sm:mt-1 truncate">Below threshold</p>
            </div>
            <div className={cn("w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0", lowStockCount > 0 ? "bg-rose-500/20 text-rose-600" : "bg-muted text-muted-foreground")}>
              <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </CardContent>
        </Card>
      </div>}

      {/* Main Tabs Navigation */}
      <Tabs defaultValue="all" value={activeTab} onValueChange={(val: typeof activeTab) => setActiveTab(val)} className="space-y-4">
        <div className="contents">
          <div className="overflow-x-auto lg:overflow-visible scrollbar-none max-w-full pb-2 border-b-2 border-slate-300 dark:border-slate-700 lg:sticky lg:top-[60px] lg:z-30 lg:bg-background/95 lg:backdrop-blur-md lg:px-2 lg:pt-2 lg:-mx-2 lg:shadow-sm">
            <TabsList className={cn(
              "bg-muted/60 p-1 border-2 border-slate-300 dark:border-slate-700 w-max min-w-full lg:w-full grid items-center",
              inUseOnly ? "grid-cols-1" : "grid-cols-3"
            )}>
              {!inUseOnly && <TabsTrigger value="all" className="text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0">
                <Package className="h-4 w-4" />
                <span className="truncate">All Inventory ({items.length})</span>
              </TabsTrigger>}
              <TabsTrigger value="in-use" className="text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 data-[state=active]:bg-amber-500 data-[state=active]:text-slate-950 whitespace-nowrap min-w-0">
                <Flame className="h-4 w-4" />
                <span className="truncate">In Use ({inUseRecords.length})</span>
              </TabsTrigger>
              {!inUseOnly && <TabsTrigger value="low-stock" className="text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0">
                <AlertTriangle className="h-4 w-4 text-rose-500" />
                <span className="truncate">Low Stock ({lowStockCount})</span>
              </TabsTrigger>}
            </TabsList>
          </div>

          {/* Controls bar (Search, Category, View toggle) */}
          {activeTab !== 'in-use' && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:justify-end pb-3 border-b-2 border-slate-300 dark:border-slate-700">
              <div className="relative flex-1 min-w-[180px] lg:max-w-sm">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search name or brand..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="pl-8 h-8 text-xs w-full"
                />
              </div>

              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="h-8 text-xs w-[130px] sm:w-[180px] shrink-0">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex items-center border rounded-md p-0.5 bg-muted/40 shrink-0">
                <button
                  onClick={() => setViewMode('grid')}
                  className={cn("p-1 rounded text-xs", viewMode === 'grid' ? "bg-background shadow-xs text-foreground" : "text-muted-foreground")}
                >
                  <Grid className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={cn("p-1 rounded text-xs", viewMode === 'table' ? "bg-background shadow-xs text-foreground" : "text-muted-foreground")}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: All Inventory / Stock */}
        <TabsContent value="all" className="space-y-4">
          {filteredItems.length === 0 ? (
            <div className="text-center py-12 border border-dashed rounded-xl p-8 bg-card/40">
              <Package className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
              <h3 className="font-bold text-foreground">No materials found</h3>
              <p className="text-xs text-muted-foreground mt-1">Try adjusting search criteria or add a new material.</p>
              <Button onClick={() => setIsAddModalOpen(true)} size="sm" className="mt-4 bg-amber-500 text-slate-950 font-bold">
                <Plus className="h-4 w-4 mr-1" /> Add Material
              </Button>
            </div>
          ) : viewMode === 'grid' ? (
            /* Grid View */
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
              {filteredItems.map(item => {
                const isLowStock = item.stock <= item.minThreshold;

                return (
                  <Card key={item.id} className="border-2 border-slate-300 dark:border-slate-700 shadow-md hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between bg-card">
                    <div>
                      {/* Product Image */}
                      <div className="relative h-28 sm:h-44 w-full bg-muted/30 overflow-hidden">
                        {item.image && <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />}
                        <Badge className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 bg-slate-950/80 text-amber-400 backdrop-blur-xs text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0 sm:py-0.5 border-amber-500/30">
                          {item.brand}
                        </Badge>
                        <Badge className={cn("absolute top-1.5 right-1.5 sm:top-2 sm:right-2 text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0 sm:py-0.5 font-bold", isLowStock ? "bg-rose-600 text-white" : "bg-emerald-600 text-white")}>
                          {isLowStock ? 'Low Stock' : 'In Stock'}
                        </Badge>
                      </div>

                      <CardContent className="p-2.5 sm:p-4 space-y-1.5 sm:space-y-2">
                        <div>
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold tracking-wider">{item.category}</span>
                          <h4 className="font-bold text-xs sm:text-base text-foreground line-clamp-1">{item.name}</h4>
                          <p className="hidden sm:block text-xs text-muted-foreground line-clamp-2 mt-0.5">{item.description || 'Professional salon material'}</p>
                        </div>

                        <div className="pt-1.5 sm:pt-2 border-t border-border/40 grid grid-cols-2 gap-1.5 sm:gap-2 text-xs">
                          <div className="bg-muted/30 p-1.5 sm:p-2 rounded-md">
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground block truncate">Available</span>
                            <span className={cn("font-bold text-xs sm:text-sm", isLowStock ? "text-rose-600" : "text-foreground")}>
                              {item.stock} <span className="text-[9px] sm:text-xs font-normal">units</span>
                            </span>
                          </div>
                          <div className="bg-amber-500/10 p-1.5 sm:p-2 rounded-md border border-amber-500/20">
                            <span className="text-[9px] sm:text-[10px] text-amber-700 dark:text-amber-300 block font-semibold truncate">(In Used)</span>
                            <span className="font-bold text-xs sm:text-sm text-amber-600 dark:text-amber-400">
                              {item.inUseStock} <span className="text-[9px] sm:text-xs font-normal">units</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-0.5 sm:pt-1">
                          <span className="text-[10px] sm:text-xs text-muted-foreground">Price:</span>
                          <span className="font-extrabold text-foreground text-xs sm:text-sm">₹{item.price.toLocaleString('en-IN')}</span>
                        </div>
                      </CardContent>
                    </div>

                    <CardFooter className="p-2 sm:p-3 bg-muted/20 border-t border-border/40 flex items-center justify-between gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openMoveInUseModal(item)}
                        disabled={item.stock <= 0}
                        className="flex-1 text-[10px] sm:text-[11px] h-7 sm:h-8 px-1.5 sm:px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30 font-semibold"
                      >
                        <Flame className="h-3 w-3 mr-1 text-amber-500 shrink-0" />
                        <span className="hidden sm:inline">Move to </span>(In Used)
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openEditModal(item)}
                        className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          setSelectedItem(item);
                          setIsDeleteModalOpen(true);
                        }}
                        className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 text-muted-foreground hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          ) : (
            /* Table View */
            <div className="border border-border/60 rounded-xl overflow-hidden bg-card">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-muted-foreground text-left">
                    <th className="p-3">Product</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Brand</th>
                    <th className="p-3">Available Stock</th>
                    <th className="p-3">(In Used)</th>
                    <th className="p-3">Unit Cost</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {filteredItems.map(item => (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="p-3 flex items-center gap-3">
                        <img src={item.image} alt={item.name} className="w-10 h-10 rounded-md object-cover bg-muted" />
                        <div>
                          <p className="font-bold text-foreground">{item.name}</p>
                          <p className="text-[11px] text-muted-foreground line-clamp-1">{item.description}</p>
                        </div>
                      </td>
                      <td className="p-3">{item.category}</td>
                      <td className="p-3">{item.brand}</td>
                      <td className="p-3 font-bold">
                        <span className={item.stock <= item.minThreshold ? "text-rose-600 font-extrabold" : ""}>
                          {item.stock} units
                        </span>
                      </td>
                      <td className="p-3">
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/30">
                          {item.inUseStock} units in use
                        </Badge>
                      </td>
                      <td className="p-3 font-bold">₹{item.price.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right space-x-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openMoveInUseModal(item)}
                          disabled={item.stock <= 0}
                          className="text-[11px] h-8 min-h-[36px] bg-amber-500/10 text-amber-600 border-amber-500/30"
                        >
                          <Flame className="h-3 w-3 mr-1" /> Use
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 min-h-[36px] min-w-[36px]" onClick={() => openEditModal(item)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 min-h-[36px] min-w-[36px] text-rose-600" onClick={() => { setSelectedItem(item); setIsDeleteModalOpen(true); }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* Tab 2: (In Used) Products */}
        <TabsContent value="in-use" className="space-y-4">
          <Card className="border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/10">
            <CardHeader className="p-3 sm:p-4 pb-2">
              <CardTitle className="text-sm sm:text-base font-bold text-amber-800 dark:text-amber-300 flex flex-col min-[460px]:flex-row min-[460px]:items-center min-[460px]:justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                <Flame className="h-5 w-5 text-amber-500" />
                <span className="leading-tight">Active Workstation (In Used) Materials</span>
                </span>
                <Button size="sm" onClick={handleAddNewItemForUse} disabled={busy} className="w-full min-[460px]:w-auto shrink-0 min-h-10 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add New Item for Use
                </Button>
              </CardTitle>
              <CardDescription className="text-xs">
                Opening a material moves it from available stock into use. Mark Empty lets you choose how many units were consumed and updates this branch for every dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 pt-2">
              {inUseRecords.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground border border-dashed rounded-lg p-6 bg-card">
                  <Flame className="h-8 w-8 text-amber-400 mx-auto mb-2 opacity-50" />
                  <p className="font-medium text-sm">No items currently marked as (In Used)</p>
                  <p className="text-xs text-muted-foreground mt-1">Use “Add New Item for Use” to open an available inventory item for your workstation.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {inUseRecords.map(record => (
                    <Card key={record.id} className="min-w-0 overflow-hidden border-amber-500/30 bg-card shadow-xs">
                      <CardContent className="p-3 sm:p-4 space-y-3 min-w-0">
                        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                          <img src={record.itemImage} alt={record.itemName} className="w-12 h-12 rounded-lg object-cover bg-muted border" />
                          <div className="flex-1 min-w-0">
                            <h4 className="font-bold text-sm text-foreground line-clamp-1">{record.itemName}</h4>
                            <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">{record.assignedStation || 'General Station'}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">Opened: {record.openedDate}</p>
                          </div>
                          <Badge className="shrink-0 max-w-[38%] truncate bg-amber-500 text-slate-950 font-extrabold text-xs">
                            {record.quantity} In-Use
                          </Badge>
                        </div>

                        {record.notes && (
                          <div className="bg-muted/40 p-2 rounded text-[11px] text-muted-foreground">
                            Note: {record.notes}
                          </div>
                        )}

                        <div className="pt-2 border-t border-border/40 grid grid-cols-2 gap-2 min-w-0">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              void perform(async()=>{await returnToStock(record.id);toast.success(`Returned "${record.itemName}" back to unopened stock.`);});
                            }}
                            className="w-full min-w-0 h-auto min-h-11 px-2 py-2 text-[11px] leading-tight whitespace-normal text-center text-blue-600 border-blue-200 hover:bg-blue-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5 mr-1 shrink-0" /> <span>Return to Stock</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="default"
                            disabled={busy}
                            onClick={() => { setFinishRecordId(record.id); setFinishQuantity('1'); setIsFinishModalOpen(true); }}
                            className="w-full min-w-0 h-auto min-h-11 px-2 py-2 text-[11px] leading-tight whitespace-normal text-center bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          >
                            <CheckCheck className="h-3.5 w-3.5 mr-1 shrink-0" /> <span>{busy ? 'Updating…' : 'Mark Empty'}</span>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Low Stock */}
        <TabsContent value="low-stock" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.filter(i => i.stock <= i.minThreshold).map(item => (
              <Card key={item.id} className="border-rose-500/40 bg-rose-50/20 dark:bg-rose-950/10 shadow-xs">
                <CardContent className="p-4 flex gap-3">
                  <img src={item.image} alt={item.name} className="w-14 h-14 rounded-lg object-cover bg-muted" />
                  <div className="flex-1">
                    <h4 className="font-bold text-sm text-foreground">{item.name}</h4>
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-bold">Only {item.stock} left (Min: {item.minThreshold})</p>
                    <p className="text-[11px] text-muted-foreground mt-1">Cost: ₹{item.price}</p>
                  </div>
                  <Button size="sm" onClick={() => openEditModal(item)} className="bg-rose-600 hover:bg-rose-700 text-white text-xs">
                    Restock
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Modal 1: Add New Material (with Image Upload) */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Package className="h-5 w-5 text-amber-500" />
              Add New Material / Product
            </DialogTitle>
            <DialogDescription className="text-xs">
              Fill in product details and upload a photo to add to salon inventory.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddSubmit} className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold">Material Name *</Label>
              <Input
                placeholder="e.g. L'Oreal Hair Color Cream"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="text-xs mt-1"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Category</Label>
                <Select value={formData.category} onValueChange={val => setFormData({ ...formData, category: val })}>
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.filter(c => c !== 'All').map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                <Label className="text-xs font-bold">Stock Quantity</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={formData.stock}
                  onChange={e => setFormData({ ...formData, stock: e.target.value.replace(/^0+(?=\d)/, '') })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Unit Price (₹)</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={formData.price}
                  onChange={e => setFormData({ ...formData, price: Number(e.target.value) || 0 })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Min Warning</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.minThreshold}
                  onChange={e => setFormData({ ...formData, minThreshold: Number(e.target.value) || 3 })}
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3"><Label>Inventory unit<Input value={formData.unit} disabled={isEditModalOpen} onChange={e=>setFormData({...formData,unit:e.target.value})} placeholder="pcs, ml, g…" required/></Label><Label>Purchase cost per unit (₹)<Input type="number" min="0" step="0.01" value={formData.cost} onChange={e=>setFormData({...formData,cost:Number(e.target.value)})}/></Label></div>
            {/* Image Upload Option */}
            <div className="space-y-2 border-t pt-3 border-border/40">
              <Label className="text-xs font-bold flex items-center gap-1.5">
                <ImageIcon className="h-4 w-4 text-amber-500" />
                Product Image
              </Label>
              
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-lg border bg-muted flex items-center justify-center overflow-hidden flex-shrink-0">
                  {imagePreview || formData.image ? (
                    <img src={imagePreview || formData.image} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-muted-foreground" />
                  )}
                </div>

                <div className="flex-1 space-y-2">
                  <div className="relative">
                    <input 
                      type="file" 
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden" 
                      id="product-photo-upload"
                    />
                    <ImageUploadHint kind="inventory" />
                    <label 
                      htmlFor="product-photo-upload" 
                      className="cursor-pointer inline-flex items-center px-3 py-1.5 rounded-md border border-border/80 text-xs font-semibold bg-muted/30 hover:bg-muted transition-colors"
                    >
                      <Upload className="h-3.5 w-3.5 mr-1.5 text-amber-500" />
                      Upload Photo from Computer
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Description / Notes</Label>
              <Textarea
                placeholder="Product usage instructions, ingredients, or notes..."
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                className="text-xs mt-1 h-20"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAddModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy} size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                Save Material
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Edit Material */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Pencil className="h-5 w-5 text-amber-500" />
              Edit Material Details
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold">Material Name *</Label>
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
                <Select value={formData.category} onValueChange={val => setFormData({ ...formData, category: val })}>
                  <SelectTrigger className="text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {categories.filter(c => c !== 'All').map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                <Label className="text-xs font-bold">Available Stock</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={formData.stock}
                  onChange={e => setFormData({ ...formData, stock: e.target.value.replace(/^0+(?=\d)/, '') })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Unit Price (₹)</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={formData.price}
                  onChange={e => setFormData({ ...formData, price: Number(e.target.value) || 0 })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Min Threshold</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.minThreshold}
                  onChange={e => setFormData({ ...formData, minThreshold: Number(e.target.value) || 3 })}
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3"><Label>Inventory unit<Input value={formData.unit} disabled={isEditModalOpen} onChange={e=>setFormData({...formData,unit:e.target.value})} placeholder="pcs, ml, g…" required/></Label><Label>Purchase cost per unit (₹)<Input type="number" min="0" step="0.01" value={formData.cost} onChange={e=>setFormData({...formData,cost:Number(e.target.value)})}/></Label></div>
            {/* Photo Upload in Edit */}
            <div className="space-y-2 border-t pt-3 border-border/40">
              <Label className="text-xs font-bold flex items-center gap-1.5">
                <ImageIcon className="h-4 w-4 text-amber-500" />
                Product Image
              </Label>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-lg border bg-muted flex items-center justify-center overflow-hidden flex-shrink-0">
                  <img src={imagePreview || formData.image} alt="Preview" className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 space-y-2">
                  <input 
                    type="file" 
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden" 
                    id="edit-photo-upload"
                  />
                  <ImageUploadHint kind="inventory" />
                  <label 
                    htmlFor="edit-photo-upload" 
                    className="cursor-pointer inline-flex items-center px-3 py-1.5 rounded-md border text-xs font-semibold bg-muted/30 hover:bg-muted"
                  >
                    <Upload className="h-3.5 w-3.5 mr-1.5 text-amber-500" /> Upload New Photo
                  </label>
                </div>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Description</Label>
              <Textarea
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                className="text-xs mt-1 h-20"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="stock-correction-note">Stock correction note (optional)</Label>
              <Input id="stock-correction-note" value={stockReason} onChange={e=>setStockReason(e.target.value)}
                placeholder="e.g. Physical count after delivery" maxLength={250}/>
              {selectedItem && Number(formData.stock) !== selectedItem.stock && formData.stock.trim() !== '' && (
                <p className="text-xs text-muted-foreground">
                  Saving will record the stock change from {selectedItem.stock} to {formData.stock} in the inventory history.
                </p>
              )}
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy} size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 3: Move Product to (In Used) */}
      <Dialog open={isInUseModalOpen} onOpenChange={setIsInUseModalOpen}>
        <DialogContent
          className={cn(
            "w-[calc(100vw-2rem)] sm:max-w-sm max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl",
            inUseOnly && "md:max-w-5xl"
          )}
          onPointerDownOutside={inUseOnly ? event => event.preventDefault() : undefined}
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <Flame className="h-5 w-5" />
              Move to (In Used) Workstation
            </DialogTitle>
            <DialogDescription className="text-xs">
              Specify quantity to open for salon use. Moving will automatically deduct quantity from main stock.
            </DialogDescription>
          </DialogHeader>

          {selectedItem && (
            <form onSubmit={handleMoveInUseSubmit} className="space-y-4 pt-2">
              <div>
                <Label className="text-xs font-bold">Inventory Material *</Label>
                <Select value={selectedItem.id} onValueChange={id => {
                  const nextItem = items.find(item => item.id === id);
                  if (nextItem) { setSelectedItem(nextItem); setInUseQty(''); }
                }}>
                  <SelectTrigger className="text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{items.filter(item => item.stock > 0).map(item => <SelectItem key={item.id} value={item.id}>{item.name} — {item.stock} {item.unit || 'units'} available</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="bg-muted/40 p-3 rounded-lg flex items-center gap-3 border border-border/40">
                <img src={selectedItem.image} alt={selectedItem.name} className="w-10 h-10 rounded-md object-cover" />
                <div>
                  <h4 className="font-bold text-xs text-foreground">{selectedItem.name}</h4>
                  <p className="text-[11px] text-muted-foreground">Available Stock: <strong className="text-emerald-600">{selectedItem.stock} units</strong></p>
                </div>
              </div>

              <div>
                <Label className="text-xs font-bold">Quantity to Move *</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  value={inUseQty}
                  onChange={e => { if (/^\d*$/.test(e.target.value)) setInUseQty(e.target.value.replace(/^0+(?=\d)/, '')); }}
                  className="text-xs mt-1 font-bold"
                  required
                />
              </div>

              <div>
                <Label className="text-xs font-bold">Assigned Workstation / Section</Label>
                <Select value={inUseStation} onValueChange={setInUseStation}>
                  <SelectTrigger className="text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Station 1 (Styling)">Station 1 (Styling)</SelectItem>
                    <SelectItem value="Station 2 (Hair Treatment)">Station 2 (Hair Treatment)</SelectItem>
                    <SelectItem value="Wash Station 1">Wash Station 1</SelectItem>
                    <SelectItem value="Spa Room 1">Spa Room 1</SelectItem>
                    <SelectItem value="Nail Bar">Nail Bar</SelectItem>
                    <SelectItem value="General Station">General Station</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-bold">Usage Note (Optional)</Label>
                <Input
                  placeholder="e.g. Opened for morning client appointments"
                  value={inUseNotes}
                  onChange={e => setInUseNotes(e.target.value)}
                  className="text-xs mt-1"
                />
              </div>

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsInUseModalOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={busy} size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                  Confirm & Deduct Stock
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isFinishModalOpen} onOpenChange={open => { if (!busy) { setIsFinishModalOpen(open); if (!open) setFinishRecordId(null); } }}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-sm p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CheckCheck className="h-5 w-5 text-emerald-600" /> Mark Units Empty
            </DialogTitle>
            <DialogDescription>
              Choose only the units that are finished. The remaining units stay in use at this branch.
            </DialogDescription>
          </DialogHeader>
          {finishRecord && (
            <form onSubmit={handleFinishSubmit} className="space-y-4 pt-2">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-sm font-semibold text-foreground break-words">{finishRecord.itemName}</p>
                <p className="text-xs text-muted-foreground mt-1">Currently in use: {finishRecord.quantity} unit{finishRecord.quantity === 1 ? '' : 's'}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="finish-in-use-quantity">How many units are empty?</Label>
                <Input id="finish-in-use-quantity" type="text" inputMode="numeric" pattern="[0-9]+" required
                  aria-describedby="finish-in-use-remaining" value={finishQuantity}
                  onChange={event => { if (/^\d*$/.test(event.target.value)) setFinishQuantity(event.target.value.replace(/^0+(?=\d)/, '')); }} />
                <p id="finish-in-use-remaining" className="text-xs text-muted-foreground">
                  {Number.isSafeInteger(Number(finishQuantity)) && Number(finishQuantity) >= 1 && Number(finishQuantity) <= finishRecord.quantity
                    ? `${finishRecord.quantity - Number(finishQuantity)} unit${finishRecord.quantity - Number(finishQuantity) === 1 ? '' : 's'} will remain in use.`
                    : `Enter a whole number from 1 to ${finishRecord.quantity}.`}
                </p>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setIsFinishModalOpen(false)} disabled={busy}>Cancel</Button>
                <Button type="submit" disabled={busy || !Number.isSafeInteger(Number(finishQuantity)) || Number(finishQuantity) < 1 || Number(finishQuantity) > finishRecord.quantity}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                  {busy ? 'Updating…' : 'Confirm Empty Units'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isSupplyModalOpen} onOpenChange={setIsSupplyModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Send className="h-5 w-5 text-sky-600" /> Send Branch Supply</DialogTitle>
            <DialogDescription>Choose a receiving branch and enter the number of product units to send. Stock will be deducted here and added to that branch together.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Receiving Branch</Label>
              <Select value={supplyTargetShop} onValueChange={setSupplyTargetShop}>
                <SelectTrigger disabled={isLoadingSupplyShops || Boolean(supplyShopsError)}>
                  <SelectValue placeholder={isLoadingSupplyShops ? 'Loading branches…' : 'Select branch'} />
                </SelectTrigger>
                <SelectContent>{supplyShops.map(shop => <SelectItem key={shop.id} value={String(shop.id)}>{shop.name}</SelectItem>)}</SelectContent>
              </Select>
              {supplyShopsError ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 px-3 py-2">
                  <p className="text-xs text-rose-700 dark:text-rose-300">{supplyShopsError}</p>
                  <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={() => setSupplyShopsLoadKey(key => key + 1)}>
                    Retry
                  </Button>
                </div>
              ) : !isLoadingSupplyShops && supplyShops.length === 0 ? (
                <p className="text-xs text-muted-foreground">No other active branches are available for supply.</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label>Supply Quantity (Product Units)</Label>
              <p className="text-[11px] text-muted-foreground">Enter pack or item counts only—not product weight or volume.</p>
            </div>
            <div className="max-h-[45vh] overflow-y-auto rounded-lg border divide-y">
              {items.map(item => (
                <div key={item.id} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_110px] items-center gap-2 sm:gap-3 p-3">
                  <div className="min-w-0"><p className="font-semibold text-sm truncate">{item.name}</p><p className="text-xs text-muted-foreground">{item.brand}</p></div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">Available: <strong className="text-foreground">{item.stock} units</strong></span>
                  <Input type="number" min="0" max={item.stock} step="0.001" inputMode="decimal" aria-label={`Supply units for ${item.name}`} placeholder="Units" value={supplyQuantities[item.id] ?? ''}
                    onChange={event => setSupplyQuantities(prev => ({ ...prev, [item.id]: Math.min(item.stock, Math.max(0, Math.floor(Number(event.target.value) || 0))) }))} />
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsSupplyModalOpen(false)}>Cancel</Button>
            <Button type="button" onClick={handleSendSupply} disabled={isSendingSupply || isLoadingSupplyShops || supplyShops.length === 0} className="bg-sky-600 hover:bg-sky-700 text-white">
              <Send className="h-4 w-4 mr-2" /> {isSendingSupply ? 'Sending…' : 'Send Supply'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 4: Delete Confirmation */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-sm max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Remove Material
            </DialogTitle>
            <DialogDescription className="text-xs">
              Remove "{selectedItem?.name}" from this branch inventory? Available and in-use stock must both be 0. Purchase and usage history will be preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsDeleteModalOpen(false)} className="h-9 min-h-[40px] text-xs font-semibold w-full sm:w-auto">Cancel</Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteConfirm} className="h-9 min-h-[40px] text-xs font-semibold w-full sm:w-auto">Delete Material</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
