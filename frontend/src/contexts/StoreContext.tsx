import {writeBrowserCache} from '@/services/browserCache';
import {readAllRows} from '@/services/paginatedRead';
import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, getActiveShopIdSync, isUuid, reportPersistenceError, subscribeToActiveShop } from '@/services/salonDataService';
import { resolvePublicCatalogShopId } from '@/contexts/StylesContext';
import { requireSalonCloudinaryUrl } from '@/services/cloudinaryUrl';

export interface StoreProduct {
  id: string;
  name: string;
  category: string;
  brand: string;
  price: number;
  stock: number;
  image: string;
  images?: string[];
  description: string;
  status: 'active' | 'out_of_stock' | 'draft';
  createdDate: string;
  cashback?: number;
  inventoryItemId?: string | null;
}

export interface StoreInventorySource {
  id: string;
  sku?: string;
  unit?: string;
  cost?: number;
}

export interface StoreOrderItem {
  productId: string;
  productName: string;
  productImage: string;
  price: number;
  quantity: number;
}

export interface StoreTaxFeeConfig {
  id: string;
  shopId?: number | null;
  name: string;
  type: 'tax_percentage' | 'fixed_fee';
  rate: number;
  appliesTo: 'all' | 'delivery' | 'pickup';
  isActive: boolean;
  createdAt?: string;
}

export interface StoreOrder {
  id: string;
  shopId?: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'pickup' | 'delivery';
  address?: string;
  items: StoreOrderItem[];
  subtotalAmount?: number;
  taxAmount?: number;
  feeAmount?: number;
  taxDetails?: Array<{ name: string; rate?: number; amount: number }>;
  feeDetails?: Array<{ name: string; amount: number }>;
  totalAmount: number;
  paymentMethod: 'cash' | 'card' | 'upi';
  paymentStatus: 'pending' | 'completed';
  orderStatus: 'pending' | 'accepted' | 'processing' | 'ready_for_pickup' | 'completed' | 'cancelled';
  orderDate: string;
  notes?: string;
  inventoryDeductedAt?: string | null;
  paymentCollectedAt?: string | null;
}

export interface StoreOrderBreakdown {
  subtotal: number;
  taxAmount: number;
  feeAmount: number;
  totalAmount: number;
  taxDetails: Array<{ name: string; rate: number; amount: number }>;
  feeDetails: Array<{ name: string; amount: number }>;
}

interface StoreProductRow {
  id: string | number; name: string; category?: string; brand?: string;
  price?: number | string; stock?: number | string; image?: string; images?: string[] | string; description?: string;
  status?: StoreProduct['status']; created_at?: string; inventory_item_id?: string | null;
}

interface StoreOrderItemRow {
  product_id?: string; product_name: string; product_image?: string;
  price?: number | string; quantity: number;
}

interface StoreOrderRow {
  shop_id?: string | number;
  id: string | number; order_number: string; customer_name: string; customer_phone: string;
  delivery_type: StoreOrder['deliveryType']; address?: string; store_order_items?: StoreOrderItemRow[];
  subtotal_amount?: number | string; tax_amount?: number | string; fee_amount?: number | string;
  tax_details?: StoreOrder['taxDetails']; fee_details?: StoreOrder['feeDetails'];
  total_amount?: number | string; payment_method: StoreOrder['paymentMethod'];
  payment_status: StoreOrder['paymentStatus']; order_status: StoreOrder['orderStatus'];
  created_at: string; notes?: string; inventory_deducted_at?: string | null; payment_collected_at?: string | null;
}

interface TaxFeeRow {id:string;shop_id?:number;name:string;type:StoreTaxFeeConfig['type'];rate:number|string;applies_to:StoreTaxFeeConfig['appliesTo'];is_active:boolean;created_at?:string;}
interface CustomerOrderRow extends StoreOrderRow {items?:StoreOrderItemRow[];}
interface StoreContextType {
  products: StoreProduct[];
  isProductsLoading: boolean;
  orders: StoreOrder[];
  taxFeeConfigs: StoreTaxFeeConfig[];
  addProduct: (product: Omit<StoreProduct, 'id' | 'createdDate'>, inventorySource?: StoreInventorySource) => Promise<StoreProduct>;
  updateProduct: (id: string, updates: Partial<StoreProduct>) => Promise<void>;
  deleteProduct: (id: string) => void;
  placeOrder: (orderData: Omit<StoreOrder, 'id' | 'orderNumber' | 'orderDate'>) => Promise<StoreOrder>;
  updateOrderStatus: (orderId: string, status: StoreOrder['orderStatus']) => Promise<void>;
  refetchProducts: () => Promise<void>;
  refetchOrders: () => Promise<void>;
  addTaxFeeConfig: (config: Omit<StoreTaxFeeConfig, 'id'>) => Promise<void>;
  updateTaxFeeConfig: (id: string, updates: Partial<StoreTaxFeeConfig>) => Promise<void>;
  deleteTaxFeeConfig: (id: string) => Promise<void>;
  toggleTaxFeeConfig: (id: string, isActive: boolean) => Promise<void>;
  calculateOrderBreakdown: (items: Array<{ price: number; quantity: number }>, deliveryType: 'pickup' | 'delivery') => StoreOrderBreakdown;
  cancelCustomerOrder: (orderId: string, phone: string) => Promise<{ success: boolean; message: string }>;
  fetchCustomerOrders: (phone: string) => Promise<StoreOrder[]>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const initialTaxFeeConfigs: StoreTaxFeeConfig[] = [
  {
    id: 'cfg-gst-18',
    name: 'GST',
    type: 'tax_percentage',
    rate: 18,
    appliesTo: 'all',
    isActive: true,
  },
  {
    id: 'cfg-delivery-fee-50',
    name: 'Delivery Fee',
    type: 'fixed_fee',
    rate: 50,
    appliesTo: 'delivery',
    isActive: true,
  },
];



export const StoreProvider = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const isPublicStore = !location.pathname.startsWith('/admin') &&
                        !location.pathname.startsWith('/manager') &&
                        !location.pathname.startsWith('/store') &&
                        !location.pathname.startsWith('/schedule') &&
                        !location.pathname.startsWith('/staff') &&
                        !location.pathname.startsWith('/booking');

