import { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useStore } from "@/contexts/StoreContext";
import { ProductCard } from "../components/ProductCard";
import { 
  Search, 
  X, 
  SlidersHorizontal, 
  Check, 
  RotateCcw,
  Sparkles
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { toast } from "sonner";

const sorts = [
  "Available first", 
  "Price: low to high", 
  "Price: high to low", 
  "Name: A to Z"
] as const;

export function ProductsPage() {
  const { products: allStoreProducts, isProductsLoading } = useStore();

  // Only published products (non-draft) appear on the public store
  const products = useMemo(() => {
    return allStoreProducts.filter(p => p.status !== 'draft');
  }, [allStoreProducts]);

  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.get("search") || "";

  // Active Filter States
  const [sort, setSort] = useState<string>("Available first");
  const [cat, setCat] = useState("All");
  const [brand, setBrand] = useState("All");
  const [search, setSearch] = useState(initialSearch);

  // Filter Sheet Modal State
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [tempSort, setTempSort] = useState(sort);
  const [tempCat, setTempCat] = useState(cat);
  const [tempBrand, setTempBrand] = useState(brand);

  // Sync temp filters when opening sheet
  const openFilterSheet = () => {
    setTempSort(sort);
    setTempCat(cat);
    setTempBrand(brand);
    setIsFilterOpen(true);
  };

  useEffect(() => {
    const q = searchParams.get("search");
    if (q !== null) {
      setSearch(q);
    }
  }, [searchParams]);

  // Dynamic categories and brands extracted from active database products
  const cats = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return ["All", ...Array.from(set)];
  }, [products]);

  const brandList = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.brand?.trim()) set.add(p.brand.trim());
    });
    return ["All", ...Array.from(set)];
  }, [products]);

  // Filtered Product List
  const list = useMemo(() => {
    let l = products.filter((p) => {
      const matchCat = cat === "All" || (p.category || "").toLowerCase() === cat.toLowerCase();
      const matchBrand = brand === "All" || (p.brand || "").toLowerCase() === brand.toLowerCase();
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q));
      return matchCat && matchBrand && matchSearch;
    });

    if (sort === "Available first") {
      l = [...l].sort((a, b) => {
        const aAvailable = (a.stock > 0 && a.status === 'active') ? 1 : 0;
        const bAvailable = (b.stock > 0 && b.status === 'active') ? 1 : 0;
        return bAvailable - aAvailable;
      });
    } else if (sort === "Price: low to high") {
      l = [...l].sort((a, b) => a.price - b.price);
    } else if (sort === "Price: high to low") {
      l = [...l].sort((a, b) => b.price - a.price);
    } else if (sort === "Name: A to Z") {
      l = [...l].sort((a, b) => a.name.localeCompare(b.name));
    }
    return l;
  }, [products, sort, cat, brand, search]);

  // Preview Count inside the Bottom Sheet
  const previewCount = useMemo(() => {
    let l = products.filter((p) => {
      const matchCat = tempCat === "All" || (p.category || "").toLowerCase() === tempCat.toLowerCase();
      const matchBrand = tempBrand === "All" || (p.brand || "").toLowerCase() === tempBrand.toLowerCase();
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q));
      return matchCat && matchBrand && matchSearch;
    });
    return l.length;
  }, [products, tempSort, tempCat, tempBrand, search]);

  // Dynamic counts for each category / brand option
  const getOptionCount = (type: "category" | "brand", val: string) => {
    if (val === "All") return products.length;
    return products.filter((p) => ((p[type] || "")).toLowerCase() === val.toLowerCase()).length;
  };

  const clearSearch = () => {
    setSearch("");
    searchParams.delete("search");
    setSearchParams(searchParams);
  };

  const resetAllFilters = () => {
    setSort("Available first");
    setCat("All");
    setBrand("All");
    setTempSort("Available first");
    setTempCat("All");
    setTempBrand("All");
    clearSearch();
    toast.info("All filters have been reset");
  };

  const handleApplyFilters = () => {
    setSort(tempSort);
    setCat(tempCat);
    setBrand(tempBrand);
    setIsFilterOpen(false);
    toast.success("Filters applied", {
      description: `Showing ${previewCount} matching products.`
    });
  };

  const handleResetInSheet = () => {
    setTempSort("Available first");
    setTempCat("All");
    setTempBrand("All");
  };

  // Active filters count indicator
  const activeFiltersCount = 
    (sort !== "Available first" ? 1 : 0) +
    (cat !== "All" ? 1 : 0) +
    (brand !== "All" ? 1 : 0);

  return (
    <main className="container-x py-3 sm:py-5 pb-6 sm:pb-8 text-stone-900 font-sans">
      {/* 1. Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-2.5 border-b border-[#EAE4D9]/70">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
            Store
          </h1>
          <p className="text-[11px] sm:text-xs text-stone-500 font-medium mt-0.5">
            {isProductsLoading ? "Loading products…" : `${products.length} products · ${Math.max(0, brandList.length - 1)} brands`}
          </p>
        </div>

        {/* Search Bar + Sort & Filter Trigger */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Keyword Search */}
          <div className="relative flex-1 sm:w-64">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-stone-400" />
            <input
              type="text"
              placeholder="Search products or brands..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-[#E8E2D5] bg-white text-stone-900 placeholder:text-stone-400 shadow-2xs focus:outline-hidden focus:ring-1 focus:ring-[#B38328]"
            />
            {search && (
              <button 
                onClick={clearSearch} 
                className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600"
                aria-label="Clear search text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Compact Sort & Filter Button */}
          <button
            onClick={openFilterSheet}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-2xs shrink-0 active:scale-95 ${
              activeFiltersCount > 0
                ? "bg-[#FAF5EB] border border-[#B38328] text-[#9A6F1A]"
                : "bg-white border border-[#E8E2D5] text-stone-800 hover:bg-[#FAF8F5]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#B38328]" />
            <span>Sort & Filter</span>
            {activeFiltersCount > 0 && (
              <span className="grid h-4 w-4 place-items-center rounded-full bg-[#B38328] text-white text-[10px] font-bold">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Active Filter Chips Summary */}
      {(activeFiltersCount > 0 || search) && (
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          {search && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF5EB] border border-[#E8E2D5] text-xs font-semibold text-stone-800">
              <span>"{search}"</span>
              <button onClick={clearSearch} aria-label="Clear keyword filter">
                <X className="h-3 w-3 text-stone-500 hover:text-stone-900" />
              </button>
            </span>
          )}

          {sort !== "Available first" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF5EB] border border-[#E8E2D5] text-xs font-semibold text-stone-800">
              <span>Sort: {sort}</span>
              <button onClick={() => setSort("Available first")} aria-label="Clear sort">
                <X className="h-3 w-3 text-stone-500 hover:text-stone-900" />
              </button>
            </span>
          )}

          {cat !== "All" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF5EB] border border-[#E8E2D5] text-xs font-semibold text-stone-800">
              <span>Category: {cat}</span>
              <button onClick={() => setCat("All")} aria-label="Clear category filter">
                <X className="h-3 w-3 text-stone-500 hover:text-stone-900" />
              </button>
            </span>
          )}

          {brand !== "All" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF5EB] border border-[#E8E2D5] text-xs font-semibold text-stone-800">
              <span>Brand: {brand}</span>
              <button onClick={() => setBrand("All")} aria-label="Clear brand filter">
                <X className="h-3 w-3 text-stone-500 hover:text-stone-900" />
              </button>
            </span>
          )}

          <button
            onClick={resetAllFilters}
            className="text-xs text-[#B38328] font-bold hover:underline ml-1"
          >
            Clear all
          </button>
        </div>
      )}

      {/* 3. Product Count and Delivery Information */}
      <div className="mt-2.5 mb-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
        <span className="font-semibold text-stone-800">
          <b>{list.length}</b> product{list.length === 1 ? "" : "s"}
        </span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-xs font-bold text-emerald-800 border border-emerald-200 shadow-2xs">
          Pickup at ApplePai salon
        </span>
      </div>

      {/* 4. Product Grid */}
      {isProductsLoading && products.length === 0 ? (
        <div role="status" aria-label="Loading salon products" className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="overflow-hidden rounded-2xl border border-[#EAE4D9] bg-white">
              <div className="aspect-square bg-stone-200 animate-pulse" />
              <div className="space-y-2 p-3">
                <div className="h-3.5 w-3/4 rounded bg-stone-200 animate-pulse" />
                <div className="h-3 w-1/3 rounded bg-stone-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-[#DACFBD] rounded-2xl bg-white/60 p-6">
          <Search className="h-10 w-10 mx-auto text-stone-400 mb-3" />
          <h3 className="font-serif font-bold text-lg text-stone-900">No products found</h3>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            We couldn't find any products matching your active filters. Try resetting filters or searching for another keyword.
          </p>
          <button
            onClick={resetAllFilters}
            className="mt-4 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold shadow-sm hover:bg-stone-800 transition-colors"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4 items-stretch">
          {list.map((p) => (
            <ProductCard key={p.id} p={p} variant="store" />
          ))}
        </div>
      )}

      {/* 5. Mobile & Desktop Sort & Filter Bottom Sheet Modal */}
      <Sheet open={isFilterOpen} onOpenChange={setIsFilterOpen}>
        <SheetContent 
          side="bottom" 
          className="rounded-t-[28px] max-h-[85vh] p-0 flex flex-col bg-white border-t border-[#EAE4D9] shadow-2xl"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-[#EAE4D9]/80 flex items-center justify-between">
            <div>
              <SheetTitle className="font-serif text-lg font-bold text-stone-900">
                Sort & Filter
              </SheetTitle>
              <SheetDescription className="text-xs text-stone-500 mt-0.5">
                Refine products by sorting, category, and brand
              </SheetDescription>
            </div>
            <button
              onClick={handleResetInSheet}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#B38328] hover:text-[#9A6F1A] transition-colors mr-6"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Scrollable Filters Content */}
          <div className="overflow-y-auto px-5 py-4 space-y-6 flex-1 text-sm scrollbar-none">
            {/* Sort Options */}
            <div>
              <h3 className="font-bold text-stone-900 text-xs uppercase tracking-wider mb-2.5">
                Sort By
              </h3>
              <div className="flex flex-wrap gap-2">
                {sorts.map((s) => {
                  const isSelected = tempSort === s;
                  return (
                    <button
                      key={s}
                      onClick={() => setTempSort(s)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                        isSelected
                          ? "bg-[#FAF5EB] border-[#B38328] text-[#9A6F1A] shadow-xs"
                          : "bg-white border-[#E8E2D5] text-stone-700 hover:bg-[#FAF8F5]"
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Options */}
            <div>
              <h3 className="font-bold text-stone-900 text-xs uppercase tracking-wider mb-2.5">
                Category
              </h3>
              <div className="flex flex-wrap gap-2">
                {cats.map((c) => {
                  const isSelected = tempCat === c;
                  const count = getOptionCount("category", c);
                  return (
                    <button
                      key={c}
                      onClick={() => setTempCat(c)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                        isSelected
                          ? "bg-[#FAF5EB] border-[#B38328] text-[#9A6F1A] shadow-xs"
                          : "bg-white border-[#E8E2D5] text-stone-700 hover:bg-[#FAF8F5]"
                      }`}
                    >
                      <span>{c}</span>
                      <span className="text-[10px] opacity-60">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brand Options */}
            <div>
              <h3 className="font-bold text-stone-900 text-xs uppercase tracking-wider mb-2.5">
                Brand
              </h3>
              <div className="flex flex-wrap gap-2">
                {brandList.map((b) => {
                  const isSelected = tempBrand === b;
                  const count = getOptionCount("brand", b);
                  return (
                    <button
                      key={b}
                      onClick={() => setTempBrand(b)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                        isSelected
                          ? "bg-[#FAF5EB] border-[#B38328] text-[#9A6F1A] shadow-xs"
                          : "bg-white border-[#E8E2D5] text-stone-700 hover:bg-[#FAF8F5]"
                      }`}
                    >
                      <span>{b}</span>
                      <span className="text-[10px] opacity-60">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sticky Footer Action Buttons */}
          <div className="p-4 border-t border-[#EAE4D9] bg-[#FAF8F5] flex items-center gap-3">
            <button
              onClick={handleResetInSheet}
              className="px-4 py-2.5 rounded-xl border border-stone-300 text-stone-700 font-bold text-xs hover:bg-white transition-all active:scale-95"
            >
              Reset All
            </button>
            <button
              onClick={handleApplyFilters}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#C9982E] to-[#E5B558] text-stone-950 font-black text-xs sm:text-sm hover:opacity-95 shadow-md active:scale-95 transition-all text-center"
            >
              Apply Filters ({previewCount} Products)
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </main>
  );
}

export default ProductsPage;
