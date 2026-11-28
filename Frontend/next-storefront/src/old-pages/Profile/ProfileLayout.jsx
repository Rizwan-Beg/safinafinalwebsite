"use client";
import React, { useContext } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuthContext } from "../../context/AuthContext";
import { WishlistContext } from "../../context/WishlistContext";
import {
  User,
  ShoppingBag,
  MapPin,
  Settings,
  Heart,
  ArrowRight,
  Loader2,
  LogOut,
  Sparkles,
  Calendar,
} from "lucide-react";
import "../../components/profile/Profile.css";

const NAV_ITEMS = [
  { href: "/profile", label: "My Details", exact: true, icon: User, subtitle: "Personal profile & overview" },
  { href: "/profile/orders", label: "Orders & Tracking", icon: ShoppingBag, subtitle: "Order history & delivery status" },
  { href: "/profile/addresses", label: "Saved Addresses", icon: MapPin, subtitle: "Shipping & billing locations" },
  { href: "/wishlist", label: "Wishlist", icon: Heart, subtitle: "Curated favourite rugs" },
  { href: "/profile/settings", label: "Preferences & Security", icon: Settings, subtitle: "Notifications, currency & password" },
];

const ProfileLayout = ({ children }) => {
  const { user, customer, isLoading, logout } = useContext(AuthContext);
  const { wishlistCount } = useContext(WishlistContext);
  const pathname = usePathname();

  const isActive = (href, exact) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const activeNav = NAV_ITEMS.find((item) => isActive(item.href, item.exact)) || NAV_ITEMS[0];
  const memberYear = customer?.created_at
    ? new Date(customer.created_at).getFullYear()
    : new Date().getFullYear();

  if (isLoading) {
    return (
      <div className="profile-shell flex items-center justify-center min-h-[70vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[#7A0C13]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="profile-shell">
        <div className="profile-login-gate">
          <p className="profile-eyebrow">Safina Private Salon</p>
          <h1 className="profile-title">Your private account</h1>
          <p className="profile-subtitle mx-auto">
            Sign in to track orders, manage delivery addresses, and access your curated rug wishlist.
          </p>
          <Link href="/login" className="profile-btn-primary mt-6 inline-flex">
            Sign In
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-shell">
      <div className="profile-container">
        <div className="profile-grid">
          <aside className="space-y-4">
            <div className="profile-sidebar-card">
              <div className="flex items-center justify-between mb-4 relative z-10">
                <div className="profile-avatar mb-0">
                  {user.name?.charAt(0).toUpperCase() || "S"}
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/20 text-[9px] uppercase tracking-[0.2em] text-[#f5e1e3]">
                  <Sparkles size={10} />
                  Atelier Member
                </span>
              </div>
              <h2 className="profile-sidebar-name">{user.name}</h2>
              <p className="profile-sidebar-email truncate">{user.email}</p>
              <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-white/60 relative z-10">
                <span>Member since {memberYear}</span>
                <span>{wishlistCount || 0} Saved</span>
              </div>
            </div>

            <nav className="profile-nav mt-0" aria-label="Account navigation">
              {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => (
                <Link
                  key={href}
                  href={href}
                  className={`profile-nav-link justify-between ${isActive(href, exact) ? "active" : ""}`}
                >
                  <span className="flex items-center gap-3">
                    <Icon size={16} strokeWidth={1.35} />
                    {label}
                  </span>
                  {href === "/wishlist" && wishlistCount > 0 && (
                    <span className="px-2 py-0.5 text-[9px] bg-[#7A0C13]/10 text-[#7A0C13] rounded-full">
                      {wishlistCount}
                    </span>
                  )}
                </Link>
              ))}
              <button
                type="button"
                onClick={logout}
                className="profile-nav-link border-t border-black/5 text-[#7A0C13]/80 hover:text-[#7A0C13]"
              >
                <LogOut size={16} strokeWidth={1.35} />
                Sign Out
              </button>
            </nav>

            <div className="bg-white border border-black/5 p-5 space-y-2.5">
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#7A0C13]">
                Private Concierge
              </p>
              <p className="text-xs text-black/60 leading-relaxed">
                Need sizing advice or custom carpet styling for your space?
              </p>
              <Link
                href="/appointment"
                className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-black hover:text-[#7A0C13] pt-1"
              >
                <Calendar size={12} />
                Book Free Consultation
              </Link>
            </div>
          </aside>

          <div className="profile-main min-w-0">
            <div className="pb-6 mb-8 border-b border-black/8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="profile-eyebrow mb-1.5">Safina Private Salon</p>
                <h1 className="profile-title mb-1">{activeNav.label}</h1>
                <p className="text-sm text-black/55">{activeNav.subtitle}</p>
              </div>
              <Link href="/catalog" className="profile-btn-outline py-2.5 px-4 text-[10px]">
                Browse Collection
                <ArrowRight size={12} />
              </Link>
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileLayout;
