import { useState, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import { 
  Crown, 
  MapPin, 
  Clock, 
  ArrowRight, 
  Instagram, 
  Facebook, 
  Youtube, 
  MessageCircle,
  Sparkles,
  ExternalLink,
  X 
} from "lucide-react";
import { useOverlayHistory } from "../../hooks/useOverlayHistory";
import { useSalonLogo } from "@/hooks/useSalonLogo";
import { useHomepageContent, type DirectorContent } from "@/contexts/HomepageContentContext";
import { useHomepageLocations } from "@/hooks/useHomepageLocations";

interface SocialModalProps {
  isOpen: boolean;
  director: DirectorContent;
  onClose: () => void;
}

function SocialContactModal({ director, isOpen, onClose }: SocialModalProps) {
  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
    >
      <div 
        className="relative w-full max-w-md rounded-2xl bg-[#FAF8F5] border border-[#E7D09C] p-6 shadow-2xl space-y-5 text-stone-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FAF2DE] border border-[#E7D09C] text-[#8C6219] text-[10px] font-bold uppercase tracking-wider mb-1.5">
              <Sparkles className="h-3 w-3 text-[#A8792F]" />
              Official Channels
            </span>
            <h3 id="contact-modal-title" className="font-serif text-xl font-bold text-stone-900">
              Connect With Us
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Reach our concierge directly through our verified social networks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4 Social Media Links */}
        <div className="space-y-2.5">
          {/* WhatsApp */}
          {director.whatsappUrl && <a
            href={director.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#DACFBD]/70 hover:border-[#25D366] hover:shadow-xs transition-all"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#25D366]/10 flex items-center justify-center text-[#25D366] group-hover:scale-105 transition-transform">
                <MessageCircle className="h-5 w-5 fill-[#25D366]" />
              </div>
              <div>
                <div className="text-xs font-bold text-stone-900 group-hover:text-[#25D366] transition-colors">
                  WhatsApp Concierge
                </div>
                <div className="text-[11px] text-stone-500">
                  Quick consultations & appointments
                </div>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 text-stone-400 group-hover:text-[#25D366] shrink-0" />
          </a>}

          {/* Instagram */}
          {director.instagramUrl && <a
            href={director.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#DACFBD]/70 hover:border-[#E1306C] hover:shadow-xs transition-all"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#E1306C]/10 flex items-center justify-center text-[#E1306C] group-hover:scale-105 transition-transform">
                <Instagram className="h-5 w-5 text-[#E1306C]" />
              </div>
              <div>
                <div className="text-xs font-bold text-stone-900 group-hover:text-[#E1306C] transition-colors">
                  Instagram
                </div>
                <div className="text-[11px] text-stone-500">
                  Styles, looks & transformations
                </div>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 text-stone-400 group-hover:text-[#E1306C] shrink-0" />
          </a>}

          {/* Facebook */}
          {director.facebookUrl && <a
            href={director.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#DACFBD]/70 hover:border-[#1877F2] hover:shadow-xs transition-all"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#1877F2]/10 flex items-center justify-center text-[#1877F2] group-hover:scale-105 transition-transform">
                <Facebook className="h-5 w-5 text-[#1877F2]" />
              </div>
              <div>
                <div className="text-xs font-bold text-stone-900 group-hover:text-[#1877F2] transition-colors">
                  Facebook
                </div>
                <div className="text-[11px] text-stone-500">
                  ApplePai Salon • Salon updates, events & community
                </div>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 text-stone-400 group-hover:text-[#1877F2] shrink-0" />
          </a>}

          {/* YouTube */}
          {director.youtubeUrl && <a
            href={director.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#DACFBD]/70 hover:border-[#FF0000] hover:shadow-xs transition-all"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FF0000]/10 flex items-center justify-center text-[#FF0000] group-hover:scale-105 transition-transform">
                <Youtube className="h-5 w-5 text-[#FF0000]" />
              </div>
              <div>
                <div className="text-xs font-bold text-stone-900 group-hover:text-[#FF0000] transition-colors">
                  YouTube Channel
                </div>
                <div className="text-[11px] text-stone-500">
                  Tutorials, hair rituals & masterclasses
                </div>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 text-stone-400 group-hover:text-[#FF0000] shrink-0" />
          </a>}
        </div>
      </div>
    </div>
  );
}

export function Footer() {
  const { logo } = useSalonLogo();
  const { director } = useHomepageContent();
  const { branches } = useHomepageLocations();
  const mainAddress = branches[0]?.address;
  const hasSocialLinks = Boolean(director.whatsappUrl || director.instagramUrl || director.facebookUrl || director.youtubeUrl);
  const [isSocialModalOpen, setIsSocialModalOpen] = useState(false);

  const handlePopStateClose = useCallback((overlayId: string) => {
    if (overlayId === 'social_contact') {
      setIsSocialModalOpen(false);
    }
  }, []);

  const { closeProgrammatically } = useOverlayHistory({
    activeOverlay: isSocialModalOpen ? 'social_contact' : null,
    onPopStateClose: handlePopStateClose,
  });

  const handleCloseModal = useCallback(() => {
    closeProgrammatically('social_contact', () => setIsSocialModalOpen(false));
  }, [closeProgrammatically]);

  useEffect(() => {
    if (!isSocialModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSocialModalOpen, handleCloseModal]);

  return (
    <footer className="mt-16 sm:mt-24 border-t border-[#EAE4D9] bg-gradient-to-b from-[#FAF8F5] via-[#F5EFEB] to-[#ECE4D8] text-stone-800 font-sans">
      {/* Top Banner: Brand Statement & Booking CTA */}
      <div className="border-b border-[#EAE4D9]/80 py-8 sm:py-12">
        <div className="container-x flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF2DE] border border-[#E7D09C] text-[#8C6219] text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles className="h-3 w-3 text-[#A8792F]" />
              Signature Salon Experience
            </span>
            <h3 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
              Elevate your personal style with ApplePai.
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-stone-600 font-normal">
              Book your bespoke appointment today and experience unmatched European artistry, precision styling, and luxury care.
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-3">
            <Link
              to="/services"
              className="px-6 py-3 rounded-full bg-gradient-to-r from-[#C9982E] via-[#DDB04E] to-[#B38328] hover:from-[#B88722] hover:to-[#9F721E] text-stone-950 font-serif font-bold text-xs sm:text-sm tracking-wide shadow-md hover:shadow-lg transition-all active:scale-95 flex items-center gap-2"
            >
              <span>Book Appointment</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            {director.whatsappUrl && <a
              href={director.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="px-5 py-3 rounded-full bg-white hover:bg-stone-50 border border-[#DACFBD] text-stone-800 font-semibold text-xs sm:text-sm shadow-2xs hover:shadow-xs transition-all active:scale-95 flex items-center gap-2"
            >
              <MessageCircle className="h-4 w-4 text-[#25D366] fill-[#25D366]" />
              <span>WhatsApp</span>
            </a>}
          </div>
        </div>
      </div>

      {/* Main Multi-Column Footer Grid */}
      <div className="container-x py-12 sm:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12">
          {/* Column 1: Brand & Bio */}
          <div className="space-y-4">
            <Link to="/" className="inline-flex items-center group">
              {logo ? <img
                src={logo}
                alt="ApplePai Salon"
                className="h-11 w-auto object-contain transition-transform duration-200 group-hover:scale-102"
              /> : <span className="font-bold">ApplePai</span>}
            </Link>
            <p className="text-xs text-stone-600 leading-relaxed font-normal">
              A premier luxury salon dedicated to precision haircuts, couture hair colouring, bespoke scalp rituals, and revitalizing skin treatments for men and women.
            </p>
            {/* Social Links */}
            <div className="flex items-center gap-2.5 pt-1">
              {director.whatsappUrl && <a
                href={director.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Connect with ApplePai on WhatsApp"
                className="w-8 h-8 rounded-full bg-white border border-[#DACFBD] text-stone-700 hover:text-[#25D366] hover:border-[#25D366] flex items-center justify-center shadow-2xs transition-all hover:scale-105"
              >
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
              </a>}
              {director.instagramUrl && <a
                href={director.instagramUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Follow ApplePai on Instagram"
                className="w-8 h-8 rounded-full bg-white border border-[#DACFBD] text-stone-700 hover:text-[#C9982E] hover:border-[#C9982E] flex items-center justify-center shadow-2xs transition-all hover:scale-105"
              >
                <Instagram className="h-4 w-4" />
              </a>}
              {director.facebookUrl && <a
                href={director.facebookUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Follow ApplePai on Facebook"
                className="w-8 h-8 rounded-full bg-white border border-[#DACFBD] text-stone-700 hover:text-[#1877F2] hover:border-[#1877F2] flex items-center justify-center shadow-2xs transition-all hover:scale-105"
              >
                <Facebook className="h-4 w-4" />
              </a>}
              {director.youtubeUrl && <a
                href={director.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Subscribe to ApplePai on YouTube"
                className="w-8 h-8 rounded-full bg-white border border-[#DACFBD] text-stone-700 hover:text-[#FF0000] hover:border-[#FF0000] flex items-center justify-center shadow-2xs transition-all hover:scale-105"
              >
                <Youtube className="h-4 w-4" />
              </a>}
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div>
            <h4 className="font-serif font-bold text-sm tracking-wide text-stone-900 uppercase mb-4">
              Explore
            </h4>
            <ul className="space-y-2.5 text-xs text-stone-600 font-medium">
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> Salon Services
                </Link>
              </li>
              <li>
                <Link to="/products" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> Retail Store
                </Link>
              </li>
              <li>
                <Link to="/styles" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> Styles & Transformations
                </Link>
              </li>
              <li>
                <Link to="/stores" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> Salon Locations
                </Link>
              </li>
              <li>
                <Link to="/styles" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> Styles Portfolio
                </Link>
              </li>
              <li>
                <Link to="/account" className="hover:text-[#B38328] transition-colors flex items-center gap-1.5">
                  <span className="text-[#C9982E]">›</span> My Account & Bookings
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Signature Treatments */}
          <div>
            <h4 className="font-serif font-bold text-sm tracking-wide text-stone-900 uppercase mb-4">
              Signature Treatments
            </h4>
            <ul className="space-y-2.5 text-xs text-stone-600 font-medium">
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Bespoke French Balayage & Highlights
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Creative Director Precision Haircut
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Hydra-Glow Anti-Aging Facial
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Royal Hot Towel Beard Sculpting
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Kérastase Fusio-Dose Scalp Ritual
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-[#B38328] transition-colors">
                  Japanese Head Spa & Stress Relief
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Salon Hours & Location */}
          <div>
            <h4 className="font-serif font-bold text-sm tracking-wide text-stone-900 uppercase mb-4">
              Salon Concierge
            </h4>
            <div className="space-y-4 text-xs text-stone-600">
              <div className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-[#A8792F] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-stone-800">Opening Hours: 9:00 AM – 11:00 PM</div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-100 text-red-700 border border-red-200">
                      Monday: Closed
                    </span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Tuesday – Sunday: Open
                    </span>
                  </div>
                </div>
              </div>

              {mainAddress && <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-[#A8792F] shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="font-semibold text-stone-800">Main Branch Location</div>
                  <p className="text-stone-600 leading-relaxed">
                    {mainAddress}
                  </p>
                </div>
              </div>}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Sub-Footer Bar */}
      <div className="border-t border-[#EAE4D9]/80 py-6 bg-[#ECE4D8]/50">
        <div className="container-x flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-xs text-stone-500 font-medium">
          <div>
            © {new Date().getFullYear()} ApplePai SALON. All rights reserved. Crafted for luxury & distinction.
          </div>
          <div className="flex items-center gap-4 text-stone-600">
            <span className="text-stone-500 cursor-default select-none">Privacy Policy</span>
            <span className="select-none">•</span>
            <span className="text-stone-500 cursor-default select-none">Terms of Service</span>
            {hasSocialLinks && <button
              type="button"
              onClick={() => setIsSocialModalOpen(true)}
              className="text-stone-600 hover:text-[#B38328] font-medium transition-colors cursor-pointer"
            >
              Contact Us
            </button>}
          </div>
        </div>
      </div>

      {/* Social Media Popup Modal */}
      <SocialContactModal
        director={director}
        isOpen={isSocialModalOpen}
        onClose={handleCloseModal}
      />
    </footer>
  );
}

export default Footer;
