import { useState, useEffect } from "react";
import { useLocation, Link } from "react-router-dom";
import { inr } from "../data";
import { toast } from "sonner";
import { useCart } from "@/contexts/CartContext";
import { Heart, ShoppingBag } from "lucide-react";
import { optimizedSalonImageUrl } from "@/services/cloudinaryUrl";

export interface ProductDisplayItem {
  id: string;
  name: string;
  brand?: string;
  category?: string;
  tags?: string;
  description?: string;
  price: number;
  stock?: number;
  image?: string;
  status?: 'active' | 'out_of_stock' | 'draft';
  cashback?: number;
}

export function getLikedProductStorageKey(): string {
  try {
    const phone = localStorage.getItem('enrich_customer_phone');
    if (phone) return `applepai_liked_products_${phone.replace(/\D/g, '').slice(-10)}`;
  } catch {
    // ignore
  }
  return 'applepai_liked_products_guest';
}

export function ProductCard({ 
  p, 
  badge,
  variant 
}: { 
  p: ProductDisplayItem; 
  badge?: boolean;
  variant?: "store" | "default" | "compact";
}) {
  const location = useLocation();
  const { addToCart } = useCart();
  const isCompact = variant === "compact";
  const isStore = variant === "store" || location.pathname === "/products" || location.pathname === "/shop";
  const isOutOfStock = (p.stock !== undefined && p.stock <= 0) || p.status === 'out_of_stock';
  const cashback = p.cashback !== undefined ? p.cashback : (p.price > 3000 ? 3000 : p.price);

  const [imgSrc, setImgSrc] = useState<string>(() => p.image?.trim() || '');

  useEffect(() => {
    setImgSrc(p.image?.trim() || '');
  }, [p.image]);

  const handleImageError = () => {
    setImgSrc('');
  };

  const [isLiked, setIsLiked] = useState<boolean>(() => {
    try {
      const key = getLikedProductStorageKey();
      const saved = localStorage.getItem(key);
      if (saved) {
        const list = JSON.parse(saved);
        return Array.isArray(list) && list.includes(p.id);
      }
    } catch {
      return false;
    }
    return false;
  });

  useEffect(() => {
    const syncLike = () => {
      try {
        const key = getLikedProductStorageKey();
        const saved = localStorage.getItem(key);
        if (saved) {
          const list = JSON.parse(saved);
          if (Array.isArray(list)) {
            setIsLiked(list.includes(p.id));
            return;
          }
        }
      } catch {
        // fallback
      }
      setIsLiked(false);
    };

    window.addEventListener("applepai_liked_updated", syncLike);
    window.addEventListener("saloniq_customer_auth", syncLike);
    window.addEventListener("saloniq_customer_signed_out", syncLike);
    return () => {
      window.removeEventListener("applepai_liked_updated", syncLike);
      window.removeEventListener("saloniq_customer_auth", syncLike);
      window.removeEventListener("saloniq_customer_signed_out", syncLike);
    };
  }, [p.id]);

  const handleToggleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const key = getLikedProductStorageKey();
      const saved = localStorage.getItem(key);
      let list: string[] = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(list)) list = [];

      if (isLiked) {
        list = list.filter((id) => id !== p.id);
        setIsLiked(false);
        toast.info("Removed from your wishlist");
      } else {
        list.push(p.id);
        setIsLiked(true);
        toast.success("Added to your wishlist!", {
          description: `${p.name} saved in your favorites.`,
        });
      }
      localStorage.setItem(key, JSON.stringify(list));
      window.dispatchEvent(new Event("applepai_liked_updated"));
    } catch {
      setIsLiked(!isLiked);
    }
  };

  const handleAdd = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isOutOfStock) {
      toast.error(`"${p.name}" is currently out of stock.`);
      return;
    }

    addToCart({
      id: p.id,
      name: p.name,
      price: p.price,
      image: imgSrc,
      brand: p.brand,
      category: p.category,
      stock: p.stock,
      cashback: cashback,
    });
  };

  // Ultra-compact Product Card for 2x2 grid on HomePage
  if (isCompact) {
    return (
      <article className="flex min-h-0 flex-col justify-between overflow-hidden rounded-xl sm:rounded-2xl border border-[#EDE7DC] bg-white p-2 sm:p-2.5 shadow-2xs hover:shadow-md transition-all duration-200 group h-full">
        <Link to={`/products/${p.id}`} className="block min-h-0 group/link">
          {/* Product Image Container: aspect-square on mobile for large, clear display */}
          <div className="relative aspect-square w-full overflow-hidden rounded-lg sm:rounded-xl bg-[#F6F8FA] border border-[#EBEFF4] flex items-center justify-center lg:h-[100px] lg:aspect-auto xl:h-[110px] 2xl:h-[118px]">
            {/* Top Right: Like / Wishlist Button */}
            <button
              type="button"
              onClick={handleToggleLike}
              aria-label={isLiked ? "Remove from wishlist" : "Add to wishlist"}
              className="absolute top-1.5 right-1.5 z-20 grid h-6 w-6 place-items-center rounded-full bg-white/95 backdrop-blur-xs border border-stone-200 shadow-2xs hover:scale-110 active:scale-90 transition-all cursor-pointer"
            >
              <Heart
                className={`h-3 w-3 transition-colors ${
                  isLiked 
                    ? "fill-rose-500 text-rose-500 scale-110" 
                    : "text-stone-500 hover:text-rose-500"
                }`}
              />
            </button>

            {imgSrc ? <img
              src={optimizedSalonImageUrl(imgSrc, 480)}
              alt={p.name} 
              loading="lazy" 
              onError={handleImageError}
              className={`h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105 ${
                isOutOfStock ? "grayscale-50 opacity-70" : ""
              }`} 
            /> : <ShoppingBag aria-label="No product photo" className="h-10 w-10 text-stone-300" />}
          </div>

          {/* Product Name */}
          <h3 
            title={p.name}
            className="mt-1.5 line-clamp-1 text-xs sm:text-[13px] font-bold text-stone-900 group-hover/link:text-[#B38328] transition-colors leading-tight"
          >
            {p.name}
          </h3>
        </Link>

        {/* Bottom Action Row: Price & Add to Cart Button Inline */}
        <div className="mt-2 pt-1.5 border-t border-stone-100 flex items-center justify-between gap-1">
          <span className="text-xs sm:text-sm font-extrabold text-stone-950">
            {inr(p.price)}
          </span>

          {isOutOfStock ? (
            <span className="text-[10px] text-stone-400 font-semibold">Out of Stock</span>
          ) : (
            <button 
              onClick={handleAdd}
              className="px-2.5 sm:px-3 py-1 rounded-full border border-stone-900 bg-white text-stone-900 font-bold text-[10px] sm:text-xs hover:bg-stone-950 hover:text-white transition-all active:scale-95 shadow-2xs flex items-center justify-center shrink-0 cursor-pointer"
            >
              + Add
            </button>
          )}
        </div>
      </article>
    );
  }

  // Minimal, compact Product Card specifically for Public Store page
  if (isStore) {
    return (
      <article className="flex flex-col justify-between rounded-xl sm:rounded-2xl border border-[#EDE7DC] bg-white p-2 sm:p-2.5 shadow-2xs hover:shadow-md transition-all duration-200 group h-full">
        <Link to={`/products/${p.id}`} className="block flex-1 group/link">
          {/* Product Image Container */}
          <div className="relative aspect-square w-full overflow-hidden rounded-lg sm:rounded-xl bg-[#F6F8FA] border border-[#EBEFF4] flex items-center justify-center">
            {/* Top Right: Like / Wishlist Button */}
            <button
              type="button"
              onClick={handleToggleLike}
              aria-label={isLiked ? "Remove from wishlist" : "Add to wishlist"}
              className="absolute top-1.5 right-1.5 z-20 grid h-7 w-7 place-items-center rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xs border border-stone-200 dark:border-zinc-700 shadow-2xs hover:scale-110 active:scale-90 transition-all cursor-pointer"
            >
              <Heart
                className={`h-3.5 w-3.5 transition-colors ${
                  isLiked 
                    ? "fill-rose-500 text-rose-500 scale-110" 
                    : "text-stone-500 hover:text-rose-500"
                }`}
              />
            </button>

            {imgSrc ? <img
              src={optimizedSalonImageUrl(imgSrc, 480)}
              alt={p.name} 
              loading="lazy" 
              onError={handleImageError}
              className={`h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105 ${
                isOutOfStock ? "grayscale-50 opacity-70" : ""
              }`} 
            /> : <ShoppingBag aria-label="No product photo" className="h-10 w-10 text-stone-300" />}
          </div>

          {/* 1. Product Name (Up to 2 lines with proper truncation, fixed height for row alignment) */}
          <h3 
            title={p.name}
            className="mt-2 line-clamp-2 text-xs sm:text-[13px] font-bold text-stone-900 group-hover/link:text-[#B38328] transition-colors leading-snug min-h-[2rem] sm:min-h-[2.1rem]"
          >
            {p.name}
          </h3>

          {/* 2. Product Price */}
          <div className="mt-1 text-xs sm:text-sm font-extrabold text-stone-950">
            {inr(p.price)}
          </div>
        </Link>

        {/* 3. Add to Cart Button */}
        {isOutOfStock ? (
          <button 
            disabled
            aria-disabled="true"
            className="mt-2 w-full h-7 sm:h-8 rounded-full border border-stone-200 bg-stone-100 text-stone-400 font-bold text-[11px] sm:text-xs cursor-not-allowed shadow-none flex items-center justify-center shrink-0"
          >
            Out of Stock
          </button>
        ) : (
          <button 
            onClick={handleAdd}
            className="mt-2 w-full h-7 sm:h-8 rounded-full border border-stone-900 bg-white text-stone-900 font-bold text-[11px] sm:text-xs hover:bg-stone-950 hover:text-white transition-all active:scale-[0.98] shadow-2xs flex items-center justify-center shrink-0"
          >
            Add to Cart
          </button>
        )}
      </article>
    );
  }

  return (
    <article className="flex flex-col justify-between rounded-xl sm:rounded-2xl border border-[#EDE7DC] bg-white p-2 sm:p-2.5 shadow-2xs hover:shadow-md transition-all duration-200 group h-full">
      <Link to={`/products/${p.id}`} className="block flex-1 group/link">
        {/* Product Image Container */}
        <div className="relative aspect-square w-full overflow-hidden rounded-lg sm:rounded-xl bg-[#F6F8FA] border border-[#EBEFF4] flex items-center justify-center">
          {/* Top Right: Like / Wishlist Button */}
          <button
            type="button"
            onClick={handleToggleLike}
            aria-label={isLiked ? "Remove from wishlist" : "Add to wishlist"}
            className="absolute top-1.5 right-1.5 z-20 grid h-7 w-7 place-items-center rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xs border border-stone-200 dark:border-zinc-700 shadow-2xs hover:scale-110 active:scale-90 transition-all cursor-pointer"
          >
            <Heart
              className={`h-3.5 w-3.5 transition-colors ${
                isLiked 
                  ? "fill-rose-500 text-rose-500 scale-110" 
                  : "text-stone-500 hover:text-rose-500"
              }`}
            />
          </button>

          {isOutOfStock ? (
            <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-rose-600/90 text-white backdrop-blur-xs px-2 py-0.5 text-[9px] font-bold shadow-xs">
              Out of stock
            </span>
          ) : badge ? (
            <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-white/95 backdrop-blur-xs px-1.5 py-0.5 text-[9px] font-bold text-stone-800 shadow-xs border border-stone-200">
              Bestseller
            </span>
          ) : null}

          {/* Low stock alert badge */}
          {!isOutOfStock && p.stock !== undefined && p.stock > 0 && p.stock <= 3 && (
            <span className="absolute left-1.5 bottom-1.5 z-10 rounded-full bg-amber-500/95 text-white backdrop-blur-xs px-1.5 py-0.5 text-[8.5px] font-bold shadow-xs">
              Only {p.stock} left
            </span>
          )}

          {imgSrc ? <img
            src={optimizedSalonImageUrl(imgSrc, 480)}
            alt={p.name} 
            loading="lazy" 
            onError={handleImageError}
            className={`h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105 ${
              isOutOfStock ? "grayscale-50 opacity-70" : ""
            }`} 
          /> : <ShoppingBag aria-label="No product photo" className="h-10 w-10 text-stone-300" />}
        </div>

        {/* Brand */}
        <div className="mt-1.5 text-[10px] sm:text-[11px] font-semibold text-stone-400 tracking-wider uppercase truncate">
          {p.brand || "ApplePai Luxury"}
        </div>

        {/* Product Name (max 2 lines with ellipsis, consistent height) */}
        <h3 
          title={p.name}
          className="mt-0.5 line-clamp-2 text-xs sm:text-[13px] font-bold text-stone-900 group-hover/link:text-[#B38328] transition-colors leading-snug min-h-[2rem] sm:min-h-[2.1rem]"
        >
          {p.name}
        </h3>

        {/* Short tags/description (max 1 line with ellipsis) */}
        {(p.description || p.tags) && (
          <p className="mt-0.5 line-clamp-1 text-[10px] sm:text-[11px] text-stone-400 leading-tight">
            {p.description || p.tags}
          </p>
        )}

        {/* Price */}
        <div className="mt-1 text-xs sm:text-sm font-black text-stone-950 flex items-center justify-between">
          <span>{inr(p.price)}</span>
          {p.stock !== undefined && (
            <span className={`text-[10px] font-semibold ${isOutOfStock ? "text-rose-600" : "text-emerald-700"}`}>
              {isOutOfStock ? "Sold out" : `${p.stock} in stock`}
            </span>
          )}
        </div>

        {/* Compact Cashback Promotional Box */}
        <div className="mt-1 rounded-md sm:rounded-lg bg-[#E7F7ED] border border-[#D1F2DD] px-1.5 sm:px-2 py-0.5 sm:py-1 text-[9.5px] sm:text-[10.5px] text-[#1E7E34] leading-tight">
          <div className="truncate font-medium">
            Get up to <b className="font-bold">₹{cashback.toLocaleString("en-IN")}</b> cashback
          </div>
          <div className="text-[8.5px] sm:text-[9.5px] text-emerald-800/80 mt-0.5 truncate leading-none">
            Off any ApplePai salon bill
          </div>
        </div>
      </Link>

      {/* Action Button: Add or Out of Stock */}
      {isOutOfStock ? (
        <button 
          disabled
          aria-disabled="true"
          className="mt-2 w-full h-7 sm:h-8 rounded-full border border-stone-200 bg-stone-100 text-stone-400 font-bold text-[11px] sm:text-xs cursor-not-allowed shadow-none flex items-center justify-center shrink-0"
        >
          Out of Stock
        </button>
      ) : (
        <button 
          onClick={handleAdd}
          className="mt-2 w-full h-7 sm:h-8 rounded-full border border-stone-800 text-stone-900 font-bold text-[11px] sm:text-xs hover:bg-stone-950 hover:text-white transition-all active:scale-95 shadow-2xs flex items-center justify-center shrink-0"
        >
          Add
        </button>
      )}
    </article>
  );
}

export default ProductCard;