  const [scopedShopId, setScopedShopId] = useState<number | null>(null);

  const [products, setProducts] = useState<StoreProduct[]>(() => []);
  const [isProductsLoading, setIsProductsLoading] = useState(true);

  const [orders, setOrders] = useState<StoreOrder[]>(() => []);

  const [taxFeeConfigs, setTaxFeeConfigs] = useState<StoreTaxFeeConfig[]>(() => {
    try {
      const saved = localStorage.getItem('saloniq_tax_fee_configs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed parsing saloniq_tax_fee_configs', e);
    }
    return initialTaxFeeConfigs;
  });

  // Calculate order price breakdown dynamically using active tax and fee configs
  const calculateOrderBreakdown = useCallback((
    items: Array<{ price: number; quantity: number }>,
    deliveryType: 'pickup' | 'delivery'
  ): StoreOrderBreakdown => {
    const subtotal = items.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0);
    let taxAmount = 0;
    let feeAmount = 0;
    const taxDetails: Array<{ name: string; rate: number; amount: number }> = [];
    const feeDetails: Array<{ name: string; amount: number }> = [];

    taxFeeConfigs
      .filter(cfg => cfg.isActive && (cfg.appliesTo === 'all' || cfg.appliesTo === deliveryType))
      .forEach(cfg => {
        if (cfg.type === 'tax_percentage') {
          const amt = Math.round((subtotal * (cfg.rate / 100)) * 100) / 100;
          taxAmount += amt;
          taxDetails.push({ name: cfg.name, rate: cfg.rate, amount: amt });
        } else if (cfg.type === 'fixed_fee') {
          const amt = Math.round(cfg.rate * 100) / 100;
          feeAmount += amt;
          feeDetails.push({ name: cfg.name, amount: amt });
        }
      });

    const totalAmount = Math.round((subtotal + taxAmount + feeAmount) * 100) / 100;
    return {
      subtotal,
      taxAmount,
      feeAmount,
      totalAmount,
      taxDetails,
      feeDetails,
    };
  }, [taxFeeConfigs]);

  const fetchTaxFeeConfigs = useCallback(async (requestedShopId?: number) => {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      if (isPublicStore) {
        const { data, error } = await supabase.rpc('get_public_store_tax_fee_configs');
        if (!error && Array.isArray(data) && data.length > 0) {
          const mapped: StoreTaxFeeConfig[] = data.map((row: TaxFeeRow) => ({
            id: String(row.id),
            name: row.name,
            type: row.type,
            rate: Number(row.rate || 0),
            appliesTo: row.applies_to,
            isActive: Boolean(row.is_active),
          }));
          setTaxFeeConfigs(mapped);
          writeBrowserCache('saloniq_tax_fee_configs', JSON.stringify(mapped));
          return;
        }
      } else {
        const shopId = requestedShopId ?? scopedShopId;
        const query = supabase.from('store_tax_fee_configs').select('*').order('created_at', { ascending: true });
        if (shopId) query.or(`shop_id.is.null,shop_id.eq.${shopId}`);
        const { data, error } = await query;
        if (!isPublicStore && shopId !== getActiveShopIdSync()) return;
        if (!error && Array.isArray(data) && data.length > 0) {
          const mapped: StoreTaxFeeConfig[] = data.map((row: TaxFeeRow) => ({
            id: String(row.id),
            shopId: row.shop_id ? Number(row.shop_id) : null,
            name: row.name,
            type: row.type,
            rate: Number(row.rate || 0),
            appliesTo: row.applies_to,
            isActive: Boolean(row.is_active),
            createdAt: row.created_at,
          }));
          setTaxFeeConfigs(mapped);
          writeBrowserCache('saloniq_tax_fee_configs', JSON.stringify(mapped));
        }
      }
    } catch (err) {
      console.warn('Error fetching store tax fee configs:', err);
    }
  }, [isPublicStore, scopedShopId]);

  const fetchProductsFromSupabase = useCallback(async (requestedShopId?: number) => {
    if (!isSupabaseConfigured || !supabase) {
      setIsProductsLoading(false);
      return;
    }
    try {
      const shopId = requestedShopId ?? scopedShopId;
      if (!shopId) throw new Error('No authoritative shop scope is available for the store.');
      const productQuery = readAllRows<StoreProductRow>(supabase.from('store_products').select('*',{count:'exact'}).eq('shop_id', shopId).order('created_at', { ascending: false }).order('id'));
      const orderQuery = isPublicStore
        ? Promise.resolve({ data: [], error: null })
        : readAllRows<StoreOrderRow>(supabase.from('store_orders').select('*, store_order_items(*)',{count:'exact'}).eq('shop_id', shopId).order('created_at', { ascending: false }).order('id'));
      const [{ data: productRows, error: productError }, { data: orderRows, error: orderError }] = await Promise.all([productQuery, orderQuery]);

      if (!isPublicStore && shopId !== getActiveShopIdSync()) return;

      if (productError) throw productError;
      if (orderError) throw orderError;

      if (productRows) {
        const fetchedProducts: StoreProduct[] = productRows.map((row: StoreProductRow) => {
          let rowImages: string[] | undefined = undefined;
          if (Array.isArray(row.images)) {
            rowImages = row.images;
          } else if (typeof row.images === 'string' && row.images.trim().startsWith('[')) {
            try {
              rowImages = JSON.parse(row.images);
            } catch {
              rowImages = row.images ? [row.images] : undefined;
            }
          } else if (row.image) {
            rowImages = [row.image];
          }

          return {
            id: String(row.id),
            name: row.name,
            category: row.category || 'Hair Care',
            brand: row.brand || 'ApplePai Luxury',
            price: Number(row.price || 0),
            stock: Number(row.stock || 0),
            image: row.image || (rowImages && rowImages[0]) || '',
            images: rowImages || (row.image ? [row.image] : []),
            description: row.description || '',
            status: (row.status as StoreProduct['status']) || (Number(row.stock || 0) <= 0 ? 'out_of_stock' : 'active'),
            createdDate: row.created_at?.split('T')[0] || new Date().toISOString().split('T')[0],
            cashback: Number(row.price || 0) > 3000 ? 3000 : Number(row.price || 0),
            inventoryItemId: row.inventory_item_id || null,
          };
        });
        setProducts(fetchedProducts);
        writeBrowserCache('saloniq_products', JSON.stringify(fetchedProducts));
      }

      if (orderRows) {
        const fetchedOrders: StoreOrder[] = orderRows.map((row: StoreOrderRow) => ({
          id: String(row.id),
          shopId: Number(row.shop_id || shopId),
          orderNumber: row.order_number,
          customerName: row.customer_name,
          customerPhone: row.customer_phone,
          deliveryType: row.delivery_type,
          address: row.address || undefined,
          items: (row.store_order_items || []).map((item: StoreOrderItemRow) => ({
            productId: item.product_id || '',
            productName: item.product_name,
            productImage: item.product_image || '',
            price: Number(item.price || 0),
            quantity: item.quantity,
          })),
          subtotalAmount: Number(row.subtotal_amount ?? row.total_amount ?? 0),
          taxAmount: Number(row.tax_amount ?? 0),
          feeAmount: Number(row.fee_amount ?? 0),
          taxDetails: Array.isArray(row.tax_details) ? row.tax_details : [],
          feeDetails: Array.isArray(row.fee_details) ? row.fee_details : [],
          totalAmount: Number(row.total_amount || 0),
          paymentMethod: row.payment_method,
          paymentStatus: row.payment_status,
          orderStatus: row.order_status,
          orderDate: row.created_at || new Date().toISOString(),
          notes: row.notes || undefined,
          inventoryDeductedAt: row.inventory_deducted_at || null,
          paymentCollectedAt: row.payment_collected_at || null,
        }));
        setOrders(fetchedOrders);
        writeBrowserCache('saloniq_orders', JSON.stringify(fetchedOrders));
      }
    } catch (error) {
      reportPersistenceError('store.load', error);
      if (isPublicStore) setProducts([]);
    } finally {
      setIsProductsLoading(false);
    }
  }, [isPublicStore, scopedShopId]);

  const refetchOrders = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || isPublicStore || !scopedShopId) return;
    try {
      const { data: orderRows, error: orderError } = await readAllRows<StoreOrderRow>(supabase
        .from('store_orders')
        .select('*, store_order_items(*)',{count:'exact'})
        .eq('shop_id', scopedShopId)
        .order('created_at', { ascending: false }).order('id'));

      if (scopedShopId !== getActiveShopIdSync()) return;

      if (orderError) throw orderError;
      if (orderRows) {
        const fetchedOrders: StoreOrder[] = orderRows.map((row: StoreOrderRow) => ({
          id: String(row.id),
          shopId: Number(row.shop_id || scopedShopId),
          orderNumber: row.order_number,
          customerName: row.customer_name,
          customerPhone: row.customer_phone,
          deliveryType: row.delivery_type,
          address: row.address || undefined,
          items: (row.store_order_items || []).map((item: StoreOrderItemRow) => ({
            productId: item.product_id || '',
            productName: item.product_name,
            productImage: item.product_image || '',
            price: Number(item.price || 0),
            quantity: item.quantity,
          })),
          subtotalAmount: Number(row.subtotal_amount ?? row.total_amount ?? 0),
          taxAmount: Number(row.tax_amount ?? 0),
          feeAmount: Number(row.fee_amount ?? 0),
          taxDetails: Array.isArray(row.tax_details) ? row.tax_details : [],
          feeDetails: Array.isArray(row.fee_details) ? row.fee_details : [],
          totalAmount: Number(row.total_amount || 0),
          paymentMethod: row.payment_method,
          paymentStatus: row.payment_status,
          orderStatus: row.order_status,
          orderDate: row.created_at || new Date().toISOString(),
          notes: row.notes || undefined,
          inventoryDeductedAt: row.inventory_deducted_at || null,
          paymentCollectedAt: row.payment_collected_at || null,
        }));
        setOrders(fetchedOrders);
        writeBrowserCache('saloniq_orders', JSON.stringify(fetchedOrders));
      }
    } catch (err) {
      console.warn('Error refetching store orders:', err);
    }
  }, [isPublicStore, scopedShopId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    void (async () => {
      const shopId = isPublicStore ? await resolvePublicCatalogShopId() : getActiveShopIdSync();
      if (!active) return;
      setScopedShopId(shopId);
      await fetchProductsFromSupabase(shopId);
      await fetchTaxFeeConfigs(shopId);
    })();

    const unsubscribe = isPublicStore ? () => undefined : subscribeToActiveShop((shopId) => {
      setOrders([]);
      setProducts([]);
      setScopedShopId(shopId);
      void fetchProductsFromSupabase(shopId);
      void fetchTaxFeeConfigs(shopId);
    });

    // Realtime Postgres changes subscriptions
    const shopFilter = scopedShopId ? `shop_id=eq.${scopedShopId}` : undefined;
    const productsChannel = supabase
      .channel(`store_products_realtime:${scopedShopId || 'resolving'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_products', filter: shopFilter }, () => {
        if (active) void fetchProductsFromSupabase();
      })
      .subscribe();

    const ordersChannel = isPublicStore || !scopedShopId ? null : supabase
      .channel(`store_orders_realtime:${scopedShopId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_orders', filter: shopFilter }, () => {
        if (active) void refetchOrders();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_order_items', filter: shopFilter }, () => {
        if (active) void refetchOrders();
      })
      .subscribe();

    const taxFeeChannel = supabase
      .channel('store_tax_fee_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_tax_fee_configs' }, () => {
        if (active) void fetchTaxFeeConfigs();
      })
      .subscribe();

    // Cross-tab / Window event listeners
    const handleOrderCreated = () => { if (active) void refetchOrders(); };
    const handleOrderStatusUpdated = () => { if (active) void refetchOrders(); };
    const handleOrderCancelled = () => { if (active) void refetchOrders(); };

    window.addEventListener('saloniq_order_created', handleOrderCreated);
    window.addEventListener('saloniq_order_status_updated', handleOrderStatusUpdated);
    window.addEventListener('saloniq_order_cancelled', handleOrderCancelled);

    // A suspended PWA can miss socket events; resync without remounting the UI.
    const resync = () => {
      if (!active || document.visibilityState === 'hidden' || !scopedShopId) return;
      void fetchProductsFromSupabase(scopedShopId);
      void fetchTaxFeeConfigs(scopedShopId);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') resync(); };
    window.addEventListener('focus', resync);
    window.addEventListener('online', resync);
    document.addEventListener('visibilitychange', onVisible);
    const poll = window.setInterval(resync, 60_000);

    return () => {
      active = false;
      window.clearInterval(poll);
      window.removeEventListener('focus', resync);
      window.removeEventListener('online', resync);
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe();
      void supabase.removeChannel(productsChannel);
      if (ordersChannel) void supabase.removeChannel(ordersChannel);
      void supabase.removeChannel(taxFeeChannel);
      window.removeEventListener('saloniq_order_created', handleOrderCreated);
      window.removeEventListener('saloniq_order_status_updated', handleOrderStatusUpdated);
      window.removeEventListener('saloniq_order_cancelled', handleOrderCancelled);
    };
  }, [fetchProductsFromSupabase, fetchTaxFeeConfigs, refetchOrders, isPublicStore, scopedShopId]);

  const addProduct = async (
    product: Omit<StoreProduct, 'id' | 'createdDate'>,
    inventorySource?: StoreInventorySource
  ): Promise<StoreProduct> => {
    requireSalonCloudinaryUrl(product.image || '', 'Product image');
    product.images?.forEach(url => requireSalonCloudinaryUrl(url, 'Product image'));
    if (isPublicStore) throw new Error('Products cannot be managed from the public storefront.');
    const initialImages = product.images && product.images.length > 0
      ? product.images
      : (product.image ? [product.image] : []);
    if (initialImages.length > 3) throw new Error('A store product can have at most three images.');
    const newProduct: StoreProduct = {
      ...product,
      id: createId(),
      image: product.image || initialImages[0] || '',
      images: initialImages,
      createdDate: new Date().toISOString().split('T')[0],
      cashback: product.cashback ?? (product.price > 3000 ? 3000 : product.price)
    };

    if (isSupabaseConfigured && supabase) {
      try {
        if (isPublicStore || !scopedShopId) throw new Error('Products cannot be managed from the public storefront.');
        const payload: Record<string, unknown> = {
          shop_id: scopedShopId,
          name: newProduct.name,
          category: newProduct.category,
          brand: newProduct.brand,
          price: newProduct.price,
          stock: newProduct.stock,
          image: newProduct.image,
          images: newProduct.images,
          description: newProduct.description,
          status: newProduct.status,
          inventory_item_id: newProduct.inventoryItemId || null,
        };
        const result = inventorySource
          ? await supabase.rpc('publish_store_product_from_inventory_with_images', {
              p_shop_id: Number(scopedShopId),
              p_inventory_item_id: inventorySource.id,
              p_name: newProduct.name,
              p_category: newProduct.category,
              p_brand: newProduct.brand,
              p_sku: inventorySource.sku || '',
              p_unit: inventorySource.unit || 'pcs',
              p_stock: newProduct.stock,
              p_cost: inventorySource.cost || 0,
              p_price: newProduct.price,
              p_image: newProduct.image,
              p_images: newProduct.images,
              p_description: newProduct.description,
              p_status: newProduct.status,
            })
          : await supabase.from('store_products').insert(payload).select('*').single();
        const { data, error } = result;
        if (error) throw error;
        const persisted = Array.isArray(data) ? data[0] : data;
        if (!persisted?.id) throw new Error('The database did not return the published product.');
        newProduct.id = String(persisted.id);
        newProduct.stock = Number(persisted.stock ?? newProduct.stock);
        newProduct.status = persisted.status || newProduct.status;
        newProduct.inventoryItemId = persisted.inventory_item_id || null;
      } catch (error) {
        reportPersistenceError('store.product.add', error);
        const message = error instanceof Error
          ? error.message
          : error && typeof error === 'object' && 'message' in error
            ? String(error.message)
            : 'Failed to publish product.';
        if (message.toLowerCase().includes('duplicate') || message.toLowerCase().includes('unique')) {
          throw new Error('This inventory product is already posted to the public store.');
        }
        throw new Error(message);
      }
    }

    setProducts(prev => {
      const updated = [newProduct, ...prev.filter(existing => existing.id !== newProduct.id)];
      writeBrowserCache('saloniq_products', JSON.stringify(updated));
      return updated;
    });
    return newProduct;
  };

  const updateProduct = async (id: string, updates: Partial<StoreProduct>) => {
    if (updates.images && updates.images.length > 3) throw new Error('A store product can have at most three images.');
    if (updates.image !== undefined) requireSalonCloudinaryUrl(updates.image, 'Product image');
    updates.images?.forEach(url => requireSalonCloudinaryUrl(url, 'Product image'));
    if (isPublicStore || !scopedShopId) throw new Error('Products cannot be managed outside an authorized shop scope.');
    if (!isSupabaseConfigured || !supabase) throw new Error('Product changes require a database connection.');
    const product=products.find(row=>row.id===id);
    if(!product)throw new Error('Reload the product before editing.');
    if(product.inventoryItemId)delete updates.stock;

    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const fields: Array<[keyof StoreProduct, string]> = [
      ['name', 'name'], ['category', 'category'], ['brand', 'brand'], ['price', 'price'], ['stock', 'stock'],
      ['image', 'image'], ['description', 'description'], ['status', 'status'],
    ];
    fields.forEach(([source, target]) => { if (updates[source] !== undefined) payload[target] = updates[source]; });
    if (updates.images !== undefined) payload.images = updates.images;

    if(!isUuid(id))throw new Error('Select a persisted inventory product.');
    const {error}=await supabase.from('store_products').update(payload).eq('id',id).eq('shop_id',scopedShopId).select('id').single();
    if(error)throw new Error(error.message);
    if(getActiveShopIdSync()!==scopedShopId)return;
    setProducts(prev => {
      const updated = prev.map(p => {
        if (p.id === id) {
          const newPrice = updates.price !== undefined ? updates.price : p.price;
          const updatedImgs = updates.images !== undefined 
            ? updates.images 
            : (updates.image ? [updates.image] : p.images);
          return {
            ...p,
            ...updates,
            image: updates.image !== undefined ? updates.image : (updatedImgs && updatedImgs[0] ? updatedImgs[0] : p.image),
            images: updatedImgs,
            cashback: updates.cashback ?? (newPrice > 3000 ? 3000 : newPrice)
          };
        }
        return p;
      });
      writeBrowserCache('saloniq_products', JSON.stringify(updated));
      return updated;
    });
  };

  const deleteProduct = (id: string) => {
    if (isPublicStore || !scopedShopId) throw new Error('Products cannot be managed outside an authorized shop scope.');
    setProducts(prev => {
      const updated = prev.filter(p => p.id !== id);
      writeBrowserCache('saloniq_products', JSON.stringify(updated));
      return updated;
    });

    if (!isSupabaseConfigured || !supabase) return;

    if (isUuid(id)) {
      void supabase.from('store_products').delete().eq('id', id).eq('shop_id', scopedShopId).then(({ error }) => {
        if (error) reportPersistenceError('store.product.delete', error);
      });
    }
  };

  // Place order with transparent breakdown and server-authoritative persistence
  const placeOrder = async (orderData: Omit<StoreOrder, 'id' | 'orderNumber' | 'orderDate'>): Promise<StoreOrder> => {
    const fulfillmentType: StoreOrder['deliveryType'] = isPublicStore ? 'pickup' : orderData.deliveryType;
    const breakdown = calculateOrderBreakdown(
      orderData.items.map(it => ({ price: it.price, quantity: it.quantity })),
      fulfillmentType
    );

    let newOrder: StoreOrder = {
      ...orderData,
      deliveryType: fulfillmentType,
      address: fulfillmentType === 'pickup' ? undefined : orderData.address,
      shopId: scopedShopId || undefined,
      id: createId(),
      orderNumber: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
      orderDate: new Date().toISOString(),
      subtotalAmount: orderData.subtotalAmount ?? breakdown.subtotal,
      taxAmount: orderData.taxAmount ?? breakdown.taxAmount,
      feeAmount: orderData.feeAmount ?? breakdown.feeAmount,
      taxDetails: orderData.taxDetails ?? breakdown.taxDetails,
      feeDetails: orderData.feeDetails ?? breakdown.feeDetails,
      totalAmount: orderData.totalAmount || breakdown.totalAmount,
      orderStatus: 'pending'
    };

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('The store is temporarily unavailable. Please try again later.');
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const shopId = isPublicStore ? await resolvePublicCatalogShopId() : scopedShopId;
        if (!shopId) throw new Error('No authoritative shop scope is available for this order.');

        if (isPublicStore) {
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          if (sessionError || !sessionData.session?.user) {
            throw new Error('Sign in or create an account before placing an order.');
          }
          const { data: profileData, error: profileError } = await supabase.rpc('get_current_customer_profile');
          const profile = Array.isArray(profileData) ? profileData[0] : profileData;
          const profileName = typeof profile?.name === 'string' ? profile.name.trim() : '';
          const profilePhone = typeof profile?.phone === 'string'
            ? profile.phone.replace(/\D/g, '').slice(-10)
            : '';
          if (profileError || profileName.length < 2 || !/^[6-9]\d{9}$/.test(profilePhone)) {
            throw new Error('Your verified customer profile is incomplete. Update your account details before ordering.');
          }
          newOrder = {
            ...newOrder,
            customerName: profileName,
            customerPhone: profilePhone,
            deliveryType: 'pickup',
            address: undefined,
          };
          const { data, error } = await supabase.rpc('create_public_store_order', {
            p_customer_name: newOrder.customerName,
            p_customer_phone: newOrder.customerPhone,
            p_delivery_type: 'pickup',
            p_address: null,
            p_payment_method: newOrder.paymentMethod,
            p_notes: newOrder.notes || null,
            p_items: newOrder.items.map(item => ({ product_id: item.productId, quantity: item.quantity })),
          });
          if (error) throw error;
          const persisted = Array.isArray(data) ? data[0] : data;
          if (!persisted?.order_id || !persisted?.order_number) {
            throw new Error('The database did not confirm this order. Please try again.');
          }
          newOrder = {
            ...newOrder,
            id: String(persisted.order_id),
            orderNumber: String(persisted.order_number),
            subtotalAmount: Number(persisted.subtotal_amount ?? newOrder.subtotalAmount),
            taxAmount: Number(persisted.tax_amount ?? newOrder.taxAmount),
            feeAmount: Number(persisted.fee_amount ?? newOrder.feeAmount),
            totalAmount: Number(persisted.total_amount ?? newOrder.totalAmount),
          };
        } else {
          const { error: orderError } = await supabase.from('store_orders').insert({
            id: newOrder.id,
            shop_id: shopId,
            order_number: newOrder.orderNumber,
            customer_name: newOrder.customerName,
            customer_phone: newOrder.customerPhone,
            delivery_type: newOrder.deliveryType,
            address: newOrder.address || null,
            subtotal_amount: newOrder.subtotalAmount,
            tax_amount: newOrder.taxAmount,
            fee_amount: newOrder.feeAmount,
            tax_details: newOrder.taxDetails || [],
            fee_details: newOrder.feeDetails || [],
            total_amount: newOrder.totalAmount,
            payment_method: newOrder.paymentMethod,
            payment_status: newOrder.paymentStatus,
            order_status: newOrder.orderStatus,
            notes: newOrder.notes || null,
          });
          if (orderError) throw orderError;

          const { error: itemsError } = await supabase.from('store_order_items').insert(newOrder.items.map(item => ({
            id: createId(),
            order_id: newOrder.id,
            shop_id: shopId,
            product_id: isUuid(item.productId) ? item.productId : null,
            product_name: item.productName,
            product_image: item.productImage || null,
            price: item.price,
            quantity: item.quantity,
          })));
          if (itemsError) throw itemsError;
        }
      } catch (error) {
        reportPersistenceError('store.order.add', error);
        const persistenceMessage = error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error
            ? String((error as { message?: unknown }).message || '')
            : '';
        throw new Error(persistenceMessage || 'Failed to save the order. Please try again.');
      }
    }

    setOrders(prev => {
      const updated = [newOrder, ...prev.filter(o => o.id !== newOrder.id)];
      writeBrowserCache('saloniq_orders', JSON.stringify(updated));
      return updated;
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('saloniq_order_created', { detail: { order: newOrder } }));
    }

    return newOrder;
  };

  const updateOrderStatus = async (orderId: string, status: StoreOrder['orderStatus']): Promise<void> => {
    if (isPublicStore || !scopedShopId) throw new Error('Orders cannot be managed outside an authorized shop scope.');
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured.');
    if (!isUuid(orderId)) throw new Error('Only persisted orders can be updated.');

    const { data, error } = await supabase.rpc('set_store_order_status', {
      p_order_id: orderId,
      p_status: status,
    });
    if (error) {
      reportPersistenceError('store.order.update', error);
      throw new Error(error.message || 'Failed to update the order status.');
    }

    const result = Array.isArray(data) ? data[0] : data;
    const persistedStatus = (result?.order_status || status) as StoreOrder['orderStatus'];
    setOrders(prev => {
      const updated = prev.map(order => order.id === orderId ? {
        ...order,
        orderStatus: persistedStatus,
        paymentStatus: result?.payment_status || (persistedStatus === 'completed' ? 'completed' : order.paymentStatus),
        inventoryDeductedAt: result?.inventory_deducted_at || order.inventoryDeductedAt || null,
      } : order);
      writeBrowserCache('saloniq_orders', JSON.stringify(updated));
      return updated;
    });

    await Promise.all([refetchOrders(), fetchProductsFromSupabase(scopedShopId)]);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('saloniq_order_status_updated', { detail: { orderId, status: persistedStatus } }));
    }
  };

  // Customer cancellation of store order (allowed ONLY when pending)
  const cancelCustomerOrder = async (orderId: string, _phone: string): Promise<{ success: boolean; message: string }> => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (targetOrder && targetOrder.orderStatus !== 'pending') {
      return {
        success: false,
        message: 'Order cannot be cancelled because it has already been accepted or processed by the salon.'
      };
    }

    let restoreStockLocally = false;
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.rpc('cancel_current_customer_order', {
          p_order_id: orderId
        });
        if (error) {
          return {
            success: false,
            message: error.message || 'Failed to cancel order.'
          };
        }
        restoreStockLocally = data === true;
      } catch (err: unknown) {
        return {
          success: false,
          message: err instanceof Error ? err.message : 'Failed to cancel order.'
        };
      }
    }

    // Update local orders state
    setOrders(prev => {
      const updated = prev.map(ord => ord.id === orderId ? { ...ord, orderStatus: 'cancelled' as const } : ord);
      writeBrowserCache('saloniq_orders', JSON.stringify(updated));
      return updated;
    });

    // Restore inventory locally
    if (targetOrder && restoreStockLocally) {
      setProducts(prev => {
        const updated = prev.map(prod => {
          const item = targetOrder.items.find(i => i.productId === prod.id);
          if (item) {
            const newStock = prod.stock + item.quantity;
            return {
              ...prod,
              stock: newStock,
              status: prod.status === 'out_of_stock' && newStock > 0 ? ('active' as const) : prod.status
            };
          }
          return prod;
        });
        writeBrowserCache('saloniq_products', JSON.stringify(updated));
        return updated;
      });
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('saloniq_order_cancelled', { detail: { orderId } }));
    }

    return {
      success: true,
      message: 'Order cancelled successfully.'
    };
  };

  // Query orders owned by the currently authenticated customer. The phone
  // parameter is retained in the public context contract for UI compatibility,
  // but is never used as authorization evidence.
  const fetchCustomerOrders = useCallback(async (phone: string): Promise<StoreOrder[]> => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!cleanPhone || cleanPhone.length < 10) return [];

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.rpc('get_current_customer_orders');
        if (!error && Array.isArray(data)) {
          return data.map((row: CustomerOrderRow) => ({
            id: String(row.id),
            orderNumber: row.order_number,
            customerName: row.customer_name,
            customerPhone: row.customer_phone,
            deliveryType: row.delivery_type,
            address: row.address || undefined,
            items: (row.items || []).map((item: StoreOrderItemRow) => ({
              productId: item.product_id || '',
              productName: item.product_name,
              productImage: item.product_image || '',
              price: Number(item.price || 0),
              quantity: Number(item.quantity || 1),
            })),
            subtotalAmount: Number(row.subtotal_amount ?? row.total_amount ?? 0),
            taxAmount: Number(row.tax_amount ?? 0),
            feeAmount: Number(row.fee_amount ?? 0),
            taxDetails: Array.isArray(row.tax_details) ? row.tax_details : [],
            feeDetails: Array.isArray(row.fee_details) ? row.fee_details : [],
            totalAmount: Number(row.total_amount || 0),
            paymentMethod: row.payment_method,
            paymentStatus: row.payment_status,
            orderStatus: row.order_status,
            orderDate: row.created_at || new Date().toISOString(),
            notes: row.notes || undefined,
          }));
        }
      } catch (err) {
        console.warn('Error fetching customer orders via RPC:', err);
      }
    }

    const saved = localStorage.getItem('saloniq_orders');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((o: StoreOrder) => {
            const oPhone = (o.customerPhone || '').replace(/\D/g, '').slice(-10);
            return oPhone === cleanPhone;
          });
        }
      } catch { /* Invalid legacy cache is ignored. */ }
    }
    return [];
  }, []);

  // Admin Tax & Fee Management
  const addTaxFeeConfig = async (config: Omit<StoreTaxFeeConfig, 'id'>) => {
    if (isPublicStore || !scopedShopId) throw new Error('Tax and fees cannot be managed outside an authorized shop scope.');
    if (!config.name.trim()) throw new Error('Config name is required.');
    if (Number(config.rate) < 0 || isNaN(Number(config.rate))) throw new Error('Rate must be a non-negative number.');

    const newConfig: StoreTaxFeeConfig = {
      ...config,
      id: createId(),
      shopId: scopedShopId,
      rate: Number(config.rate),
      createdAt: new Date().toISOString(),
    };

    setTaxFeeConfigs(prev => {
      const updated = [...prev, newConfig];
      writeBrowserCache('saloniq_tax_fee_configs', JSON.stringify(updated));
      return updated;
    });

    if (isSupabaseConfigured && supabase) {
      try {
        const payload: Record<string, unknown> = {
          shop_id: scopedShopId,
          name: newConfig.name.trim(),
          type: newConfig.type,
          rate: newConfig.rate,
          applies_to: newConfig.appliesTo,
          is_active: newConfig.isActive,
        };
        if (isUuid(newConfig.id)) payload.id = newConfig.id;
        const { error } = await supabase.from('store_tax_fee_configs').insert(payload);
        if (error) reportPersistenceError('store.tax_fee.add', error);
      } catch (err) {
        reportPersistenceError('store.tax_fee.add', err);
      }
    }
  };

  const updateTaxFeeConfig = async (id: string, updates: Partial<StoreTaxFeeConfig>) => {
    if (isPublicStore || !scopedShopId) throw new Error('Tax and fees cannot be managed outside an authorized shop scope.');
    if (updates.rate !== undefined && (Number(updates.rate) < 0 || isNaN(Number(updates.rate)))) {
      throw new Error('Rate must be a non-negative number.');
    }

    setTaxFeeConfigs(prev => {
      const updated = prev.map(cfg => cfg.id === id ? { ...cfg, ...updates } : cfg);
      writeBrowserCache('saloniq_tax_fee_configs', JSON.stringify(updated));
      return updated;
    });

    if (isSupabaseConfigured && supabase && isUuid(id)) {
      try {
        const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (updates.name !== undefined) payload.name = updates.name.trim();
        if (updates.rate !== undefined) payload.rate = Number(updates.rate);
        if (updates.type !== undefined) payload.type = updates.type;
        if (updates.appliesTo !== undefined) payload.applies_to = updates.appliesTo;
        if (updates.isActive !== undefined) payload.is_active = updates.isActive;

        const { error } = await supabase.from('store_tax_fee_configs').update(payload).eq('id', id);
        if (error) reportPersistenceError('store.tax_fee.update', error);
      } catch (err) {
        reportPersistenceError('store.tax_fee.update', err);
      }
    }
  };

  const deleteTaxFeeConfig = async (id: string) => {
    if (isPublicStore || !scopedShopId) throw new Error('Tax and fees cannot be managed outside an authorized shop scope.');
    setTaxFeeConfigs(prev => {
      const updated = prev.filter(cfg => cfg.id !== id);
      writeBrowserCache('saloniq_tax_fee_configs', JSON.stringify(updated));
      return updated;
    });

    if (isSupabaseConfigured && supabase && isUuid(id)) {
      try {
        const { error } = await supabase.from('store_tax_fee_configs').delete().eq('id', id);
        if (error) reportPersistenceError('store.tax_fee.delete', error);
      } catch (err) {
        reportPersistenceError('store.tax_fee.delete', err);
      }
    }
  };

  const toggleTaxFeeConfig = async (id: string, isActive: boolean) => {
    await updateTaxFeeConfig(id, { isActive });
  };

  return (
    <StoreContext.Provider
      value={{
        products,
        isProductsLoading,
        orders,
        taxFeeConfigs,
        addProduct,
        updateProduct,
        deleteProduct,
        placeOrder,
        updateOrderStatus,
        refetchProducts: fetchProductsFromSupabase,
        refetchOrders,
        addTaxFeeConfig,
        updateTaxFeeConfig,
        deleteTaxFeeConfig,
        toggleTaxFeeConfig,
        calculateOrderBreakdown,
        cancelCustomerOrder,
        fetchCustomerOrders,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
