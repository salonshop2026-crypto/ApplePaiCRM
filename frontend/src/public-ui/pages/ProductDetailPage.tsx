import React, { useState, useEffect, useMemo, useRef } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useStore } from "@/contexts/StoreContext";
import { inr } from "../data";
import { optimizedSalonImageUrl } from "@/services/cloudinaryUrl";
import { useCart } from "@/contexts/CartContext";
import { ProductCard } from "../components/ProductCard";
import { 
  Heart, 
  ShoppingBag, 
  ArrowRight, 
  ArrowLeft, 
  Sparkles, 
  ShieldCheck, 
  Star, 
  Truck, 
  RotateCcw, 
  CheckCircle2, 
  Plus, 
  Minus,
  Share2,
  Clock
} from "lucide-react";
import { toast } from "sonner";

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { products: storeProducts } = useStore();
  const { addToCart, setIsCartOpen } = useCart();

  // Scroll to top on page load or product change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [id]);

  // Resolve only published database products.
  const product = useMemo(() => {
    if (!id) return null;

    // Check store context first (database products)
    const storeItem = storeProducts.find(
      (p) => p.status !== "draft" && (p.id === id || p.id.toLowerCase() === id.toLowerCase())
    );

    if (storeItem) {
      return {
        id: storeItem.id,
        name: storeItem.name,
        brand: storeItem.brand || "ApplePai Luxury",
        category: storeItem.category || "Haircare",
        price: storeItem.price,
        stock: storeItem.stock !== undefined ? storeItem.stock : 0,
        image: storeItem.image || '',
        images: storeItem.images,
        description: storeItem.description || "",
        status: storeItem.status || "active",
        cashback: storeItem.cashback !== undefined ? storeItem.cashback : 0,
        tags: storeItem.category || "Professional Salon Care",
      };
    }

    return null;
  }, [id, storeProducts]);

  // Up to 3 High-resolution images for this product (Max 3 per product)
  const productImages = useMemo(() => {
    if (!product) return [];

    // If product has explicit custom images array, prioritize up to 3 images
    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
      const labels = ["Front Bottle", "Formula & Texture", "Salon Ritual"];
      return product.images.slice(0, 3).map((url, idx) => ({
        id: `img-${idx + 1}`,
        url,
        label: labels[idx] || `View ${idx + 1}`,
      }));
    }

    return product.image ? [{ id: "img-1", url: product.image, label: "Product photo" }] : [];
  }, [product]);

  // Selected image index
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  // Mobile Touch Swiping for Product Image Gallery (Issue 1)
  const galleryTouchStartX = useRef<number | null>(null);
  const galleryTouchStartY = useRef<number | null>(null);

  const handleGalleryTouchStart = (e: React.TouchEvent) => {
    galleryTouchStartX.current = e.touches[0].clientX;
    galleryTouchStartY.current = e.touches[0].clientY;
  };

  const handleGalleryTouchEnd = (e: React.TouchEvent) => {
    if (galleryTouchStartX.current === null || galleryTouchStartY.current === null) return;
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = galleryTouchStartX.current - endX;
    const diffY = galleryTouchStartY.current - endY;

    // Minimum swipe threshold of 45px and predominantly horizontal
    if (Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY) && productImages.length > 1) {
      if (diffX > 0) {
        // Swiped Left -> Next Image
        setSelectedImageIndex((prev) => (prev + 1) % productImages.length);
      } else {
        // Swiped Right -> Previous Image
        setSelectedImageIndex((prev) => (prev - 1 + productImages.length) % productImages.length);
      }
    }
    galleryTouchStartX.current = null;
    galleryTouchStartY.current = null;
  };

  // Wishlist / Like status
  const [isLiked, setIsLiked] = useState<boolean>(false);

  useEffect(() => {
    if (!product) return;
    const checkLiked = () => {
      try {
        const saved = localStorage.getItem("applepai_liked_products");
        if (saved) {
          const list = JSON.parse(saved);
          if (Array.isArray(list)) {
            setIsLiked(list.includes(product.id));
            return;
          }
        }
      } catch {
        // fallback
      }
      setIsLiked(false);
    };

    checkLiked();
    window.addEventListener("applepai_liked_updated", checkLiked);
    return () => window.removeEventListener("applepai_liked_updated", checkLiked);
  }, [product]);

  const toggleLike = () => {
    if (!product) return;
    try {
      const saved = localStorage.getItem("applepai_liked_products");
      let list: string[] = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(list)) list = [];

      if (isLiked) {
        list = list.filter((itemId) => itemId !== product.id);
        setIsLiked(false);
        toast.info("Removed from your wishlist");
      } else {
        list.push(product.id);
        setIsLiked(true);
        toast.success("Added to your wishlist!", {
          description: `${product.name} saved to your favorites.`,
        });
      }
      localStorage.setItem("applepai_liked_products", JSON.stringify(list));
      window.dispatchEvent(new Event("applepai_liked_updated"));
    } catch {
      setIsLiked(!isLiked);
    }
  };

  // Quantity selector
  const [quantity, setQuantity] = useState(1);
  const maxStock = product?.stock !== undefined ? product.stock : 10;
  const isOutOfStock = maxStock <= 0 || product?.status === "out_of_stock";

  const handleQuantityChange = (delta: number) => {
    setQuantity((prev) => {
      const next = prev + delta;
      if (next < 1) return 1;
      if (next > maxStock) {
        toast.error(`Only ${maxStock} units currently available in salon stock.`);
        return prev;
      }
      return next;
    });
  };

  // Add to Bag action
  const handleAddToBag = () => {
    if (!product || isOutOfStock) return;
    addToCart(
      {
        id: product.id,
        name: product.name,
        price: product.price,
        image: productImages[0]?.url || product.image,
        brand: product.brand,
        category: product.category,
        stock: product.stock,
        cashback: product.cashback,
      },
      quantity
    );
  };

  // Order Now action
  const handleOrderNow = () => {
    if (!product || isOutOfStock) return;
    addToCart(
      {
        id: product.id,
        name: product.name,
        price: product.price,
        image: productImages[0]?.url || product.image,
        brand: product.brand,
        category: product.category,
        stock: product.stock,
        cashback: product.cashback,
      },
      quantity
    );
    setIsCartOpen(true);
  };

  // Share product link
  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: product?.name,
        text: `Check out ${product?.name} at ApplePai Salon`,
        url: window.location.href,
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Product link copied to clipboard!");
    }
  };

  // Similar Products & Ritual Pairings (Weighted Relevance Algorithm per Issue 2B)
  const similarProducts = useMemo(() => {
    if (!product) return [];
    
    // Candidate pool: published active store products
    const liveItems = storeProducts.filter((p) => p.status !== "draft");
    const sourceList = liveItems;

    // Deduplicate by ID and strictly exclude the currently viewed product
    const candidateMap = new Map();
    sourceList.forEach((item) => {
      const cleanId = String(item.id).toLowerCase();
      if (cleanId !== String(product.id).toLowerCase() && !candidateMap.has(cleanId)) {
        candidateMap.set(cleanId, item);
      }
    });

    const candidates = Array.from(candidateMap.values());
    if (candidates.length === 0) return [];

    const curCat = (product.category || "").toLowerCase();
    const curBrand = (product.brand || "").toLowerCase();
    const curName = product.name.toLowerCase();
    const curDesc = (product.description || "").toLowerCase();
    const curFull = `${curName} ${curDesc}`;

    // Target concern keywords for salon treatments
    const CONCERN_KEYWORDS = [
      "repair", "colour", "color", "frizz", "dandruff", "keratin", "hydrating",
      "nourishing", "serum", "masque", "mask", "scalp", "shine", "detan", "oil",
      "botox", "curl", "smoothening", "smooth"
    ];

    // Routine pairings: complementary categories/products
    const isShampoo = curFull.includes("shampoo") || curFull.includes("wash") || curFull.includes("cleanser");
    const isMasque = curFull.includes("masque") || curFull.includes("mask") || curFull.includes("conditioner");
    const isSerum = curFull.includes("serum") || curFull.includes("oil") || curFull.includes("elixir");

    const scored = candidates.map((cand) => {
      let score = 0;
      const candCat = (cand.category || "").toLowerCase();
      const candBrand = (cand.brand || "").toLowerCase();
      const candName = cand.name.toLowerCase();
      const candDesc = (cand.description || "").toLowerCase();
      const candFull = `${candName} ${candDesc}`;

      // 1. Same Category (+50 pts)
      if (candCat && curCat && candCat === curCat) {
        score += 50;
      }

      // 2. Same Brand (+25 pts)
      if (candBrand && curBrand && candBrand === curBrand) {
        score += 25;
      }

      // 3. Routine Ritual Complementarity (+20 pts)
      if (isShampoo && (candFull.includes("masque") || candFull.includes("mask") || candFull.includes("conditioner") || candFull.includes("serum") || candFull.includes("oil"))) {
        score += 20;
      } else if (isMasque && (candFull.includes("shampoo") || candFull.includes("serum") || candFull.includes("oil") || candFull.includes("leave-in"))) {
        score += 20;
      } else if (isSerum && (candFull.includes("shampoo") || candFull.includes("masque") || candFull.includes("mask"))) {
        score += 20;
      }

      // 4. Shared Treatment Concern Keywords (+15 pts per match, max +30)
      let concernMatches = 0;
      CONCERN_KEYWORDS.forEach((kw) => {
        if (curFull.includes(kw) && candFull.includes(kw)) {
          concernMatches++;
        }
      });
      score += Math.min(concernMatches * 15, 30);

      // 5. Price Tier Proximity (+10 pts)
      if (product.price > 0 && cand.price > 0) {
        const ratio = Math.abs(cand.price - product.price) / product.price;
        if (ratio <= 0.35) {
          score += 10;
        }
      }

      return { ...cand, relevanceScore: score };
    });

    // Sort descending by relevance score
    scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

    // Return the top 4 to 8 most relevant products
    const relevantMatches = scored.filter((s) => s.relevanceScore > 0);
    if (relevantMatches.length >= 4) {
      return relevantMatches.slice(0, 8);
    }

    // Safe fallback if fewer than 4 scored items: fill remaining from same catalog (never self)
    return scored.slice(0, 8);
  }, [product, storeProducts]);

  // Product not found fallback
  if (!product) {
    return (
      <div className="container-x py-16 text-center max-w-lg mx-auto">
        <div className="h-16 w-16 rounded-3xl bg-amber-500/10 text-amber-600 grid place-items-center mx-auto mb-4 border border-amber-500/20">
          <ShoppingBag className="h-8 w-8 text-[#C9982E]" />
        </div>
        <h2 className="font-serif text-2xl font-bold text-stone-900">Product Not Found</h2>
        <p className="text-sm text-stone-500 mt-2">
          The requested salon material or product is not available in our current catalog.
        </p>
        <Link
          to="/products"
          className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-bold text-xs sm:text-sm shadow-md hover:brightness-105 active:scale-95 transition-all"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Browse Salon Store</span>
        </Link>
      </div>
    );
  }

  const activeImage = productImages[selectedImageIndex] || productImages[0];

  return (
    <div className="container-x py-5 sm:py-8 max-w-6xl mx-auto pb-24">
      {/* 1. Breadcrumb & Back Navigation */}
      <div className="flex items-center justify-between gap-3 text-xs text-stone-500 mb-5 sm:mb-7">
        <div className="flex items-center gap-1.5 overflow-hidden text-ellipsis whitespace-nowrap">
          <Link to="/" className="hover:text-stone-900 transition-colors">Home</Link>
          <span>/</span>
          <Link to="/products" className="hover:text-stone-900 transition-colors">Store</Link>
          <span>/</span>
          <span className="font-medium text-stone-700 dark:text-stone-300 truncate">{product.category}</span>
          <span>/</span>
          <span className="font-bold text-stone-900 dark:text-stone-100 truncate max-w-[150px] sm:max-w-xs">{product.name}</span>
        </div>

        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D9] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-stone-700 dark:text-stone-200 hover:bg-[#FAF8F5] transition-all text-xs font-semibold shrink-0 shadow-2xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
      </div>

      {/* 2. Main Product Showcase (Image Gallery + Buy Box) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        
        {/* ============================================================ */}
        {/* LEFT COLUMN: 3-4 Images Gallery with Like Button             */}
        {/* ============================================================ */}
        <div className="lg:col-span-6 space-y-3">
          {/* Main Large Image Container (Square on mobile, 4:3 on tablet/desktop with mobile swipe) */}
          <div
            onTouchStart={handleGalleryTouchStart}
            onTouchEnd={handleGalleryTouchEnd}
            className="relative aspect-square sm:aspect-[4/3] md:h-80 w-full rounded-2xl sm:rounded-3xl bg-[#F6F8FA] dark:bg-zinc-900 border border-[#EDE7DC] dark:border-zinc-800 p-2 sm:p-3 flex items-center justify-center overflow-hidden shadow-xs group touch-pan-y select-none"
          >
            
            {/* Top Left: Bestseller / Authentic Badge */}
            <div className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 z-20 flex flex-col gap-1.5">
              <span className="rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md px-2.5 py-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-stone-900 dark:text-stone-100 shadow-2xs border border-[#EAE4D9] dark:border-zinc-700 flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-[#C9982E]" />
                100% Authentic
              </span>
            </div>

            {/* Top Right: Wishlist / Like Button */}
            <button
              type="button"
              onClick={toggleLike}
              aria-label={isLiked ? "Remove from favorites" : "Add to favorites"}
              className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 z-20 grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border border-[#EAE4D9] dark:border-zinc-700 text-stone-800 dark:text-stone-200 shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer"
            >
              <Heart
                className={`h-4 w-4 sm:h-4.5 sm:w-4.5 transition-colors ${
                  isLiked 
                    ? "fill-rose-500 text-rose-500 scale-110" 
                    : "text-stone-700 dark:text-stone-300 hover:text-rose-500"
                }`}
              />
            </button>

            {/* Main Product Image */}
            {activeImage ? <img
              src={optimizedSalonImageUrl(activeImage.url, 960)}
              alt={product.name}
              className="max-h-full max-w-full object-contain transition-all duration-300 group-hover:scale-105 pointer-events-none"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            /> : <ShoppingBag aria-label="No product photo" className="h-20 w-20 text-stone-300" />}

            {/* Mobile Image Slide Counter Dots */}
            {productImages.length > 1 && (
              <div className="absolute bottom-2 inset-x-0 z-20 flex sm:hidden items-center justify-center gap-1.5 pointer-events-none">
                {productImages.map((_, idx) => (
                  <span
                    key={idx}
                    className={`transition-all rounded-full ${
                      selectedImageIndex === idx
                        ? "w-4 h-1.5 bg-[#C9982E]"
                        : "w-1.5 h-1.5 bg-stone-400/50"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 3-4 Landscape Thumbnail Selectors (Compact Fixed Dimensions) */}
          <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            {productImages.map((img, idx) => {
              const isSelected = selectedImageIndex === idx;
              return (
                <button
                  key={img.id}
                  onClick={() => setSelectedImageIndex(idx)}
                  className={`relative h-14 w-20 sm:h-16 sm:w-24 rounded-xl p-0.5 bg-white dark:bg-zinc-900 border-2 transition-all overflow-hidden flex items-center justify-center shrink-0 cursor-pointer ${
                    isSelected
                      ? "border-[#C9982E] shadow-sm ring-2 ring-[#C9982E]/20"
                      : "border-[#EDE7DC] dark:border-zinc-800 hover:border-stone-400 opacity-75 hover:opacity-100"
                  }`}
                  aria-label={`View ${img.label}`}
                >
                  <img
                    src={optimizedSalonImageUrl(img.url, 240)}
                    alt={img.label}
                    className="h-full w-full object-cover rounded-lg"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                  {isSelected && (
                    <div className="absolute inset-0 bg-[#C9982E]/10 rounded-lg pointer-events-none" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================ */}
        {/* RIGHT COLUMN: Buy Box, Price, Quantity, Stock, Actions        */}
        {/* ============================================================ */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          
          {/* Header Info */}
          <div className="space-y-2">
            {/* Brand */}
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-bold uppercase tracking-widest text-[#B38328] dark:text-[#E5B558]">
                {product.brand}
              </span>
              <button 
                type="button" 
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors"
                title="Share product"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>
            </div>

            {/* Product Title */}
            <h1 className="font-serif text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 dark:text-stone-50 leading-tight">
              {product.name}
            </h1>

            {/* Rating & Verified Salon Tag */}
            <div className="flex items-center gap-2 pt-1">
              <div className="flex items-center gap-1 text-amber-500">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                4.9
              </span>
              <span className="text-xs text-stone-400">·</span>
              <span className="text-xs text-stone-500 dark:text-zinc-400">
                128 salon verified reviews
              </span>
            </div>
          </div>

          {/* Pricing & Cashback Alert */}
          <div className="rounded-3xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800 p-4 sm:p-5 space-y-3">
            <div className="flex items-baseline gap-3">
              <span className="font-serif text-3xl sm:text-4xl font-extrabold text-stone-950 dark:text-stone-100">
                {inr(product.price)}
              </span>
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Inclusive of all taxes
              </span>
            </div>

            {/* Promotional Salon Cashback Box */}
            {product.cashback > 0 && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-[#FAF5EB] to-transparent dark:from-amber-950/40 dark:via-zinc-900 border border-amber-500/30 p-3 flex items-center gap-3 shadow-2xs">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-[#C9982E] to-[#F5D580] grid place-items-center shrink-0 text-stone-950 shadow-xs">
                  <Sparkles className="h-4 w-4 fill-stone-950 text-stone-950" />
                </div>
                <div className="text-xs text-stone-800 dark:text-stone-200 leading-snug">
                  <span className="font-extrabold text-[#9A6F1A] dark:text-[#E5B558]">
                    Earn ₹{product.cashback.toLocaleString("en-IN")} Cashback
                  </span>{" "}
                  instantly valid towards any ApplePai salon haircut, colour or treatment!
                </div>
              </div>
            )}
          </div>

          {/* In-Stock Indicator & Quantity Selector */}
          <div className="space-y-3 pt-1">
            {/* Live In-Stock Indicator */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                {isOutOfStock ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-800">
                    <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
                    Currently Out of Stock
                  </span>
                ) : maxStock <= 5 ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 text-xs font-bold border border-amber-200 dark:border-amber-800">
                    <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                    Only {maxStock} units left in stock — order soon
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    In Stock ({maxStock} units available)
                  </span>
                )}
              </div>

              <span className="text-stone-500 dark:text-zinc-400 font-medium text-[11px]">
                Product SKU: {product.id.slice(0, 8).toUpperCase()}
              </span>
            </div>

            {/* Quantity Controls */}
            {!isOutOfStock && (
              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                  Quantity:
                </span>
                <div className="inline-flex items-center gap-1 rounded-2xl bg-white dark:bg-zinc-900 border border-[#EAE4D9] dark:border-zinc-700 p-1 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(-1)}
                    disabled={quantity <= 1}
                    className="h-8 w-8 rounded-xl grid place-items-center text-stone-600 hover:text-stone-950 hover:bg-[#FAF8F5] dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 transition-all active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-10 text-center text-sm font-black text-stone-900 dark:text-stone-100">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(1)}
                    disabled={quantity >= maxStock}
                    className="h-8 w-8 rounded-xl grid place-items-center text-stone-600 hover:text-stone-950 hover:bg-[#FAF8F5] dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 transition-all active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ============================================================ */}
          {/* ACTION BUTTONS: Add to Bag AND Order Now                     */}
          {/* ============================================================ */}
          <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-2">
            {/* Add to Bag Button */}
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAddToBag}
              className="flex-1 min-h-[50px] px-6 py-3.5 rounded-2xl border-2 border-stone-900 bg-white hover:bg-stone-950 hover:text-white dark:border-white dark:bg-zinc-900 dark:hover:bg-white dark:hover:text-stone-950 text-stone-900 dark:text-white font-extrabold text-xs sm:text-sm shadow-2xs hover:shadow-md transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>Add to Bag</span>
            </button>

            {/* Order Now Button */}
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleOrderNow}
              className="flex-1 min-h-[50px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#F0C968] via-[#E2B755] to-[#D4A33B] text-stone-950 font-black text-xs sm:text-sm shadow-md hover:brightness-105 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Order Now</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </div>

          {/* Salon Trust Assurance Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-3 border-t border-[#EAE4D9] dark:border-zinc-800 text-[11px] text-stone-600 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>100% Genuine</span>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#C9982E] shrink-0" />
              <span>Free Salon Pickup</span>
            </div>
            <div className="flex items-center gap-2 col-span-2 sm:col-span-1">
              <RotateCcw className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Authentic Guarantee</span>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 3. PRODUCT DESCRIPTION & SPECIFICATIONS SECTION              */}
      {/* ============================================================ */}
      <section className="mt-12 sm:mt-16 pt-8 border-t border-[#EAE4D9] dark:border-zinc-800">
        <div className="max-w-4xl space-y-8">
          {/* Main Description */}
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Product Overview & Details
            </h2>
            <p className="mt-3 text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed">
              {product.description ||
                `Engineered for discerning clients seeking salon-level performance, ${product.name} delivers precision nourishment and transformative care. Infused with professional botanicals and advanced conditioning complexes to protect against heat, humidity, and chemical stress.`}
            </p>
          </div>

          {/* Key Benefits */}
          <div>
            <h3 className="font-serif text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
              Key Benefits & Features
            </h3>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">Salon Professional Grade</span>
                  <span className="text-stone-500 dark:text-zinc-400">Used and trusted by certified ApplePai senior stylists.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">Advanced Protection Formula</span>
                  <span className="text-stone-500 dark:text-zinc-400">Guards hair & skin barrier against environmental and heat damage.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">Immediate Visible Luster</span>
                  <span className="text-stone-500 dark:text-zinc-400">Restores silkiness, suppleness, and weightless mirror shine.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">Clean & Cruelty-Free</span>
                  <span className="text-stone-500 dark:text-zinc-400">Free from harsh sulfates, heavy parabens, and mineral oils.</span>
                </div>
              </div>
            </div>
          </div>

          {/* How to Use Guidance */}
          <div className="rounded-3xl bg-[#FAF8F5] dark:bg-zinc-900/60 border border-[#EAE4D9] dark:border-zinc-800 p-5 sm:p-6">
            <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#C9982E]" />
              <span>Recommended Application & Usage</span>
            </h3>
            <ol className="mt-3 list-decimal list-inside space-y-2 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              <li>Dispense a coin-sized amount into palms and warm gently between hands.</li>
              <li>Work smoothly through clean, damp lengths and ends, avoiding direct roots if preferred.</li>
              <li>Allow 2–3 minutes for bioactive botanicals to absorb deeply.</li>
              <li>Style as desired with blow-dry or air-dry for lasting bounce and shine.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 4. SIMILAR PRODUCTS HORIZONTAL SCROLLING CARDS               */}
      {/* ============================================================ */}
      <section className="mt-12 sm:mt-16 pt-8 border-t border-[#EAE4D9] dark:border-zinc-800">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Similar Products & Rituals
            </h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
              Handpicked professional pairings from our luxury store
            </p>
          </div>
          <Link
            to="/products"
            className="text-xs font-bold text-[#B38328] hover:underline shrink-0"
          >
            View All →
          </Link>
        </div>

        {/* Horizontal Scrolling Carousel */}
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 no-scrollbar scroll-smooth">
          {similarProducts.map((p) => (
            <div key={p.id} className="w-[170px] sm:w-[220px] shrink-0">
              <ProductCard p={p} variant="store" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default ProductDetailPage;
