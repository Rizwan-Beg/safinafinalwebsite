"use client";
import React, { useState, useEffect, useContext, useRef } from "react";
import Link from "next/link";
import { usePathname as useLocation } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  HiOutlineMapPin,
  HiOutlineMagnifyingGlass,
  HiOutlineHeart,
  HiOutlineUser,
  HiOutlineShoppingCart,
  HiOutlineCalendar,
  HiBars3,
  HiXMark,
} from "react-icons/hi2";
import "./Navbar.css";
import logo from "../../assets/logo.jpg";
import logoTransparent from "../../assets/logo_transparent.png";
import "@fontsource/jost/300.css";
import { AuthContext } from "../../context/AuthContext";
import { CartContext } from "../../context/CartContext";
import { WishlistContext } from "../../context/WishlistContext";
import { CurrencyContext } from "../../context/CurrencyContext"; // 1. Import CurrencyContext
import { useCms } from "../../context/CmsContext";
import { Shield } from "lucide-react";
import ProfileDropdown from "../profile/ProfileDropdown";
import { fetchCollections, fetchProductCategories, fetchProducts } from "../../services/productService";

const MEDUSA_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";

// --- FIX: The component needs to accept 'onCartClick' as a prop ---
const Navbar = ({ onCartClick }) => {
  const { user, logout } = useContext(AuthContext);
  const { cartCount } = useContext(CartContext);
  const { wishlistCount } = useContext(WishlistContext);
  // 3. Get currency state and setter from context
  const { selectedRegion, openSelector } = useContext(CurrencyContext);
  const { navigation } = useCms();
  const headerCms = navigation?.header || {};
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [showNavbar, setShowNavbar] = useState(true);
  const [activeDropdown, setActiveDropdown] = useState(null);
  const dropdownTimeoutRef = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const DEFAULT_MEGA_MENU = {
    rooms: [
      { name: "Living Room", handle: "living-room" },
      { name: "Dining Room", handle: "dining-room" },
      { name: "Bedroom", handle: "bedroom" },
      { name: "Kids Room", handle: "kids-room" },
      { name: "Outdoor", handle: "outdoor" },
    ],
    shapes: [
      { name: "Rectangle", handle: "rectangle" },
      { name: "Irregular", handle: "irregular" },
      { name: "Round", handle: "round" },
      { name: "Runner", handle: "runner" },
      { name: "Oval", handle: "oval" },
      { name: "Square", handle: "square" },
    ],
    sizes: [
      { name: "2x3 Ft", handle: "2x3-ft" },
      { name: "3x5 Ft", handle: "3x5-ft" },
      { name: "4x6 Ft", handle: "4x6-ft" },
      { name: "5x8 Ft", handle: "5x8-ft" },
      { name: "6x9 Ft", handle: "6x9-ft" },
      { name: "8x10 Ft", handle: "8x10-ft" },
      { name: "9x12 Ft", handle: "9x12-ft" },
      { name: "10x14 Ft", handle: "10x14-ft" },
      { name: "12x15 Ft", handle: "12x15-ft" },
      { name: "Small", handle: "small" },
      { name: "Medium", handle: "medium" },
      { name: "Large", handle: "large" },
      { name: "Oversize", handle: "oversize" },
    ],
    colors: [
      { name: "Blue", handle: "blue" },
      { name: "Red", handle: "red" },
      { name: "Green", handle: "green" },
      { name: "Yellow", handle: "yellow" },
      { name: "Ivory / White", handle: "ivory-white" },
      { name: "Grey", handle: "grey" },
      { name: "Black", handle: "black" },
      { name: "Orange", handle: "orange" },
      { name: "Pink", handle: "pink" },
      { name: "Purple", handle: "purple" },
      { name: "Brown", handle: "brown" },
      { name: "Beige", handle: "beige" },
      { name: "Multi Color", handle: "multi" },
    ],
    patterns: [
      { name: "Traditional", handle: "traditional" },
      { name: "Persian", handle: "persian" },
      { name: "Tribal", handle: "tribal" },
      { name: "Geometric", handle: "geometric" },
      { name: "Floral", handle: "floral" },
      { name: "Modern", handle: "modern" },
      { name: "Solid", handle: "solid" },
    ],
    constructions: [
      { name: "Hand Knotted", handle: "hand-knotted" },
      { name: "Hand Tufted", handle: "hand-tufted" },
      { name: "Hand Loom", handle: "handloom" },
      { name: "Flat Weaves", handle: "flatweave" },
      { name: "Shag", handle: "shag" },
    ],
    materials: [
      { name: "Wool", handle: "wool" },
      { name: "Wool & Bamboo Silk", handle: "wool-bamboo-silk" },
      { name: "Wool & Silk", handle: "wool-silk" },
      { name: "Silk", handle: "silk" },
      { name: "Viscose", handle: "viscose" },
      { name: "Jute & Hemp", handle: "jute" },
      { name: "Cotton", handle: "cotton" },
      { name: "Polyester", handle: "polyester" },
      { name: "Afghan Wool", handle: "afghan-wool" },
      { name: "Acrylic", handle: "acrylic" },
      { name: "Bamboo Silk And Zari", handle: "bamboo-silk-zari" },
    ],
  };

  const [megaMenuData, setMegaMenuData] = useState(DEFAULT_MEGA_MENU);

  // Dynamically hide any filter options (e.g. Irregular, Oval, Kids Room) that have 0 products in stock/catalog,
  // and automatically reveal them if matching rugs are added later.
  useEffect(() => {
    let active = true;
    import("../../services/productService")
      .then(({ fetchProducts }) => fetchProducts())
      .then((products) => {
        if (!active || !Array.isArray(products) || products.length === 0) return;

        const norm = (s) =>
          String(s || "")
            .toLowerCase()
            .replace(/[-_]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();

        const COLOR_MAP = {
          gray: ["grey", "gray", "grayish"],
          grey: ["grey", "gray", "grayish"],
          maroon: ["maroon", "red", "burgundy"],
          "ivory / white": ["ivory", "white", "beige", "cream"],
          "multi color": ["multi", "multicolor"],
        };

        const hasMatch = (list, getter, isColor = false) =>
          list.filter((item) => {
            const q = norm(item.name);
            const syns = isColor ? COLOR_MAP[q] || [q] : [q];
            return products.some((p) => {
              const vals = getter(p).map(norm).filter(Boolean);
              return vals.some((v) =>
                syns.some((s) => {
                  const vCompact = v.replace(/\s+/g, "").replace(/ft$/i, "");
                  const sCompact = s.replace(/\s+/g, "").replace(/ft$/i, "");
                  return v === s || vCompact === sCompact || v.includes(s) || s.includes(v);
                })
              );
            });
          });

        setMegaMenuData((prev) => ({
          ...prev,
          rooms: hasMatch(prev.rooms, (p) => p.rooms || []),
          shapes: hasMatch(prev.shapes, (p) => [p.shape, p.metadata?.shape]),
          sizes: hasMatch(prev.sizes, (p) => [
            p.size,
            ...(p.variants || []).map((v) => v.title),
          ]),
          colors: hasMatch(prev.colors, (p) => [...(p.colors || []), p.name], true),
          patterns: hasMatch(prev.patterns, (p) => [p.pattern, p.metadata?.pattern, p.name]),
          constructions: hasMatch(prev.constructions, (p) => [
            p.technique,
            p.metadata?.technique,
            p.category,
          ]),
          materials: hasMatch(prev.materials, (p) => [p.material, p.metadata?.material]),
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleMouseEnter = (menu) => {
    if (dropdownTimeoutRef.current) {
      clearTimeout(dropdownTimeoutRef.current);
    }
    setActiveDropdown(menu);
  };

  const handleMouseLeave = () => {
    dropdownTimeoutRef.current = setTimeout(() => {
      setActiveDropdown(null);
    }, 150); // 150ms delay to bridge the gap
  };
  const [showAnnouncement, setShowAnnouncement] = useState(false);
  const [announcementText, setAnnouncementText] = useState("");

  // Fetch announcement from Medusa admin
  useEffect(() => {
    fetch(`${MEDUSA_URL}/store/announcement`, {
      headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "" }
    })
      .then(res => res.json())
      .then(data => {
        if (data.is_active && data.text) {
          setAnnouncementText(data.text);
          setShowAnnouncement(true);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setActiveDropdown(null);
        setProfileOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const loadMegaMenu = async () => {
      try {
        const [collections, categories, products] = await Promise.all([
          fetchCollections(),
          fetchProductCategories(),
          fetchProducts()
        ]);

        const sizes = collections.map(c => ({ name: c.title, handle: c.handle }));

        // Keep only actual weaving techniques for the Technique column
        const TECHNIQUE_KEYWORDS = ["knotted", "tufted", "flatweave", "kilim", "dhurrie", "handloom", "machine", "loom"];
        const constructions = categories
          .filter(cat => TECHNIQUE_KEYWORDS.some(kw => cat.name.toLowerCase().includes(kw)))
          .map(c => ({ name: c.name, handle: c.handle }));

        // Extract metadata attributes from all active products
        const colorsSet = new Set();
        const roomsSet = new Set();
        const shapesSet = new Set();
        const materialsSet = new Set();
        const patternsSet = new Set();

        products.forEach(p => {
          if (!p.metadata) return;
          
          if (p.metadata.material) materialsSet.add(p.metadata.material);
          if (p.metadata.shape) shapesSet.add(p.metadata.shape);
          if (p.metadata.pattern) patternsSet.add(p.metadata.pattern);
          
          if (p.metadata.colors && Array.isArray(p.metadata.colors)) {
            p.metadata.colors.forEach(c => colorsSet.add(c));
          } else if (p.metadata.color) {
            colorsSet.add(p.metadata.color);
          }

          if (p.metadata.rooms && Array.isArray(p.metadata.rooms)) {
            p.metadata.rooms.forEach(r => roomsSet.add(r));
          }
        });

        const formatSet = (set) => Array.from(set).map(name => ({ name, handle: name.toLowerCase().replace(/\s+/g, '-') }));

        const normalizeSizeKey = (name) =>
          String(name || "")
            .toLowerCase()
            .replace(/\s*ft\.?$/i, "")
            .replace(/\s+/g, "")
            .trim();

        const mergeItems = (defaults, dynamicItems, normalizeFn) => {
          const map = new Map();
          const keyOf = (name) => (normalizeFn ? normalizeFn(name) : String(name || "").toLowerCase().trim());
          defaults.forEach((d) => map.set(keyOf(d.name), d));
          dynamicItems.forEach((d) => {
            if (d?.name) {
              const k = keyOf(d.name);
              if (!map.has(k)) {
                map.set(k, d);
              }
            }
          });
          return Array.from(map.values());
        };

        setMegaMenuData({
          sizes: mergeItems(DEFAULT_MEGA_MENU.sizes, sizes, normalizeSizeKey),
          constructions: mergeItems(DEFAULT_MEGA_MENU.constructions, constructions),
          colors: mergeItems(DEFAULT_MEGA_MENU.colors, formatSet(colorsSet)),
          rooms: mergeItems(DEFAULT_MEGA_MENU.rooms, formatSet(roomsSet)),
          shapes: mergeItems(DEFAULT_MEGA_MENU.shapes, formatSet(shapesSet)),
          materials: mergeItems(DEFAULT_MEGA_MENU.materials, formatSet(materialsSet)),
          patterns: mergeItems(DEFAULT_MEGA_MENU.patterns, formatSet(patternsSet)),
        });
      } catch (e) {
        console.error("Failed to load mega menu data", e);
      }
    };
    loadMegaMenu();
  }, []);

  const [mobilePoliciesOpen, setMobilePoliciesOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);

  // Close mobile drawer automatically on route change & lock body scroll when open
  useEffect(() => {
    setMenuOpen(false);
    setActiveDropdown(null);
  }, [location]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);
  const iconSize = 18; 
  const iconColor = "#F3F0EB";

  const dropdownVariants = {
    hidden: { opacity: 0, scale: 0.95, y: -10, transition: { duration: 0.2, ease: "easeOut" } },
    visible: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.3, ease: "easeOut" } },
  };

  useEffect(() => {
    let lastScrollY = window.pageYOffset;
    let ticking = false;

    const updateNavbar = () => {
      const currentScrollY = window.pageYOffset;
      
      // Early return for negative scroll (bounce effect on mobile)
      if (currentScrollY < 0) {
        ticking = false;
        return;
      }

      // At the very top, always show
      if (currentScrollY <= 0) {
        setShowNavbar(true);
      } else if (currentScrollY > lastScrollY && currentScrollY > 150) {
        // Scrolling DOWN and passed a threshold
        setShowNavbar(false);
      } else if (currentScrollY < lastScrollY) {
        // Scrolling UP
        setShowNavbar(true);
      }
      
      lastScrollY = currentScrollY;
      ticking = false;
    };

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(updateNavbar);
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const toggleMenu = () => setMenuOpen(!menuOpen);
  const handleLogout = () => {
    logout();
    setProfileOpen(false);
  };
  const closeAnnouncement = () => {
    setShowAnnouncement(false);
  };

  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const checkScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };
    window.addEventListener("scroll", checkScroll, { passive: true });
    checkScroll();
    return () => window.removeEventListener("scroll", checkScroll);
  }, []);

  const isHomePage = location === "/";
  const headerTransparencyClass = (isHomePage && !isScrolled) ? "is-transparent" : "is-solid";
  const headerClass = isHomePage
    ? `header-home ${showNavbar ? "show" : "hide"} ${headerTransparencyClass}`
    : "header-inner";

  const topBanners = (
    <>
      {showAnnouncement && announcementText && (
        <div className="announcement-banner">
          <div className="announcement-content">
            <span className="announcement-text">
              {announcementText}
            </span>
            <button
              type="button"
              aria-label="Dismiss announcement"
              className="announcement-close"
              onClick={closeAnnouncement}
            >
              &times;
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      {!isHomePage && topBanners}
      <header className={headerClass}>
      {isHomePage && topBanners}
      
      {isHomePage ? (
        <>
          <nav className="navbar">
            {/* Mobile Hamburger Menu Button - Left Side */}
            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="hamburger-btn small-screen"
              onClick={toggleMenu}
            >
              {menuOpen ? <HiXMark size={28} color={iconColor} /> : <HiBars3 size={28} color={iconColor} />}
            </button>

            {/* Nav Left - Desktop Only */}
            <div className="nav-left large-screen">
                <Link href="/about" className="nav-icon" title="Our Atelier"><HiOutlineMapPin size={iconSize} color={iconColor} /></Link>
                <Link href="/appointment" className="nav-appointment">
                    <HiOutlineCalendar size={iconSize} color={iconColor} /><p>{headerCms.consultationLabel || "PRIVATE RUG CONSULTATION"}</p>
                </Link>
            </div>

            {/* Mobile Appointment Icon Only */}
            <div className="nav-left-mobile small-screen">
                <Link href="/appointment" className="nav-appointment-mobile">
                    <HiOutlineCalendar size={iconSize} color={iconColor} />
                </Link>
            </div>

            <div className="nav-center">
                <Link  href="/">
                  <img 
                    src={typeof logoTransparent === 'string' ? logoTransparent : logoTransparent.src} 
                    alt="Safina Carpets Logo" 
                    className="nav-logo" 
                  />
                </Link>
            </div>

            {/* Mobile Right Icons */}
            <div className="nav-right-mobile small-screen">
              <Link href="/catalog" aria-label="Search Catalog" className="nav-icon">
                <HiOutlineMagnifyingGlass size={iconSize} color={iconColor} />
              </Link>
              <Link href="/wishlist" aria-label="Wishlist" className="nav-icon relative">
                <HiOutlineHeart size={iconSize} color={iconColor} />
                {wishlistCount > 0 && <span className="absolute -top-1 -right-2 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">{wishlistCount}</span>}
              </Link>
              <button type="button" onClick={onCartClick} aria-label="Shopping Bag" className="nav-icon relative">
                <HiOutlineShoppingCart size={iconSize} color={iconColor} />
                {cartCount > 0 && <span className="absolute -top-1 -right-2 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">{cartCount}</span>}
              </button>
            </div>

            {/* Desktop Right Icons */}
            <div className="nav-right large-screen">

              {/* --- 5. ADDED CONDITIONAL ADMIN LINK --- */}
              {user && user.isAdmin && (
                <a 
                  href={`${MEDUSA_URL}/app`}
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="nav-icon admin-link" 
                  title="Admin Panel"
                >
                  <Shield size={iconSize - 2} color={iconColor} />
                </a>
              )}

              <Link href="/catalog" className="nav-icon" title="Search Catalog" aria-label="Search Catalog"><HiOutlineMagnifyingGlass size={iconSize} color={iconColor} /></Link>
              <Link href="/wishlist" className="nav-icon relative" aria-label="Wishlist">
                <HiOutlineHeart size={iconSize} color={iconColor} />
                {wishlistCount > 0 && <span className="absolute -top-1 -right-2 text-xs bg-red-600 text-white rounded-full h-5 w-5 flex items-center justify-center">{wishlistCount}</span>}
              </Link>

              {user ? (
                <ProfileDropdown
                  user={user}
                  open={profileOpen}
                  onOpen={() => setProfileOpen(true)}
                  onClose={() => setProfileOpen(false)}
                  onLogout={handleLogout}
                  wishlistCount={wishlistCount}
                />
              ) : (
                <Link href="/login" className="nav-icon flex items-center gap-2 text-white">
                  <HiOutlineUser size={iconSize} color={iconColor} />
                  <span className="hidden md:inline text-white">Login</span>
                </Link>
              )}
              
              <button type="button" onClick={onCartClick} aria-label="Shopping Bag" className="nav-icon relative cursor-pointer bg-transparent border-0">
                <HiOutlineShoppingCart size={iconSize} color={iconColor} />
                {cartCount > 0 && <span className="absolute -top-1 -right-2 text-xs bg-red-600 text-white rounded-full h-5 w-5 flex items-center justify-center">{cartCount}</span>}
              </button>
            </div>
          </nav>

          {/* Links container */}
          <div className="links large-screen jost-heading">
            <Link href="/about">ABOUT US</Link>
            <button
              type="button"
              aria-expanded={activeDropdown === "shop"}
              onMouseEnter={() => handleMouseEnter("shop")}
              onMouseLeave={handleMouseLeave}
              onClick={() => setActiveDropdown(activeDropdown === "shop" ? null : "shop")}
              className="text-white font-normal text-[0.7rem] px-[15px] py-[8px] tracking-[0.2em] uppercase transition-all duration-300 hover:text-[#FFE5E6] bg-transparent border-none cursor-pointer"
            >
              SHOP
            </button>
            <Link href="/rug-studio">RUG STUDIO</Link>
            <Link href="/services">SERVICES</Link>
            <Link href="/guide">GUIDE</Link>
            <Link href="/manufacturing">MANUFACTURING</Link>
            <button 
              type="button"
              aria-expanded={activeDropdown === "policies"}
              onMouseEnter={() => handleMouseEnter("policies")} 
              onMouseLeave={handleMouseLeave}
              onClick={() => setActiveDropdown(activeDropdown === "policies" ? null : "policies")}
              className="text-white font-normal text-[0.7rem] px-[15px] py-[8px] tracking-[0.2em] uppercase transition-all duration-300 hover:text-[#FFE5E6] bg-transparent border-none cursor-pointer"
            >
              POLICIES
            </button>
            <Link href="/contact">CONTACT</Link>
            <Link href="/blogs">BLOGS</Link>
            <Link href="/faqs">FAQS</Link>
          </div>
        </>
      ) : (
        /* Minimal Luxury Inner-Page Header (Rugberry / Jaipur Rugs inspired) */
        <div className="w-full bg-white text-[#1a1a1a] border-b border-black/[0.08]">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between px-4 sm:px-8 lg:px-12 h-16">
            {/* Mobile Hamburger */}
            <button type="button" className="lg:hidden p-1.5 -ml-1.5 text-[#1a1a1a]" onClick={toggleMenu} aria-label={menuOpen ? "Close menu" : "Menu"}>
              {menuOpen ? <HiXMark size={22} /> : <HiBars3 size={22} />}
            </button>

            {/* Left: Wordmark Only */}
            <Link href="/" className="shrink-0 group">
              <span className="font-display text-base sm:text-[21px] tracking-[0.22em] sm:tracking-[0.26em] text-[#1a1a1a] group-hover:text-[#7A0C13] transition-colors uppercase font-normal whitespace-nowrap">
                Safina Carpets
              </span>
            </Link>

            {/* Center: Curated Luxury Navigation */}
            <nav className="hidden lg:flex items-center gap-8 xl:gap-10 font-body text-[10.5px] uppercase tracking-[0.22em] text-[#333]">
              <button
                type="button"
                aria-expanded={activeDropdown === "shop"}
                onMouseEnter={() => handleMouseEnter("shop")}
                onMouseLeave={handleMouseLeave}
                onClick={() => setActiveDropdown(activeDropdown === "shop" ? null : "shop")}
                className="hover:text-[#7A0C13] transition-colors py-2 uppercase tracking-[0.22em] cursor-pointer bg-transparent border-none"
              >
                Shop
              </button>
              <Link href="/rug-studio" className="hover:text-[#7A0C13] transition-colors">
                Rug Studio
              </Link>
              <Link href="/manufacturing" className="hover:text-[#7A0C13] transition-colors">
                Craftsmanship
              </Link>
              <Link href="/services" className="hover:text-[#7A0C13] transition-colors">
                Services
              </Link>
              <Link href="/about" className="hover:text-[#7A0C13] transition-colors">
                About
              </Link>
            </nav>

            {/* Right: Minimal Utility Icons */}
            <div className="flex items-center gap-4 sm:gap-5 text-[#222]">
              <Link
                href="/appointment"
                className="hidden xl:inline-flex items-center gap-1.5 font-body text-[10px] uppercase tracking-[0.18em] text-[#555] hover:text-[#7A0C13] transition-colors pr-2 border-r border-black/10"
              >
                <HiOutlineCalendar size={15} />
                <span>Consultation</span>
              </Link>
              {user && user.isAdmin && (
                <a
                  href={`${MEDUSA_URL}/app`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex hover:text-[#7A0C13] transition-colors"
                  title="Admin Panel"
                >
                  <Shield size={17} />
                </a>
              )}
              <Link href="/catalog" className="hover:text-[#7A0C13] transition-colors" title="Search Catalog" aria-label="Search Catalog">
                <HiOutlineMagnifyingGlass size={18} />
              </Link>
              <Link href="/wishlist" className="relative hover:text-[#7A0C13] transition-colors" title="Wishlist" aria-label="Wishlist">
                <HiOutlineHeart size={18} />
                {wishlistCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#7A0C13] text-white text-[9px] rounded-full w-4 h-4 flex items-center justify-center">
                    {wishlistCount}
                  </span>
                )}
              </Link>
              {user ? (
                <div className="hidden sm:block">
                  <ProfileDropdown
                    user={user}
                    open={profileOpen}
                    onOpen={() => setProfileOpen(true)}
                    onClose={() => setProfileOpen(false)}
                    onLogout={handleLogout}
                    wishlistCount={wishlistCount}
                    darkText={true}
                  />
                </div>
              ) : (
                <Link href="/login" className="hidden sm:inline-flex hover:text-[#7A0C13] transition-colors" title="Account" aria-label="Account">
                  <HiOutlineUser size={18} />
                </Link>
              )}
              <button
                type="button"
                onClick={onCartClick}
                aria-label="Shopping Bag"
                className="relative hover:text-[#7A0C13] transition-colors cursor-pointer bg-transparent border-0"
                title="Bag"
              >
                <HiOutlineShoppingCart size={18} />
                {cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#7A0C13] text-white text-[9px] rounded-full w-4 h-4 flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      <AnimatePresence>
        {activeDropdown === "shop" && (
          <motion.div
            className="absolute left-1/2 top-[calc(100%-8px)] w-[92vw] max-w-[1080px] max-h-[70vh] overflow-y-auto bg-white text-[#1a1a1a] border border-black/10 border-t-2 border-t-[#7A0C13] rounded-b-2xl shadow-xl z-50 px-7 lg:px-10 py-6"
            onMouseEnter={() => handleMouseEnter("shop")}
            onMouseLeave={handleMouseLeave}
            initial={{ opacity: 0, y: -12, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: -12, x: "-50%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {/* Jaipur Rugs–Style 6-Column Grid (Sidebar + Colors + Size + Room/Shape + Material + Construction) */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8">
              {/* Left Sidebar Quick Links */}
              <div className="border-r border-black/10 pr-6 space-y-5">
                <div>
                  <h3 className="font-body text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1a1a1a] mb-3">
                    Rugs
                  </h3>
                  <ul className="space-y-1.5">
                    <li>
                      <Link href="/catalog?sort=newest" onClick={() => setActiveDropdown(null)} className="font-body text-[12px] text-[#555] hover:text-[#7A0C13] transition-colors block py-0.5">
                        New Arrival
                      </Link>
                    </li>
                    <li>
                      <Link href="/catalog" onClick={() => setActiveDropdown(null)} className="font-body text-[12px] text-[#555] hover:text-[#7A0C13] transition-colors block py-0.5">
                        View All Rugs
                      </Link>
                    </li>
                    <li>
                      <Link href="/catalog?sort=featured" onClick={() => setActiveDropdown(null)} className="font-body text-[12px] text-[#555] hover:text-[#7A0C13] transition-colors block py-0.5">
                        Bestsellers
                      </Link>
                    </li>
                    <li>
                      <Link href="/catalog?pattern=Traditional" onClick={() => setActiveDropdown(null)} className="font-body text-[12px] text-[#555] hover:text-[#7A0C13] transition-colors block py-0.5">
                        Heritage &amp; Antique
                      </Link>
                    </li>
                    <li>
                      <Link href="/rug-studio" onClick={() => setActiveDropdown(null)} className="font-body text-[12px] text-[#7A0C13] font-medium hover:underline block py-0.5">
                        Customize in Studio
                      </Link>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Column 1: COLORS */}
              <div>
                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Colors</h3>
                <ul className="space-y-1.5">
                  {megaMenuData.colors.map((color, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?color=${encodeURIComponent(color.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {color.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Column 2: SIZE */}
              <div>
                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Size</h3>
                <ul className="space-y-1.5">
                  {megaMenuData.sizes.map((size, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?size=${encodeURIComponent(size.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {size.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Column 3: ROOM & SHAPE */}
              <div>
                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Room</h3>
                <ul className="space-y-1.5 mb-5">
                  {megaMenuData.rooms.map((room, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?room=${encodeURIComponent(room.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {room.name}
                      </Link>
                    </li>
                  ))}
                </ul>

                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Shape</h3>
                <ul className="space-y-1.5">
                  {megaMenuData.shapes.map((shape, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?shape=${encodeURIComponent(shape.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {shape.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Column 4: MATERIAL */}
              <div>
                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Material</h3>
                <ul className="space-y-1.5">
                  {megaMenuData.materials.map((material, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?material=${encodeURIComponent(material.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {material.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Column 5: CONSTRUCTION / TECHNIQUE */}
              <div>
                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Construction</h3>
                <ul className="space-y-1.5 mb-5">
                  {megaMenuData.constructions.map((construction, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?category=${encodeURIComponent(construction.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {construction.name}
                      </Link>
                    </li>
                  ))}
                </ul>

                <h3 className="font-body text-[11px] uppercase tracking-[0.18em] text-[#7A0C13] font-semibold mb-3">Pattern</h3>
                <ul className="space-y-1.5">
                  {megaMenuData.patterns.map((pattern, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/catalog?pattern=${encodeURIComponent(pattern.name)}`}
                        onClick={() => setActiveDropdown(null)}
                        className="font-body text-[12px] text-[#444] hover:text-[#7A0C13] transition-colors block py-0.5"
                      >
                        {pattern.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeDropdown === "policies" && (
          <motion.div 
            className="mega-menu policies-mega" 
            onMouseEnter={() => handleMouseEnter("policies")} 
            onMouseLeave={handleMouseLeave}
            initial={{ opacity: 0, y: -20, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: -20, x: "-50%" }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            <div className="mega-section">
              <h3>OUR POLICIES</h3>
              <p className="text-[0.7rem] text-gray-500 mb-6 font-light tracking-widest uppercase">Transparency & Trust</p>
              <ul className="grid grid-cols-2 gap-x-12 gap-y-4">
                <li>
                  <Link href="/return-refund-policy" className="policy-link">
                    <span className="link-text">Return & Refund</span>
                    <span className="link-desc text-[0.6rem] block opacity-50 lowercase tracking-normal font-light">14-day returns &amp; easy exchanges</span>
                  </Link>
                </li>
                <li>
                  <Link href="/privacy-policy" className="policy-link">
                    <span className="link-text">Privacy Policy</span>
                    <span className="link-desc text-[0.6rem] block opacity-50 lowercase tracking-normal font-light">Your data security is our priority</span>
                  </Link>
                </li>
                <li>
                  <Link href="/shipping-policy" className="policy-link">
                    <span className="link-text">Shipping Policy</span>
                    <span className="link-desc text-[0.6rem] block opacity-50 lowercase tracking-normal font-light">Global delivery & tracking info</span>
                  </Link>
                </li>
                <li>
                  <Link href="/terms-conditions" className="policy-link">
                    <span className="link-text">Terms & Conditions</span>
                    <span className="link-desc text-[0.6rem] block opacity-50 lowercase tracking-normal font-light">The legal framework of our service</span>
                  </Link>
                </li>
              </ul>
            </div>
            <div className="mega-section flex items-center justify-center border-l border-gray-100 pl-12">
               <div className="text-center space-y-4 pt-4">
                  <div className="w-16 h-16 bg-[#860a0c]/5 rounded-full flex items-center justify-center mx-auto">
                    <Shield className="text-[#860a0c]" size={24} />
                  </div>
                  <h4 className="font-serif text-xl text-[#860a0c]">Secure Experience</h4>
                  <p className="text-xs text-gray-400 max-w-[200px] mx-auto font-light leading-relaxed">Shop with confidence. Our policies are designed to protect your investment in fine artistry.</p>
               </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      </header>

      {/* Premium Mobile Slide Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-[9998] lg:hidden"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", duration: 0.28, ease: "easeOut" }}
              className="fixed inset-y-0 left-0 w-[86vw] max-w-[360px] bg-white text-[#1a1a1a] z-[9999] lg:hidden flex flex-col shadow-2xl border-r border-black/10"
              aria-label="Mobile navigation"
            >
              {/* Header */}
              <div className="px-6 py-5 border-b border-black/8 flex items-center justify-between bg-[#faf8f6]">
                <div>
                  <p className="font-display text-lg tracking-[0.22em] uppercase text-[#1a1a1a]">
                    Safina Carpets
                  </p>
                  <p className="font-body text-[9px] uppercase tracking-[0.25em] text-[#7A0C13] mt-0.5">
                    Hand-Knotted Atelier
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-2 text-[#444] hover:text-[#7A0C13] transition-colors"
                >
                  <HiXMark size={22} />
                </button>
              </div>

              {/* Scrollable Navigation Links */}
              <nav className="flex-1 overflow-y-auto px-6 py-5 divide-y divide-black/6">
                {/* Expandable Shop Accordion */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => setMobileShopOpen((v) => !v)}
                    className="w-full flex items-center justify-between py-1.5 font-body text-xs uppercase tracking-[0.2em] text-[#1a1a1a] font-medium"
                  >
                    <span>Shop Collection</span>
                    <span className={`text-[10px] text-[#7A0C13] transition-transform ${mobileShopOpen ? "rotate-180" : ""}`}>
                      ▼
                    </span>
                  </button>
                  {mobileShopOpen && (
                    <div className="mt-3 pl-2 space-y-4 pb-2">
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href="/catalog"
                          onClick={() => setMenuOpen(false)}
                          className="px-3 py-1.5 bg-[#7A0C13] text-white text-[10px] uppercase tracking-wider"
                        >
                          All Rugs
                        </Link>
                        <Link
                          href="/catalog?sort=newest"
                          onClick={() => setMenuOpen(false)}
                          className="px-3 py-1.5 border border-black/15 text-[10px] uppercase tracking-wider text-[#333]"
                        >
                          New Arrivals
                        </Link>
                      </div>

                      {megaMenuData.sizes.length > 0 && (
                        <div>
                          <p className="text-[9px] uppercase tracking-[0.2em] text-[#7A0C13] font-semibold mb-1.5">
                            By Size
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {megaMenuData.sizes.map((sz) => (
                              <Link
                                key={sz.name}
                                href={`/catalog?size=${encodeURIComponent(sz.name)}`}
                                onClick={() => setMenuOpen(false)}
                                className="px-2.5 py-1 bg-[#faf8f6] border border-black/8 text-[11px] text-[#333]"
                              >
                                {sz.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {megaMenuData.shapes.length > 0 && (
                        <div>
                          <p className="text-[9px] uppercase tracking-[0.2em] text-[#7A0C13] font-semibold mb-1.5">
                            By Shape
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {megaMenuData.shapes.map((s) => (
                              <Link
                                key={s.name}
                                href={`/catalog?shape=${encodeURIComponent(s.name)}`}
                                onClick={() => setMenuOpen(false)}
                                className="px-2.5 py-1 bg-[#faf8f6] border border-black/8 text-[11px] text-[#333]"
                              >
                                {s.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {megaMenuData.rooms.length > 0 && (
                        <div>
                          <p className="text-[9px] uppercase tracking-[0.2em] text-[#7A0C13] font-semibold mb-1.5">
                            By Room
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {megaMenuData.rooms.map((r) => (
                              <Link
                                key={r.name}
                                href={`/catalog?room=${encodeURIComponent(r.name)}`}
                                onClick={() => setMenuOpen(false)}
                                className="px-2.5 py-1 bg-[#faf8f6] border border-black/8 text-[11px] text-[#333]"
                              >
                                {r.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {megaMenuData.colors.length > 0 && (
                        <div>
                          <p className="text-[9px] uppercase tracking-[0.2em] text-[#7A0C13] font-semibold mb-1.5">
                            By Color
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {megaMenuData.colors.map((c) => (
                              <Link
                                key={c.name}
                                href={`/catalog?color=${encodeURIComponent(c.name)}`}
                                onClick={() => setMenuOpen(false)}
                                className="px-2.5 py-1 bg-[#faf8f6] border border-black/8 text-[11px] text-[#333]"
                              >
                                {c.name}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {[
                  { href: "/rug-studio", label: "Rug Studio", highlight: true },
                  { href: "/visualizer", label: "Room Visualizer" },
                  { href: "/manufacturing", label: "Craftsmanship" },
                  { href: "/services", label: "Services" },
                  { href: "/appointment", label: "Book Consultation" },
                  { href: "/guide", label: "Rug Guide" },
                  { href: "/about", label: "About Us" },
                  { href: "/blogs", label: "Journal & Blogs" },
                  { href: "/faqs", label: "FAQs" },
                  { href: "/contact", label: "Contact" },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`block py-3.5 font-body text-xs uppercase tracking-[0.2em] transition-colors ${
                      item.highlight
                        ? "text-[#7A0C13] font-medium"
                        : "text-[#222] hover:text-[#7A0C13]"
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}

                {/* Expandable Policies Accordion */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => setMobilePoliciesOpen((v) => !v)}
                    className="w-full flex items-center justify-between py-1.5 font-body text-xs uppercase tracking-[0.2em] text-[#222]"
                  >
                    <span>Policies</span>
                    <span className={`text-[10px] text-[#7A0C13] transition-transform ${mobilePoliciesOpen ? "rotate-180" : ""}`}>
                      ▼
                    </span>
                  </button>
                  {mobilePoliciesOpen && (
                    <div className="mt-2 pl-3 space-y-2 pb-1">
                      <Link href="/return-refund-policy" onClick={() => setMenuOpen(false)} className="block py-1 text-xs text-[#555]">
                        Return &amp; Refund Policy
                      </Link>
                      <Link href="/shipping-policy" onClick={() => setMenuOpen(false)} className="block py-1 text-xs text-[#555]">
                        Shipping Policy
                      </Link>
                      <Link href="/privacy-policy" onClick={() => setMenuOpen(false)} className="block py-1 text-xs text-[#555]">
                        Privacy Policy
                      </Link>
                      <Link href="/terms-conditions" onClick={() => setMenuOpen(false)} className="block py-1 text-xs text-[#555]">
                        Terms &amp; Conditions
                      </Link>
                    </div>
                  )}
                </div>
              </nav>

              {/* Footer: Account & Wishlist */}
              <div className="p-5 border-t border-black/8 bg-[#faf8f6] space-y-3">
                {user ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-[#7A0C13] text-white flex items-center justify-center font-display text-base shrink-0">
                        {user.name?.charAt(0).toUpperCase() || "S"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#1a1a1a] truncate">{user.name}</p>
                        <p className="text-[10px] text-[#666] truncate">{user.email}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        href="/profile"
                        onClick={() => setMenuOpen(false)}
                        className="py-2 text-center border border-black/15 bg-white text-[10px] uppercase tracking-wider text-[#1a1a1a]"
                      >
                        My Account
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          handleLogout();
                        }}
                        className="py-2 text-center border border-[#7A0C13]/30 text-[10px] uppercase tracking-wider text-[#7A0C13]"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="w-full py-3 bg-[#1a1a1a] text-white flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.2em]"
                  >
                    <HiOutlineUser size={16} />
                    Sign In / Register
                  </Link>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
export default Navbar;

