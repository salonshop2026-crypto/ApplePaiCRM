import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { 
  ShoppingBag, 
  X, 
  Trash2, 
  Plus, 
  Minus, 
  ArrowRight, 
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  Package,
  MapPin,
  CreditCard,
  Loader2
} from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { useStore, StoreOrder } from "@/contexts/StoreContext";
import { useCustomerAuth } from "@/contexts/CustomerAuthContext";
import { CustomerAuthModal } from "@/public-ui/components/CustomerAuthModal";
import { toast } from "sonner";
import { optimizedSalonImageUrl } from "@/services/cloudinaryUrl";
import { validateIndianPhone } from '@/utils/validation';

export interface CartDrawerProps {
  onClose?: () => void;
  onNavigate?: (to: string) => void;
}

export function CartDrawer({ onClose, onNavigate }: CartDrawerProps = {}) {
  const { 
    cartItems, 
    totalItemsCount, 
    totalPrice, 
    totalCashback, 
    isCartOpen, 
    setIsCartOpen, 
    removeFromCart, 
    updateQuantity, 
    clearCart 
  } = useCart();

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      setIsCartOpen(false);
    }
  };

  const handleLinkNavigate = (e: React.MouseEvent, to: string) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(to);
    } else {
      setIsCartOpen(false);
    }
  };

  const { calculateOrderBreakdown, placeOrder } = useStore();
  const customerAuth = useCustomerAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<'bag' | 'checkout' | 'success'>('bag');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'upi'>('upi');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<StoreOrder | null>(null);

  // Reset step to bag when cart is closed
  useEffect(() => {
    if (!isCartOpen) {
      setTimeout(() => {
        setStep('bag');
      }, 300);
    }
  }, [isCartOpen]);

  // Live order breakdown calculation
  const breakdown = calculateOrderBreakdown(
    cartItems.map(it => ({ price: it.price, quantity: it.quantity })),
    'pickup'
  );

  const openCheckout = () => {
    if (customerAuth.isLoading) {
      toast.info('Checking your customer account…');
      return;
    }
    if (!customerAuth.isCustomer || !customerAuth.profile) {
      setIsAuthModalOpen(true);
      return;
    }
    setStep('checkout');
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0) {
      toast.error('Your cart is empty.');
      return;
    }

    if (!customerAuth.isCustomer || !customerAuth.profile) {
      setIsAuthModalOpen(true);
      toast.error('Sign in or create an account before placing your order.');
      return;
    }

    const trimmedName = customerAuth.profile.name.trim();
    const cleanPhone = customerAuth.profile.phone.replace(/\D/g, '').slice(-10);

    if (trimmedName.length < 2) {
      toast.error('Please enter a valid customer name.');
      return;
    }
    const phoneVal = validateIndianPhone(cleanPhone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }
    setIsSubmitting(true);
    try {
      const order = await placeOrder({
        customerName: trimmedName,
        customerPhone: cleanPhone.slice(-10),
        deliveryType: 'pickup',
        address: undefined,
        items: cartItems.map(item => ({
          productId: item.id,
          productName: item.name,
          productImage: item.image || '',
          price: item.price,
          quantity: item.quantity,
        })),
        subtotalAmount: breakdown.subtotal,
        taxAmount: breakdown.taxAmount,
        feeAmount: breakdown.feeAmount,
        taxDetails: breakdown.taxDetails,
        feeDetails: breakdown.feeDetails,
        totalAmount: breakdown.totalAmount,
        paymentMethod,
        paymentStatus: 'pending',
        orderStatus: 'pending',
        notes: notes.trim() || undefined,
      });

      setPlacedOrder(order);
      clearCart();
      setStep('success');
      toast.success('Order placed successfully!', {
        description: `Order #${order.orderNumber} has been received.`
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to place order. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isCartOpen) return null;

  return (
    <>
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
    >
      <aside
        className="ml-auto flex h-full w-full sm:w-[460px] max-w-[100vw] sm:max-w-[460px] flex-col bg-white dark:bg-zinc-900 shadow-2xl border-l border-[#EAE4D9] dark:border-zinc-800 animate-in slide-in-from-right duration-200 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#EAE4D9] dark:border-zinc-800 bg-[#FAF8F5]/90 dark:bg-zinc-900/90 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {step === 'checkout' ? (
              <button
                type="button"
                onClick={() => setStep('bag')}
                className="grid h-9 w-9 place-items-center rounded-2xl bg-white dark:bg-zinc-800 border border-[#EAE4D9] dark:border-zinc-700 text-stone-700 dark:text-stone-200 hover:bg-[#F4EFE6] transition-all active:scale-95 shadow-2xs shrink-0 mr-1"
                title="Back to Bag"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <div className="relative h-10 w-10 sm:h-11 sm:w-11 rounded-2xl bg-gradient-to-tr from-[#C9982E] via-[#F5D580] to-[#E5B558] p-[1.5px] shadow-xs shrink-0 flex items-center justify-center">
                <div className="h-full w-full rounded-2xl bg-[#FAF5EB] dark:bg-zinc-900 flex items-center justify-center">
                  <ShoppingBag className="h-5 w-5 text-stone-950 dark:text-amber-400" />
                </div>
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-cinzel font-bold text-lg sm:text-xl tracking-tight text-stone-900 dark:text-stone-100 leading-none truncate">
                  {step === 'bag' ? 'Shopping Bag' : step === 'checkout' ? 'Order Checkout' : 'Order Placed!'}
                </h2>
                {step === 'bag' && totalItemsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#C9982E] text-stone-950 text-[10px] font-black shadow-2xs shrink-0">
                    {totalItemsCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 dark:text-zinc-400 mt-1 truncate">
                {step === 'bag'
                  ? totalItemsCount === 0 ? "Your luxury bag is empty" : `${totalItemsCount} ${totalItemsCount === 1 ? 'item' : 'items'} ready for checkout`
                  : step === 'checkout'
                  ? "Confirm your verified account & salon pickup"
                  : "Thank you for shopping with ApplePai Salon"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Shopping Bag"
            className="grid h-9 w-9 place-items-center rounded-2xl bg-white dark:bg-zinc-800 border border-[#EAE4D9] dark:border-zinc-700 text-stone-700 dark:text-stone-200 hover:bg-[#F4EFE6] transition-all active:scale-95 shadow-2xs shrink-0 ml-2"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* STEP 1: BAG ITEMS */}
        {step === 'bag' && (
          <>
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3 bg-[#FAF8F5]/50 dark:bg-zinc-950/40">
              {cartItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <div className="h-16 w-16 rounded-3xl bg-amber-500/10 text-amber-600 grid place-items-center mb-3 border border-amber-500/20 shadow-xs">
                    <ShoppingBag className="h-8 w-8 text-[#C9982E]" />
                  </div>
                  <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                    Your Bag is Empty
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1.5 max-w-xs leading-relaxed">
                    Discover professional haircare, skincare, styling essentials & grooming luxury.
                  </p>
                  <Link
                    to="/products"
                    onClick={() => setIsCartOpen(false)}
                    className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-bold text-xs shadow-md hover:brightness-105 active:scale-95 transition-all"
                  >
                    <span>Browse Salon Store</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ) : (
                <>
                  {totalCashback > 0 && (
                    <div className="rounded-2xl bg-gradient-to-r from-amber-500/10 via-[#FDF5E6] to-amber-500/5 dark:from-amber-950/30 dark:via-zinc-900 dark:to-transparent border border-amber-500/25 p-3 flex items-center gap-2.5 shadow-2xs">
                      <div className="h-7 w-7 rounded-xl bg-[#C9982E] grid place-items-center shrink-0 text-stone-950 shadow-xs">
                        <Sparkles className="h-3.5 w-3.5 fill-stone-950 text-stone-950" />
                      </div>
                      <div className="text-[11px] sm:text-xs text-stone-800 dark:text-stone-200 leading-tight">
                        <span className="font-extrabold text-[#9A6F1A] dark:text-[#E5B558]">
                          ₹{totalCashback.toLocaleString("en-IN")} Cashback
                        </span>{" "}
                        earned! Valid on your next salon appointment.
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {cartItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex gap-3 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-800 shadow-2xs hover:border-[#D6CCA8] transition-all"
                      >
                        <div className="w-20 h-20 sm:w-[84px] sm:h-[84px] rounded-xl bg-[#F6F8FA] dark:bg-zinc-800/80 border border-[#EAE4D9] dark:border-zinc-700/80 p-1.5 shrink-0 overflow-hidden flex items-center justify-center">
                          {item.image ? <img
                            src={optimizedSalonImageUrl(item.image, 240)}
                            alt={item.name}
                            className="max-h-full max-w-full object-contain"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          /> : <ShoppingBag aria-label="No product photo" className="h-7 w-7 text-stone-300" />}
                        </div>

                        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                          <div>
                            {item.brand && (
                              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 tracking-wider uppercase truncate block">
                                {item.brand}
                              </span>
                            )}
                            <h4
                              title={item.name}
                              className="text-xs sm:text-[13px] font-bold text-stone-900 dark:text-stone-100 line-clamp-2 leading-snug mt-0.5"
                            >
                              {item.name}
                            </h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs sm:text-sm font-black text-stone-950 dark:text-white">
                                ₹{item.price.toLocaleString("en-IN")}
                              </span>
                              {item.cashback !== undefined && item.cashback > 0 && (
                                <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300 px-1.5 py-0.5 rounded-md border border-emerald-200/80 dark:border-emerald-800/60">
                                  +₹{item.cashback} CB
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-stone-100 dark:border-zinc-800">
                            <div className="inline-flex items-center gap-1 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-[#EAE4D9] dark:border-zinc-700 p-0.5 shadow-2xs">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                className="h-6 w-6 rounded-lg grid place-items-center text-stone-600 hover:text-stone-950 hover:bg-white dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-700 transition-all active:scale-90"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="w-6 text-center text-xs font-black text-stone-900 dark:text-stone-100">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                className="h-6 w-6 rounded-lg grid place-items-center text-stone-600 hover:text-stone-950 hover:bg-white dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-700 transition-all active:scale-90"
                                aria-label="Increase quantity"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                              title="Remove item"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="p-4 sm:p-5 border-t border-[#EAE4D9] dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0 space-y-3 shadow-[0_-8px_20px_-6px_rgba(0,0,0,0.05)]">
                {/* Dynamic Price Breakdown */}
                <div className="space-y-1.5 text-xs text-stone-500 dark:text-zinc-400">
                  <div className="flex items-center justify-between">
                    <span>Items Subtotal ({totalItemsCount} {totalItemsCount === 1 ? 'unit' : 'units'})</span>
                    <span className="font-semibold text-stone-800 dark:text-stone-200">
                      ₹{breakdown.subtotal.toLocaleString("en-IN")}
                    </span>
                  </div>

                  {breakdown.taxDetails.map((t, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px]">
                      <span>{t.name} {t.rate ? `(${t.rate}%)` : ''}</span>
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        +₹{t.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                  ))}

                  {breakdown.feeDetails.map((f, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px]">
                      <span>{f.name}</span>
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        +₹{f.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-dashed border-[#EAE4D9] dark:border-zinc-800 flex items-baseline justify-between">
                  <div>
                    <span className="text-xs text-stone-500 dark:text-zinc-400 block leading-tight">Total Amount</span>
                    <span className="text-[10px] text-stone-400 dark:text-zinc-500">Includes taxes & selected fees</span>
                  </div>
                  <div className="text-right">
                    <span className="text-lg sm:text-xl font-extrabold text-stone-950 dark:text-stone-50 font-serif">
                      ₹{breakdown.totalAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={clearCart}
                    className="px-3.5 py-3 rounded-2xl border border-[#EAE4D9] dark:border-zinc-700 text-stone-600 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 hover:border-rose-200 text-xs font-bold transition-all active:scale-95 shrink-0"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={openCheckout}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-extrabold text-xs sm:text-sm shadow-md hover:brightness-105 active:scale-[0.98] transition-all"
                  >
                    <span>Proceed to Checkout</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-stone-500 dark:text-zinc-400 pt-0.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>100% Genuine Salon Products · Instant Confirmation</span>
                </div>
              </div>
            )}
          </>
        )}

        {/* STEP 2: CHECKOUT FORM */}
        {step === 'checkout' && (
          <form onSubmit={handleCheckoutSubmit} className="flex-1 flex flex-col justify-between overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FAF8F5]/50 dark:bg-zinc-950/40">
              {/* Verified Customer Contact */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-800 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <span>Verified Customer</span>
                </h4>
                <div className="flex items-center gap-3 rounded-xl bg-emerald-50/70 p-3 text-stone-900 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:text-stone-100 dark:ring-emerald-800">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold">{customerAuth.profile?.name || 'Customer account'}</p>
                    <p className="mt-0.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                      {customerAuth.profile?.phone ? `+91 ${customerAuth.profile.phone.replace(/\D/g, '').slice(-10)}` : 'Verified mobile number'}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-white">Verified</span>
                </div>
              </div>

              {/* Pickup-only Fulfillment */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-800 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-stone-100 flex items-center justify-between">
                  <span>Fulfillment Method</span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                    Pickup only
                  </span>
                </h4>

                <div className="rounded-xl border border-amber-500 bg-amber-50/60 p-3 text-left text-stone-950 shadow-2xs dark:bg-amber-950/30 dark:text-stone-100">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-xs font-bold">Salon Pickup</p>
                      <p className="text-[10px] opacity-80">Collect your order from the ApplePai salon counter.</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Payment Method */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-800 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-stone-100">
                  Payment Method
                </h4>

                <div className="grid grid-cols-3 gap-2">
                  {(['upi', 'card', 'cash'] as const).map(method => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        paymentMethod === method
                          ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/30 text-stone-950 dark:text-stone-100 font-bold shadow-2xs'
                          : 'border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-400 text-xs'
                      }`}
                    >
                      <span className="text-[11px] uppercase tracking-wider block">
                        {method === 'cash' ? 'Cash/Pay Later' : method.toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Order Notes */}
              <div>
                <label className="text-[11px] font-semibold text-stone-600 dark:text-zinc-300 block mb-1">
                  Order Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Any preference or message for the salon"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 text-xs text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-amber-500/50"
                />
              </div>
            </div>

            {/* Checkout Footer with Complete Breakdown */}
            <div className="p-4 sm:p-5 border-t border-[#EAE4D9] dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0 space-y-3 shadow-[0_-8px_20px_-6px_rgba(0,0,0,0.05)]">
              <div className="space-y-1.5 text-xs text-stone-500 dark:text-zinc-400">
                <div className="flex items-center justify-between">
                  <span>Subtotal ({totalItemsCount} items)</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    ₹{breakdown.subtotal.toLocaleString("en-IN")}
                  </span>
                </div>

                {breakdown.taxDetails.map((t, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[11px]">
                    <span>{t.name} {t.rate ? `(${t.rate}%)` : ''}</span>
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      +₹{t.amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}

                {breakdown.feeDetails.map((f, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[11px]">
                    <span>{f.name}</span>
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      +₹{f.amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-dashed border-[#EAE4D9] dark:border-zinc-800 flex items-baseline justify-between">
                <div>
                  <span className="text-xs text-stone-500 dark:text-zinc-400 block leading-tight">Total Payable</span>
                  <span className="text-[10px] text-stone-400 dark:text-zinc-500">Authoritative price snapshot</span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-extrabold text-stone-950 dark:text-stone-50 font-serif">
                    ₹{breakdown.totalAmount.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-extrabold text-xs sm:text-sm shadow-md hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Processing Order…</span>
                  </>
                ) : (
                  <>
                    <span>Confirm & Place Order (₹{breakdown.totalAmount.toLocaleString("en-IN")})</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: ORDER SUCCESS SCREEN */}
        {step === 'success' && placedOrder && (
          <div className="flex-1 flex flex-col justify-between p-5 text-center bg-[#FAF8F5]/80 dark:bg-zinc-950/40 overflow-y-auto">
            <div className="space-y-4 my-auto py-6">
              <div className="h-16 w-16 rounded-full bg-emerald-500 text-white grid place-items-center mx-auto shadow-lg shadow-emerald-500/20 animate-in zoom-in-75">
                <CheckCircle2 className="h-8 w-8" />
              </div>

              <div>
                <span className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-widest block">
                  Order Confirmed
                </span>
                <h3 className="text-xl font-serif font-black text-stone-900 dark:text-stone-100 mt-1">
                  Thank You, {placedOrder.customerName}!
                </h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
                  Reference: <strong className="text-stone-900 dark:text-stone-100 font-mono">{placedOrder.orderNumber}</strong>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-800 text-left text-xs space-y-2 shadow-2xs max-w-sm mx-auto">
                <div className="flex justify-between pb-2 border-b border-stone-100 dark:border-zinc-800">
                  <span className="text-stone-500">Delivery:</span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100 uppercase text-[11px]">
                    Salon Pickup
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-stone-100 dark:border-zinc-800">
                  <span className="text-stone-500">Status:</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold text-[10px]">
                    Order Pending
                  </span>
                </div>
                <div className="flex justify-between pb-2 border-b border-stone-100 dark:border-zinc-800">
                  <span className="text-stone-500">Items Count:</span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {placedOrder.items.reduce((s, i) => s + i.quantity, 0)} units
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-bold">
                  <span className="text-stone-900 dark:text-stone-100">Total:</span>
                  <span className="text-amber-600 dark:text-amber-400 font-black">
                    ₹{placedOrder.totalAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-stone-500 dark:text-zinc-400 max-w-xs mx-auto">
                You can track this order and manage cancellations (while pending) in your Customer Account.
              </p>
            </div>

            <div className="space-y-2 pt-4">
              <button
                type="button"
                onClick={() => {
                  setIsCartOpen(false);
                  navigate('/account?tab=orders');
                }}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-extrabold text-xs sm:text-sm shadow-md hover:brightness-105 active:scale-[0.98] transition-all"
              >
                <span>View Order in My Account</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsCartOpen(false);
                }}
                className="w-full py-2.5 px-4 rounded-2xl border border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-300 font-bold text-xs hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
    <CustomerAuthModal
      isOpen={isAuthModalOpen}
      onClose={() => setIsAuthModalOpen(false)}
      onSuccess={() => setStep('checkout')}
      title="Sign in to checkout"
      description="Sign in or create your verified ApplePai customer account to place a store-pickup order."
    />
    </>
  );
}

export default CartDrawer;
