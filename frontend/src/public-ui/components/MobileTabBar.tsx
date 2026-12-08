import { NavLink } from "react-router-dom";
import { Home, Scissors, Sparkles, ShoppingBag, User } from "lucide-react";

const tabs = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/services", label: "Services", icon: Scissors, end: false },
  { to: "/styles", label: "Styles", icon: Sparkles, end: false },
  { to: "/products", label: "Store", icon: ShoppingBag, end: false },
  { to: "/account", label: "Account", icon: User, end: false },
] as const;

export function MobileTabBar() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 glass-footer pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5 items-center px-1 py-1.5">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex justify-center">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center transition-all duration-300 group active:scale-95 ${
                  isActive
                    ? "tab-box-selector px-4 py-1.5 rounded-2xl"
                    : "px-2 py-1 bg-transparent"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {/* Icon */}
                  <div className="relative flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className={
                        isActive
                          ? "pink-backlight-icon-active"
                          : "pink-backlight-icon-subtle"
                      }
                    />
                    <Icon
                      className={`h-[19px] w-[19px] transition-all duration-300 ${
                        isActive
                          ? "pink-glow-icon-active scale-105"
                          : "pink-glow-icon-subtle group-hover:text-stone-900"
                      }`}
                    />
                  </div>

                  {/* Text Label */}
                  <div className="relative flex items-center justify-center mt-0.5">
                    <span
                      className={`text-[10px] leading-tight transition-all duration-300 ${
                        isActive
                          ? "pink-glow-text-active"
                          : "pink-glow-text-subtle group-hover:text-stone-900"
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
