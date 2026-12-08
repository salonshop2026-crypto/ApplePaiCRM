import { useState, useMemo, useEffect, useRef, type MouseEvent } from "react";
import { Link, useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { 
  Plus, 
  Check, 
  Clock, 
  ChevronRight, 
  Crown, 
  Flame, 
  Sparkles, 
  Smile, 
  Search,
  Calendar,
  Scissors
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useServices, SalonService, serviceImageForGender } from "@/contexts/ServicesContext";
import { useCustomerAuth } from "@/contexts/CustomerAuthContext";
import { CustomerAuthModal } from "@/public-ui/components/CustomerAuthModal";
import { optimizedSalonImageUrl } from "@/services/cloudinaryUrl";

export interface ServiceCardItem {
  id: string;
  name: string;
  price: number;
  priceMax?: number;
  priceType?: 'fixed' | 'range' | 'starting' | 'tiered';
  priceNotes?: string;
  duration: string;
  img: string;
  badge?: "Popular" | "Trending" | "Essential" | "Relax" | string;
  description?: string;
  category?: string;
}

export interface ServiceCategorySection {
  id: string;
  name: string;
  items: ServiceCardItem[];
}

export function ServicesPage() {
  const { services, isLoading, catalogError } = useServices();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const customerAuth = useCustomerAuth();
  const [isBookingAuthOpen, setIsBookingAuthOpen] = useState(false);

  const routeState=location.state as {selectedServiceId?:string;serviceName?:string;gender?:'Men'|'Women'} | null;
  const selectedParam = searchParams.get("selected") || routeState?.selectedServiceId || "";
  const nameParam = searchParams.get("serviceName") || routeState?.serviceName || "";
  const genderParam = (searchParams.get("gender") || routeState?.gender || "") as "Men" | "Women" | "";

  const [gender, setGender] = useState<"Men" | "Women">(() => {
    if (genderParam === "Women" || genderParam === "Men") {
      return genderParam;
    }
    return "Men";
  });

  // Keep gender state synchronized if URL navigation changes genderParam
  useEffect(() => {
    if (genderParam === "Women" || genderParam === "Men") {
      setGender(genderParam);
    }
  }, [genderParam]);

  const [selectedServices, setSelectedServices] = useState<ServiceCardItem[]>(() => {
    try {
      const stored = sessionStorage.getItem('saloniq_public_booking_services_cache');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [viewAllSection, setViewAllSection] = useState<ServiceCategorySection | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const lastAutoSelectedParamRef = useRef<string | null>(null);

  // Display only the saved service catalog.
  const sourceServices = useMemo(() => {
    return services;
  }, [services]);

  // Helper: Map SalonService to ServiceCardItem
  const mapToCardItem = (s: SalonService): ServiceCardItem => ({
    id: s.id,
    name: s.name,
    price: s.price,
    priceMax: s.priceMax,
    priceType: s.priceType,
    priceNotes: s.priceNotes,
    duration: `${s.duration} min`,
    img: serviceImageForGender(s, gender),
    badge: s.badge as ServiceCardItem["badge"],
    description: s.description,
    category: s.category,
  });

  // Always keep sessionStorage in sync whenever selected services change
  useEffect(() => {
    const ids = selectedServices.map((s) => s.id);
    sessionStorage.setItem('saloniq_public_booking_service_ids', JSON.stringify(ids));
    sessionStorage.setItem('saloniq_public_booking_services_cache', JSON.stringify(selectedServices));
  }, [selectedServices]);

  // Restore selected services from sessionStorage IDs if cache was empty on initial mount
  const hasHydratedRef = useRef(false);
  useEffect(() => {
    if (services.length === 0) return;
    try {
      const rawStoredIds = sessionStorage.getItem('saloniq_public_booking_service_ids');
      if (rawStoredIds && selectedServices.length === 0 && !hasHydratedRef.current) {
        hasHydratedRef.current = true;
        const ids: string[] = JSON.parse(rawStoredIds);
        if (Array.isArray(ids) && ids.length > 0) {
          const matched = services
            .filter((s) => s.isActive !== false && ids.includes(s.id))
            .map(mapToCardItem);
          if (matched.length > 0) {
            setSelectedServices(matched);
          }
        }
      }
    } catch {
      // ignore
    }
  }, [services, selectedServices.length]);

  // Handle ?selected=<id_or_slug> URL query param from Home page service cards
  const handledParamRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedParam || services.length === 0) return;
    if (handledParamRef.current === selectedParam) return;

    // 1. Exact ID match (database numeric ID or string ID)
    let found = services.find(
      (s) => s.isActive !== false && (s.id === selectedParam || String(s.id) === String(selectedParam))
    );

    // 2. If not found by exact ID, try slug / category heuristic for fallback cards
    if (!found) {
      const paramLower = selectedParam.toLowerCase();
      if (paramLower === 'm-cut') {
        found = services.find(
          (s) => s.isActive !== false && (s.name.includes('Dry hair Cut') || s.name.includes('Hair Cut')) && s.genderApplicable === 'Men'
        );
      } else if (paramLower === 'm-beard') {
        found = services.find((s) => s.isActive !== false && s.category === 'Beard & Shave');
      } else if (paramLower === 'm-facial') {
        found = services.find(
          (s) => s.isActive !== false && (s.category === 'Skin & Facial' || s.name.includes('Facial') || s.name.includes('D-TAN'))
        );
      } else if (paramLower === 'm-spa') {
        found = services.find((s) => s.isActive !== false && (s.category === 'Hair Spa' || s.category === 'Head Massage'));
      } else if (paramLower === 'w-colour') {
        found = services.find((s) => s.isActive !== false && s.category === 'Colour');
      } else if (paramLower === 'w-cut') {
        found = services.find(
          (s) => s.isActive !== false && (s.name.includes('Female') || s.category === 'Hair Cut') && s.genderApplicable === 'Women'
        );
      } else if (paramLower === 'w-facial') {
        found = services.find((s) => s.isActive !== false && (s.category === 'Skin & Facial' || s.name.includes('Facial')));
      } else if (paramLower === 'w-massage') {
        found = services.find((s) => s.isActive !== false && (s.category === 'Head Massage' || s.category === 'Hair Spa'));
      } else {
        found = services.find((s) => s.isActive !== false && s.name.toLowerCase().includes(paramLower));
      }
    }

    if (found) {
      handledParamRef.current = selectedParam;
      const cardItem = mapToCardItem(found);

      // Auto-switch gender tab if service specifies gender
      if (found.genderApplicable === 'Women') {
        setGender('Women');
      } else if (found.genderApplicable === 'Men') {
        setGender('Men');
      }

      // Add to selectedServices if not already selected
      setSelectedServices((prev) => {
        if (prev.some((s) => s.id === cardItem.id)) return prev;
        toast.success(`Selected ${cardItem.name} (₹${cardItem.price.toLocaleString("en-IN")})`);
        return [...prev, cardItem];
      });
    }
  }, [selectedParam, services]);

  // Build dynamic category sections from active services and gender selection
  const currentSections = useMemo<ServiceCategorySection[]>(() => {
    // 1. Only show active services
    const activeServices = sourceServices.filter((s) => s.isActive !== false);

    // 2. Filter by gender applicability
    const genderServices = activeServices.filter((s) => s.genderApplicable === gender);

    // 3. Sort by display order
    const sortedServices = [...genderServices].sort((a, b) => {
      const orderA = a.displayOrder ?? 0;
      const orderB = b.displayOrder ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name);
    });

    const sections: ServiceCategorySection[] = [];

    // 4. Featured Section
    const featuredItems = sortedServices
      .filter((s) => s.isFeatured)
      .map(mapToCardItem);

    if (featuredItems.length > 0) {
      sections.push({
        id: "featured",
        name: "Featured",
        items: featuredItems,
      });
    }

    // 5. Group remaining by category (aligned strictly with Tanmay Surse Hair.pdf)
    const categoryOrder = gender === "Men"
      ? [
          "Hair Cut",
          "Beard & Shave",
          "Hair Wash",
          "Head Massage",
          "Colour",
          "Hair Spa",
          "Hair Treatment",
          "Hair Textures",
          "Bleach",
          "Skin & Facial",
        ]
      : [
          "Hair Cut",
          "Hair Wash",
          "Hair Styling",
          "Colour",
          "Hair Spa",
          "Head Massage",
          "Hair Textures",
          "Hair Treatment",
          "Skin & Facial",
          "Bleach",
          "Beard & Shave",
        ];

    // Find all distinct categories present in this gender's services
    const presentCategories = Array.from(new Set(sortedServices.map((s) => s.category || "Other")));

    // Sort categories with common ones first, then alphabetical
    presentCategories.sort((a, b) => {
      const idxA = categoryOrder.indexOf(a);
      const idxB = categoryOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    presentCategories.forEach((cat) => {
      const catItems = sortedServices
        .filter((s) => (s.category || "Other") === cat)
        .map(mapToCardItem);

      if (catItems.length > 0) {
        sections.push({
          id: cat.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          name: cat,
          items: catItems,
        });
      }
    });

    return sections;
  }, [sourceServices, gender]);

  const toggleSelect = (item: ServiceCardItem) => {
    const isSelected = selectedServices.some((s) => s.id === item.id);
    if (isSelected) {
      setSelectedServices((prev) => prev.filter((s) => s.id !== item.id));
      toast.info(`Removed ${item.name}`);
    } else {
      setSelectedServices((prev) => [...prev, item]);
      toast.success(`Added ${item.name} (₹${item.price.toLocaleString("en-IN")})`);
    }
  };

  const isSelected = (id: string) => selectedServices.some((s) => s.id === id);

  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);

  const preparePublicBooking = () => {
    const payload = selectedServices.map(({ id }) => id);
    sessionStorage.setItem('saloniq_public_booking_service_ids', JSON.stringify(payload));
  };

  const handleBookingRequest = (event: MouseEvent<HTMLAnchorElement>) => {
    preparePublicBooking();
    if (customerAuth.isLoading) {
      event.preventDefault();
      toast.info('Checking your customer account…');
      return;
    }
    if (!customerAuth.isCustomer) {
      event.preventDefault();
      setIsBookingAuthOpen(true);
    }
  };

  // Auto-selection when routed from Home tab 4 small service cards
  useEffect(() => {
    if (!selectedParam && !nameParam) {
      return;
    }

    const navKey = `${selectedParam}-${nameParam}-${genderParam}`;
    if (lastAutoSelectedParamRef.current === navKey) {
      return;
    }

    // Collect all candidate items across currentSections
    const candidateMap = new Map<string, ServiceCardItem>();
    currentSections.forEach((sec) => {
      sec.items.forEach((it) => {
        if (!candidateMap.has(it.id)) {
          candidateMap.set(it.id, it);
        }
      });
    });

    // Fallback: Also index all active sourceServices
    sourceServices.forEach((s) => {
      if (!candidateMap.has(s.id)) {
        candidateMap.set(s.id, {
          id: s.id,
          name: s.name,
          price: s.price,
          priceMax: s.priceMax,
          priceType: s.priceType,
          priceNotes: s.priceNotes,
          duration: `${s.duration} min`,
          img: serviceImageForGender(s, gender),
          badge: s.badge as ServiceCardItem["badge"],
          description: s.description,
          category: s.category,
        });
      }
    });

    const candidates = Array.from(candidateMap.values());
    if (candidates.length === 0) return;

    const cleanId = (selectedParam || "").trim().toLowerCase();
    const cleanName = (nameParam || "").trim().toLowerCase();

    // 1. Exact ID Match
    let matched = candidates.find((c) => c.id.toLowerCase() === cleanId);

    // 2. Exact Name Match (case-insensitive)
    if (!matched && cleanName) {
      matched = candidates.find((c) => c.name.trim().toLowerCase() === cleanName);
    }

    // 3. Known ID and Keyword Mapping
    if (!matched) {
      // Haircut
      if (
        cleanId === "srv-haircut-men-dry" ||
        cleanId === "m-cut" ||
        cleanName.includes("haircut") ||
        cleanName.includes("hair cut")
      ) {
        matched = candidates.find(
          (c) =>
            c.id === "srv-haircut-men-dry" ||
            c.id === "srv-styling-ironing" ||
            c.name.toLowerCase().includes("hair cut") ||
            c.name.toLowerCase().includes("haircut")
        );
      }
      // Beard
      else if (
        cleanId === "srv-shave-beardshape" ||
        cleanId === "m-beard" ||
        cleanName.includes("beard") ||
        cleanName.includes("shave")
      ) {
        matched = candidates.find(
          (c) =>
            c.id === "srv-shave-beardshape" ||
            c.id === "srv-shave-regular" ||
            c.category === "Beard & Shave" ||
            c.name.toLowerCase().includes("beard")
        );
      }
      // Detan / Facial
      else if (
        cleanId === "srv-cleanup-dtan" ||
        cleanId === "m-facial" ||
        cleanId === "srv-skin-facial" ||
        cleanId === "w-facial" ||
        cleanName.includes("detan") ||
        cleanName.includes("d-tan") ||
        cleanName.includes("facial")
      ) {
        matched = candidates.find(
          (c) =>
            (gender === "Men" ? c.id === "srv-cleanup-dtan" : c.id === "srv-skin-facial") ||
            c.id === "srv-cleanup-dtan" ||
            c.id === "srv-skin-facial" ||
            c.name.toLowerCase().includes("d-tan") ||
            c.name.toLowerCase().includes("facial")
        );
      }
      // Head Massage / Spa
      else if (
        cleanId === "srv-massage-regular-oil" ||
        cleanId === "m-spa" ||
        cleanId === "w-massage" ||
        cleanName.includes("head massage") ||
        cleanName.includes("massage") ||
        cleanName.includes("spa")
      ) {
        matched = candidates.find(
          (c) =>
            c.id === "srv-massage-regular-oil" ||
            c.id === "srv-spa-regular" ||
            c.name.toLowerCase().includes("head massage") ||
            c.category === "Head Massage"
        );
      }
      // Colour / Balayage
      else if (
        cleanId === "srv-color-full" ||
        cleanId === "w-colour" ||
        cleanId === "m-colour" ||
        cleanName.includes("colour") ||
        cleanName.includes("color") ||
        cleanName.includes("balayage")
      ) {
        matched = candidates.find(
          (c) =>
            c.id === "srv-color-full" ||
            c.category === "Colour" ||
            c.name.toLowerCase().includes("color") ||
            c.name.toLowerCase().includes("colour")
        );
      }
    }

    // 4. Substring Match on Name
    if (!matched && cleanName) {
      matched = candidates.find(
        (c) =>
          c.name.toLowerCase().includes(cleanName) ||
          cleanName.includes(c.name.toLowerCase())
      );
    }

    if (matched) {
      lastAutoSelectedParamRef.current = navKey;
      const itemToSelect = matched;
      setSelectedServices((prev) => {
        if (prev.some((s) => s.id === itemToSelect.id)) {
          return prev;
        }
        return [...prev, itemToSelect];
      });

      toast.success(`Selected ${matched.name} (₹${matched.price.toLocaleString("en-IN")})`);

      // Smooth scroll to card
      setTimeout(() => {
        const el = document.getElementById(`service-card-${itemToSelect.id}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
    }
  }, [selectedParam, nameParam, genderParam, currentSections, sourceServices, gender]);

  // Badge icon and styling helper
  const renderBadge = (badge?: string) => {
    if (!badge) return null;
    switch (badge) {
      case "Popular":
        return (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#FDF3D6] text-[#9A6F1A] text-[8px] sm:text-[9px] font-bold shadow-xs">
            <Crown className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-[#9A6F1A]" />
            <span>Popular</span>
          </span>
        );
      case "Trending":
        return (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#FFECE5] text-[#D94F00] text-[8px] sm:text-[9px] font-bold shadow-xs">
            <Flame className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-[#D94F00]" />
            <span>Trending</span>
          </span>
        );
      case "Essential":
        return (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#FDF3D6] text-[#9A6F1A] text-[8px] sm:text-[9px] font-bold shadow-xs">
            <Sparkles className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-[#9A6F1A]" />
            <span>Essential</span>
          </span>
        );
      case "Relax":
        return (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#F5EFE6] text-[#7A6143] text-[8px] sm:text-[9px] font-bold shadow-xs">
            <Smile className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
            <span>Relax</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#FAF5EB] text-stone-700 text-[8px] sm:text-[9px] font-bold shadow-xs">
            <span>{badge}</span>
          </span>
        );
    }
  };

  return (
    <main className={`min-h-screen bg-[#FAF8F5] ${selectedServices.length > 0 ? "pb-32 md:pb-28" : "pb-6"} text-stone-900 font-sans`}>
      {/* Top Header & Gender Toggle */}
      <div className="bg-[#FAF8F5] px-3 sm:px-6 pt-3 pb-2 flex items-center justify-between border-b border-[#EAE4D9]/60">
        <div className="flex items-center gap-2">
          <h1 className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
            Services
          </h1>
          <span className="text-xs text-stone-500 font-medium hidden sm:inline">
            Select treatments for your appointment
          </span>
        </div>

        {/* Gender Toggle Pill: Men on left (default), Women on right */}
        <div className="inline-flex rounded-full bg-[#F6F3ED] p-1 border border-[#E7DFD1] shadow-inner">
          <button
            type="button"
            onClick={() => setGender("Men")}
            className={`rounded-full px-3.5 sm:px-4 py-1 text-xs font-bold transition-all duration-300 cursor-pointer flex items-center gap-1.5 ${
              gender === "Men"
                ? "bg-[linear-gradient(90deg,#F03853_0%,#E85B88_28%,#9360E4_68%,#4E7EE3_100%)] text-white shadow-sm"
                : "text-stone-400 hover:text-stone-700 font-semibold"
            }`}
          >
            <span className={`text-xs leading-none ${gender === "Men" ? "text-white" : "text-stone-400"}`}>♂</span>
            Men
          </button>
          <button
            type="button"
            onClick={() => setGender("Women")}
            className={`rounded-full px-3.5 sm:px-4 py-1 text-xs font-bold transition-all duration-300 cursor-pointer flex items-center gap-1.5 ${
              gender === "Women"
                ? "bg-[linear-gradient(90deg,#F03853_0%,#E85B88_28%,#9360E4_68%,#4E7EE3_100%)] text-white shadow-sm"
                : "text-stone-400 hover:text-stone-700 font-semibold"
            }`}
          >
            <span className={`text-xs leading-none ${gender === "Women" ? "text-white" : "text-stone-400"}`}>♀</span>
            Women
          </button>
        </div>
      </div>

      {/* Empty State */}
      {catalogError && (
        <div role="alert" className="mx-auto mt-8 max-w-lg rounded-2xl border border-red-200 bg-red-50 p-4 text-center text-sm font-semibold text-red-700">
          {catalogError} Booking is disabled until the salon configuration is corrected.
        </div>
      )}
      {!isLoading && currentSections.length === 0 && (
        <div className="py-20 text-center max-w-md mx-auto px-4">
          <div className="h-12 w-12 rounded-full bg-[#EDE7DC] flex items-center justify-center mx-auto text-stone-500 mb-3">
            <Scissors className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-lg font-bold text-stone-900">
            No services currently listed
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            Services will appear here once added in the Salon Services Catalogue.
          </p>
        </div>
      )}

      {/* Services List: 4 in a Row per Section */}
      <div id="service-catalog" className="px-2.5 sm:px-6 py-3 space-y-6 max-w-7xl mx-auto scroll-mt-24" aria-busy={isLoading}>
        {isLoading && currentSections.length === 0 && (
          <div role="status" aria-label="Loading salon services" className="space-y-3">
            <div className="h-7 w-28 rounded-lg bg-stone-200 animate-pulse" />
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="overflow-hidden rounded-2xl border border-[#EAE4D9] bg-white">
                  <div className="aspect-[4/3] bg-stone-200 animate-pulse" />
                  <div className="space-y-2 p-3">
                    <div className="h-3.5 w-3/4 rounded bg-stone-200 animate-pulse" />
                    <div className="h-3 w-1/3 rounded bg-stone-100 animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-stone-100 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {currentSections.map((sec) => (
          <section key={sec.id} className="space-y-2.5">
            {/* Section Header */}
            <div className="flex items-center justify-between px-1">
              <h2 className="font-serif text-[17px] sm:text-[19px] font-bold text-stone-900 tracking-tight">
                {sec.name}
              </h2>
              <button
                onClick={() => {
                  setSearchQuery("");
                  setViewAllSection(sec);
                }}
                className="inline-flex items-center gap-1 text-[12px] sm:text-[13px] font-bold text-[#B38328] hover:text-[#9A6F1A] transition-colors group cursor-pointer"
              >
                <span>View All ({sec.items.length})</span>
                <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            </div>

            {/* Exactly 4 in a Row Grid */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3.5">
              {sec.items.slice(0, 4).map((item) => {
                const selected = isSelected(item.id);
                return (
                  <article
                    key={item.id}
                    id={`service-card-${item.id}`}
                    onClick={() => toggleSelect(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleSelect(item);
                      }
                    }}
                    className={`group relative flex flex-col justify-between rounded-xl bg-white border transition-all duration-200 overflow-hidden shadow-2xs hover:shadow-md cursor-pointer select-none ${
                      selected
                        ? "border-[#B38328] ring-2 ring-[#B38328]/25 bg-[#FFFDF8]"
                        : "border-[#EDE7DC] hover:border-[#DACFBD]"
                    }`}
                  >
                    {/* Top Image with Badge */}
                    <div className="relative aspect-square sm:aspect-[4/3] w-full overflow-hidden bg-stone-100">
                      {item.img ? <img
                        src={optimizedSalonImageUrl(item.img, 480)}
                        alt={item.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      /> : <div className="h-full w-full grid place-items-center"><Scissors className="h-8 w-8 text-stone-300" /></div>}

                      {/* Pill Badge (Popular, Trending, Essential, Relax) */}
                      {item.badge && (
                        <div className="absolute top-1 left-1 z-10 pointer-events-none">
                          {renderBadge(item.badge)}
                        </div>
                      )}
                    </div>

                    {/* Bottom Metadata & Plus Button - Compact height */}
                    <div className="px-1.5 pt-1 pb-1.5 sm:px-2 sm:pt-1.5 sm:pb-2 flex flex-col justify-between">
                      <div>
                        {/* Service Title */}
                        <h3 
                          title={item.name}
                          className="font-bold text-[10.5px] sm:text-[12px] text-stone-900 truncate leading-snug tracking-tight"
                        >
                          {item.name}
                        </h3>

                        {/* Price & Range Tag */}
                        <div className="font-black text-[10px] sm:text-[11.5px] text-stone-950 leading-tight">
                          {item.priceType === 'range' && item.priceMax
                            ? `₹${item.price.toLocaleString("en-IN")} – ₹${item.priceMax.toLocaleString("en-IN")}`
                            : item.priceType === 'starting'
                              ? `From ₹${item.price.toLocaleString("en-IN")}`
                              : item.priceType === 'tiered' && item.priceMax
                                ? `₹${item.price} – ₹${item.priceMax}`
                                : `₹${item.price.toLocaleString("en-IN")}`}
                        </div>
                      </div>

                      {/* Duration & Circular Add/Remove Action - Tight vertical margin */}
                      <div className="mt-1 flex items-center justify-between">
                        <span className="flex items-center gap-0.5 text-[8.5px] sm:text-[9.5px] font-medium text-stone-500">
                          <Clock className="h-2.5 w-2.5 text-stone-400" />
                          <span>{item.duration}</span>
                        </span>

                        <button
                          type="button"
                          aria-label={selected ? `Remove ${item.name}` : `Add ${item.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelect(item);
                          }}
                          className={`grid h-5 w-5 place-items-center rounded-full transition-all active:scale-90 cursor-pointer ${
                            selected
                              ? "bg-[#B38328] text-white shadow-xs"
                              : "bg-[#FAF5EB] hover:bg-[#F3E7D3] border border-[#EAE0D0] text-stone-800"
                          }`}
                        >
                          {selected ? (
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          ) : (
                            <Plus className="h-2.5 w-2.5 stroke-[2.5]" />
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Floating Selected Summary Bar (When 1+ services selected) */}
      {selectedServices.length > 0 && (
        <div className="fixed bottom-6 max-md:bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] sm:max-w-[calc(100vw-2rem)] z-50 pointer-events-auto">
          <div className="flex items-center justify-between gap-3 bg-stone-950 text-white rounded-2xl p-3 shadow-2xl border border-stone-800 backdrop-blur-md">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#C9982E] to-[#E5B558] text-stone-950 font-black grid place-items-center text-sm shadow-inner shrink-0">
                {selectedServices.length}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold leading-tight truncate">
                  {selectedServices.length} Service{selectedServices.length > 1 ? "s" : ""} Selected
                </span>
                <span className="text-[11px] text-[#F5D580] font-black truncate">
                  ₹{totalPrice.toLocaleString("en-IN")} Total
                </span>
              </div>
            </div>

            <Link
              to="/account?tab=appointments&booking=1"
              onClick={handleBookingRequest}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-[#C9982E] to-[#E5B558] text-stone-950 text-xs font-black hover:opacity-95 shadow-md active:scale-95 transition-all shrink-0"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span className="md:hidden">Book Now</span>
              <span className="hidden md:inline">Book Appointment</span>
            </Link>
          </div>
        </div>
      )}

      {/* View All Dialog Modal */}
      <Dialog open={!!viewAllSection} onOpenChange={(open) => !open && setViewAllSection(null)}>
        <DialogContent className="max-w-lg rounded-2xl bg-card border-border p-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold flex items-center justify-between">
              <span>{viewAllSection?.name} Services</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              All available treatments in {viewAllSection?.name.toLowerCase()}
            </DialogDescription>
          </DialogHeader>

          {/* Search Filter inside modal */}
          <div className="relative mt-2">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search treatments..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-border bg-background focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="mt-3 max-h-[60vh] overflow-y-auto space-y-2 pr-1">
            {viewAllSection?.items
              .filter((it) => it.name.toLowerCase().includes(searchQuery.toLowerCase()))
              .map((it) => {
                const selected = isSelected(it.id);
                return (
                  <div
                    key={it.id}
                    onClick={() => toggleSelect(it)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleSelect(it);
                      }
                    }}
                    className={`flex items-center justify-between p-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
                      selected
                        ? "border-[#B38328] ring-1 ring-[#B38328]/30 bg-[#FFFDF8] dark:bg-zinc-800/80"
                        : "border-border/80 bg-background/60 hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {it.img ? <img
                        src={optimizedSalonImageUrl(it.img, 160)}
                        alt={it.name}
                        className="h-11 w-11 rounded-lg object-cover shrink-0"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      /> : <div className="h-11 w-11 rounded-lg bg-stone-100 grid place-items-center"><Scissors className="h-5 w-5 text-stone-300" /></div>}
                      <div>
                        <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <span>{it.name}</span>
                          {it.badge && renderBadge(it.badge)}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {it.priceType === 'range' && it.priceMax
                            ? `₹${it.price.toLocaleString("en-IN")} – ₹${it.priceMax.toLocaleString("en-IN")}`
                            : it.priceType === 'starting'
                              ? `From ₹${it.price.toLocaleString("en-IN")}`
                              : `₹${it.price.toLocaleString("en-IN")}`} · {it.duration}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(it);
                      }}
                      className={`h-7 px-3 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        selected
                          ? "bg-[#B38328] text-white"
                          : "bg-muted hover:bg-muted/80 text-foreground"
                      }`}
                    >
                      {selected ? "Selected" : "Add"}
                    </button>
                  </div>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>
      <CustomerAuthModal
        isOpen={isBookingAuthOpen}
        onClose={() => setIsBookingAuthOpen(false)}
        onSuccess={() => navigate('/account?tab=appointments&booking=1')}
        title="Sign in to book"
        description="Sign in or create your verified ApplePai customer account before booking an appointment."
      />
    </main>
  );
}

export default ServicesPage;
