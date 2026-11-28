"use client";
import React, { useEffect, useState, useContext, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Heart, ShoppingBag, X, SlidersHorizontal, Search, ChevronDown, Check } from "lucide-react";
import { CartContext } from "../../context/CartContext";
import { WishlistContext } from "../../context/WishlistContext";
import { CurrencyContext } from "../../context/CurrencyContext";
import { motion, AnimatePresence } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/dist/ScrollTrigger";

import Image from "next/image";
import { getTransformedThumbnailUrl } from "../../lib/cloudinary";
import { formatLuxuryRugTitle } from "../../lib/rug-title";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const PRICE_BRACKETS = [
  { label: "Under ₹15,000", min: 0, max: 15000 },
  { label: "₹15,000 - ₹50,000", min: 15000, max: 50000 },
  { label: "₹50,000 - ₹1,00,000", min: 50000, max: 100000 },
  { label: "Over ₹1,00,000", min: 100000, max: Infinity },
];

function normalizeToken(val) {
  return String(val || "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const COLOR_SYNONYMS = {
  gray: ["grey", "gray", "grayish", "charcoal", "silver"],
  grey: ["grey", "gray", "grayish", "charcoal", "silver"],
  grayish: ["grey", "gray", "grayish", "silver"],
  maroon: ["maroon", "red", "burgundy", "crimson", "wine"],
  "light maroon": ["maroon", "red", "pink", "rose", "burgundy"],
  white: ["white", "ivory", "beige", "cream", "off white", "half white"],
  "half white": ["white", "ivory", "beige", "cream", "off white", "half white"],
  "ivory white": ["ivory", "white", "beige", "cream"],
  ivory: ["ivory", "white", "beige", "cream"],
  "multi color": ["multi", "multicolor", "multi color"],
  multi: ["multi", "multicolor", "multi color"],
};

function matchesToken(candidate, queryVal, key = "") {
  const c = normalizeToken(candidate);
  const q = normalizeToken(queryVal);
  if (!c || !q) return false;
  if (c === q) return true;
  if (key === "color") {
    const syns = COLOR_SYNONYMS[q];
    if (syns && syns.some((s) => c === s || c.includes(s))) return true;
  }
  // Support compact forms like "2x3ft" vs "2x3 ft" or "3x5" vs "3x5 ft"
  const cCompact = c.replace(/\s+/g, "").replace(/ft$/i, "");
  const qCompact = q.replace(/\s+/g, "").replace(/ft$/i, "");
  return cCompact === qCompact || c.includes(q) || q.includes(c);
}

const FilterSection = ({ title, filterKey = "", options, selectedValues = [], onChange, defaultExpanded = false }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!options || options.length === 0) return null;

  const displayOptions = expanded ? options : options.slice(0, 8);

  return (
    <div className="space-y-4">
      <h3 className="font-body text-[10px] uppercase tracking-[0.28em] text-shibumi-black/60 border-b border-shibumi-black/8 pb-3">
        {title}
      </h3>
      <div className="flex flex-col gap-2.5">
        {displayOptions.map((option) => {
          const checked =
            filterKey === "price"
              ? selectedValues.some((v) => v === option.name)
              : selectedValues.some((v) => matchesToken(option.name, v, filterKey));
          return (
            <label key={option.name} className="flex items-center gap-3 cursor-pointer group">
              <div
                className={`w-4 h-4 border flex items-center justify-center transition-colors shrink-0 ${
                  checked
                    ? "bg-shibumi-maroon border-shibumi-maroon"
                    : "border-shibumi-black/25 group-hover:border-shibumi-black"
                }`}
              >
                {checked && <Check size={12} className="text-white" />}
              </div>
              <input
                type="checkbox"
                className="sr-only"
                checked={checked}
                onChange={() => onChange(option.name)}
              />
              <span
                className={`font-body text-[10px] uppercase tracking-widest ${
                  checked
                    ? "text-shibumi-black font-semibold"
                    : "text-shibumi-black/65 group-hover:text-shibumi-black"
                }`}
              >
                {option.name} <span className="text-shibumi-black/40">({option.count})</span>
              </span>
            </label>
          );
        })}
      </div>
      {options.length > 8 && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="text-shibumi-maroon font-body text-[10px] uppercase tracking-widest hover:underline text-left mt-1 block transition-all cursor-pointer"
        >
          {expanded ? "Show Less" : `Show All (${options.length})`}
        </button>
      )}
    </div>
  );
};

const ProductCard = ({ product, index = 0, handleWishlistToggle, addToCart, isItemInWishlist }) => {
  const { getPrice, selectedRegion } = useContext(CurrencyContext);
  const { price, symbol } = getPrice(product);
  const cardRef = useRef(null);
  const { luxuryTitle } = formatLuxuryRugTitle(product.name, product.metadata);
  const techniqueLabel = product.metadata?.technique || product.technique || "Hand-Knotted";
  const materialLabel = product.metadata?.material || product.material || "Wool";
  const saved = isItemInWishlist(product._id);

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="group relative flex flex-col bg-white overflow-hidden border border-black/[0.04] hover:border-shibumi-maroon/25 transition-all duration-500"
    >
      {/* Card Visual Frame (buttons live outside Link for valid accessible HTML) */}
      <div className="relative aspect-[3/4] overflow-hidden bg-shibumi-light-gray">
        <Link href={`/purchase/${product._id}`} className="block w-full h-full relative">
          <Image
            src={getTransformedThumbnailUrl(product.imageUrl)}
            alt={luxuryTitle || product.name}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-[1.5s] ease-out group-hover:scale-105"
            priority={index < 4}
            loading={index < 6 ? "eager" : "lazy"}
          />
          <div className="absolute inset-0 bg-shibumi-black/0 group-hover:bg-shibumi-black/15 transition-all duration-500" />
          {product.isSoldOut ? (
            <span className="absolute top-4 left-4 z-10 bg-shibumi-black/90 text-white px-3 py-1.5 text-[10px] font-body uppercase tracking-[0.2em]">
              Sold Out
            </span>
          ) : (
            product.discountPercent > 0 && (
              <span className="absolute top-4 left-4 z-10 bg-shibumi-maroon text-white px-2.5 py-1 text-[10px] font-body font-medium tracking-wider">
                -{product.discountPercent}%
              </span>
            )
          )}
        </Link>

        {/* Wishlist Heart */}
        <button
          type="button"
          onClick={() => handleWishlistToggle(product)}
          aria-label={saved ? `Remove ${luxuryTitle} from wishlist` : `Save ${luxuryTitle} to wishlist`}
          className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 z-10 bg-white/95 backdrop-blur-md p-2 sm:p-2.5 rounded-sm shadow-sm hover:bg-shibumi-maroon hover:text-white transition-all duration-300 opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
        >
          <Heart size={14} className={saved ? "fill-shibumi-maroon text-shibumi-maroon" : ""} />
        </button>

        {/* Quick Add */}
        <div className="absolute inset-x-2.5 bottom-2.5 sm:inset-x-4 sm:bottom-4 z-10 transition-all duration-300 opacity-100 md:translate-y-3 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100">
          <button
            type="button"
            disabled={product.isSoldOut}
            onClick={() => !product.isSoldOut && addToCart(product)}
            className={`w-full backdrop-blur-sm py-2 sm:py-3.5 rounded-sm font-body text-[9px] sm:text-[10px] uppercase tracking-wider sm:tracking-widest transition-colors flex items-center justify-center gap-1.5 sm:gap-2 border border-shibumi-black/10 shadow-sm ${
              product.isSoldOut
                ? "bg-gray-200/95 text-gray-500 cursor-not-allowed"
                : "bg-white/95 text-shibumi-black hover:bg-shibumi-maroon hover:text-white cursor-pointer"
            }`}
          >
            <ShoppingBag size={13} /> {product.isSoldOut ? "Sold Out" : "Add to Bag"}
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-6 flex flex-col flex-grow space-y-1.5 sm:space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
          <span className="font-body text-[9px] sm:text-[10px] uppercase tracking-[0.16em] sm:tracking-[0.2em] text-shibumi-maroon truncate">
            {product.size}
          </span>
          <div className="flex flex-col items-end shrink-0">
            {price > 0 && product.originalPrice > price ? (
              <div className="flex flex-col items-end">
                <span className="font-body text-[10px] sm:text-xs text-shibumi-dark-gray/45 line-through tabular-nums">
                  {symbol}
                  {product.originalPrice.toLocaleString(selectedRegion?.locale || "en-IN")}
                </span>
                <p className="font-body text-xs sm:text-sm font-medium text-shibumi-maroon tabular-nums">
                  {symbol}
                  {price.toLocaleString(selectedRegion?.locale || "en-IN")}
                </p>
              </div>
            ) : (
              <p className="font-body text-xs sm:text-sm font-medium text-shibumi-black tabular-nums">
                {price > 0
                  ? `${symbol}${price.toLocaleString(selectedRegion?.locale || "en-IN")}`
                  : "Price on Request"}
              </p>
            )}
            <span className="hidden sm:inline text-[9px] uppercase tracking-tighter text-shibumi-dark-gray/50">
              Inclusive of all taxes
            </span>
          </div>
        </div>
        <h3
          className="font-display text-sm sm:text-xl text-shibumi-black leading-snug group-hover:text-shibumi-maroon transition-colors truncate"
          title={product.name}
        >
          <Link href={`/purchase/${product._id}`}>{luxuryTitle}</Link>
        </h3>
        <div className="hidden sm:flex items-center text-[10px] uppercase tracking-widest text-shibumi-dark-gray/60 truncate">
          <span>{techniqueLabel}</span>
          <span className="mx-2 w-1 h-1 bg-shibumi-maroon/30 rounded-full shrink-0" />
          <span>{materialLabel}</span>
          <span className="mx-2 w-1 h-1 bg-shibumi-maroon/30 rounded-full shrink-0" />
          <span>{product.size}</span>
        </div>
      </div>
    </motion.div>
  );
};

const CatalogNew = () => {
  const [allProducts, setAllProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filters, setFilters] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [availableFilters, setAvailableFilters] = useState({
    size: [],
    color: [],
    price: [],
    shape: [],
    pattern: [],
    material: [],
    category: [],
    room: [],
    construction: [],
  });

  const searchParams = useSearchParams();
  const router = useRouter();
  const { addToCart } = useContext(CartContext);
  const { addToWishlist, removeFromWishlist, isItemInWishlist } = useContext(WishlistContext);

  useEffect(() => {
    const fetchAllProducts = async () => {
      try {
        const { fetchProducts } = await import("../../services/productService");
        const data = await fetchProducts("reg_01KRQKQ7G3BFCGV3NT7HT91ZJA");
        setAllProducts(data);

        const counts = {
          category: {},
          material: {},
          color: {},
          size: {},
          shape: {},
          pattern: {},
          room: {},
          construction: {},
          price: {},
        };

        data.forEach((p) => {
          try {
            if (p?.category) counts.category[p.category] = (counts.category[p.category] || 0) + 1;

            const mat = p?.metadata?.material || p?.material;
            if (mat) counts.material[mat] = (counts.material[mat] || 0) + 1;

            if (p?.size) {
              const cleanSize = String(p.size).replace(/\s*ft\.?$/i, "").trim();
              if (cleanSize) counts.size[cleanSize] = (counts.size[cleanSize] || 0) + 1;
            }

            const tech = p?.metadata?.technique || p?.technique;
            if (tech) counts.construction[tech] = (counts.construction[tech] || 0) + 1;

            const shape = p?.metadata?.shape || p?.shape;
            if (shape && typeof shape === "string")
              counts.shape[shape] = (counts.shape[shape] || 0) + 1;

            const pattern = p?.metadata?.pattern || p?.pattern;
            if (pattern && typeof pattern === "string")
              counts.pattern[pattern] = (counts.pattern[pattern] || 0) + 1;

            const rooms = Array.isArray(p?.rooms) ? p.rooms : [];
            rooms.forEach((r) => {
              if (r) counts.room[r] = (counts.room[r] || 0) + 1;
            });

            const colorsRaw =
              Array.isArray(p?.colors) && p.colors.length > 0
                ? p.colors
                : Array.isArray(p?.metadata?.colors)
                ? p.metadata.colors
                : typeof p?.metadata?.colors === "string"
                ? p.metadata.colors.split(/[,/]+/).map((s) => s.trim())
                : p?.color
                ? [p.color]
                : [];
            colorsRaw.forEach((c) => {
              if (c) counts.color[c] = (counts.color[c] || 0) + 1;
            });

            PRICE_BRACKETS.forEach((bracket) => {
              if (p?.price >= bracket.min && p?.price < bracket.max) {
                counts.price[bracket.label] = (counts.price[bracket.label] || 0) + 1;
              }
            });
          } catch (e) {
            console.error("Error parsing product filters:", p, e);
          }
        });

        const formatOptions = (countObj) =>
          Object.entries(countObj)
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count);

        setAvailableFilters({
          size: formatOptions(counts.size),
          color: formatOptions(counts.color),
          price: PRICE_BRACKETS.filter((b) => counts.price[b.label]).map((b) => ({
            name: b.label,
            count: counts.price[b.label],
          })),
          shape: formatOptions(counts.shape),
          pattern: formatOptions(counts.pattern),
          material: formatOptions(counts.material),
          category: formatOptions(counts.category),
          room: formatOptions(counts.room),
          construction: formatOptions(counts.construction),
        });
      } catch (err) {
        console.error("Error fetching products:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchAllProducts();
  }, []);

  useEffect(() => {
    const urlFilters = {};
    let urlSortBy = "default";
    let urlQ = "";

    if (searchParams) {
      for (const [key, value] of searchParams.entries()) {
        if (key === "sort") urlSortBy = value;
        else if (key === "q") urlQ = value;
        else if (value.includes("|")) urlFilters[key] = value.split("|").filter(Boolean);
        else if (key === "price") urlFilters[key] = value ? [value] : [];
        else urlFilters[key] = value.split(",").filter(Boolean);
      }
    }

    setFilters(urlFilters);
    setSortBy(urlSortBy);
    setSearchQuery(urlQ);
  }, [searchParams]);

  const filteredAndSortedProducts = useMemo(() => {
    let filtered = [...allProducts];

    // Free-text search across title, description, material, pattern, technique, color, room, size
    const q = normalizeToken(searchQuery);
    if (q) {
      filtered = filtered.filter((p) => {
        const haystack = normalizeToken(
          [
            p.name,
            p.category,
            p.material,
            p.technique,
            p.pattern,
            p.shape,
            p.size,
            ...(p.colors || []),
            ...(p.rooms || []),
            p.description,
          ].join(" ")
        );
        return haystack.includes(q);
      });
    }

    Object.entries(filters).forEach(([key, values]) => {
      if (!values || values.length === 0) return;

      filtered = filtered.filter((product) => {
        if (key === "price") {
          return values.some((val) => {
            const bracket = PRICE_BRACKETS.find((b) => b.label === val);
            return bracket && product.price >= bracket.min && product.price < bracket.max;
          });
        }

        let productValues = [];
        if (key === "color") {
          productValues = [
            ...(Array.isArray(product.colors)
              ? product.colors
              : [product?.metadata?.color || product?.color]),
            product?.name,
          ];
        } else if (key === "room") {
          productValues = Array.isArray(product.rooms) ? product.rooms : [];
        } else if (key === "construction" || key === "technique") {
          productValues = [product?.metadata?.technique || product?.technique, product?.category];
        } else if (key === "category") {
          productValues = [product?.category, product?.metadata?.technique, product?.technique];
        } else if (key === "pattern") {
          productValues = [product?.metadata?.pattern || product?.pattern, product?.name];
        } else if (["shape", "material"].includes(key)) {
          productValues = [product?.metadata?.[key] || product?.[key]];
        } else {
          productValues = [product?.[key]];
        }

        return values.some((v) => productValues.some((pv) => matchesToken(pv, v, key)));
      });
    });

    if (sortBy === "newest" || sortBy === "featured") {
      filtered.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } else if (sortBy === "price-asc") {
      filtered.sort((a, b) => a.price - b.price);
    } else if (sortBy === "price-desc") {
      filtered.sort((a, b) => b.price - a.price);
    } else if (sortBy === "name-asc") {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "discounted") {
      filtered = filtered.filter((p) => {
        if (p.discountPercent > 0 || (p.originalPrice > 0 && p.originalPrice > p.price)) {
          return true;
        }
        const variant = p.variants?.[0];
        const orig = Number(variant?.calculated_price?.original_amount || variant?.original_price || 0);
        const calc = Number(variant?.calculated_price?.calculated_amount || variant?.calculated_price || 0);
        return orig > calc && calc > 0;
      });
    }

    return filtered;
  }, [allProducts, filters, searchQuery, sortBy]);

  const syncUrlParams = (nextFilters, nextSort, nextQ) => {
    const params = new URLSearchParams();
    Object.entries(nextFilters).forEach(([k, v]) => {
      if (v && v.length > 0) params.set(k, v.join("|"));
    });
    if (nextSort && nextSort !== "default") params.set("sort", nextSort);
    if (nextQ && nextQ.trim()) params.set("q", nextQ.trim());
    const qs = params.toString();
    router.push(qs ? `?${qs}` : "/catalog");
  };

  const handleFilterChange = (key, value) => {
    const newFilters = { ...filters };
    let current = newFilters[key] || [];
    const exists =
      key === "price"
        ? current.some((v) => v === value)
        : current.some((v) => matchesToken(v, value, key));
    if (exists) {
      current =
        key === "price"
          ? current.filter((v) => v !== value)
          : current.filter((v) => !matchesToken(v, value, key));
    } else {
      current = [...current, value];
    }

    if (current.length > 0) newFilters[key] = current;
    else delete newFilters[key];

    syncUrlParams(newFilters, sortBy, searchQuery);
  };

  const handleSortChange = (value) => {
    setSortBy(value);
    syncUrlParams(filters, value, searchQuery);
  };

  const clearFilters = () => {
    setSortBy("default");
    setSearchQuery("");
    router.push("/catalog");
  };

  const handleWishlistToggle = (product) => {
    isItemInWishlist(product._id) ? removeFromWishlist(product._id) : addToWishlist(product);
  };

  const FILTER_SECTIONS = [
    { title: "Size (Ft.)", key: "size" },
    { title: "Color", key: "color", defaultExpanded: true },
    { title: "Shape", key: "shape", defaultExpanded: true },
    { title: "Room", key: "room", defaultExpanded: true },
    { title: "Price Range", key: "price", defaultExpanded: true },
    { title: "Material", key: "material", defaultExpanded: true },
    { title: "Weave / Technique", key: "construction", defaultExpanded: true },
  ];

  const hasActiveFilters = Object.keys(filters).length > 0 || searchQuery.trim().length > 0;

  return (
    <div className="bg-shibumi-white min-h-screen pt-10 md:pt-14 pb-20 md:pb-28">
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8 lg:px-12">
        {/* Atelier Catalog Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 md:mb-14 space-y-4">
          <span className="font-body text-[10px] uppercase tracking-[0.4em] text-shibumi-maroon">
            The Atelier Collection
          </span>
          <h1 className="font-display text-4xl md:text-6xl text-shibumi-black tracking-tight leading-tight">
            Curated <span className="italic">Masterpieces</span>
          </h1>
          <p className="font-body text-xs md:text-sm text-shibumi-dark-gray/70 tracking-wider max-w-lg mx-auto leading-relaxed">
            Hand-knotted with generational expertise, 100% natural organic dyes, and timeless Mughal artistry.
          </p>

          {/* Search Input */}
          <div className="max-w-md mx-auto pt-3">
            <div className="relative flex items-center border border-black/15 bg-white focus-within:border-shibumi-maroon transition-colors">
              <Search size={15} className="ml-4 text-black/40 shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by weave, colour, material, size..."
                aria-label="Search rugs"
                className="w-full px-3 py-3 text-xs font-body text-shibumi-black placeholder:text-black/40 bg-transparent focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="mr-3 text-black/40 hover:text-shibumi-maroon cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block w-56 shrink-0 space-y-10 sticky top-24 h-[calc(100dvh-7rem)] pb-12 overflow-y-auto pr-4 custom-scrollbar">
            <div className="flex justify-between items-center pb-4 border-b border-shibumi-black/10">
              <h2 className="font-body text-[10px] uppercase tracking-[0.3em] font-semibold text-shibumi-black">
                Filter By
              </h2>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[10px] uppercase tracking-widest text-shibumi-maroon hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
            {FILTER_SECTIONS.map(({ title, key, defaultExpanded }) => (
              <FilterSection
                key={key}
                title={title}
                filterKey={key}
                options={availableFilters[key]}
                selectedValues={filters[key]}
                defaultExpanded={Boolean(defaultExpanded)}
                onChange={(val) => handleFilterChange(key, val)}
              />
            ))}
          </aside>

          {/* Product Grid */}
          <div className="flex-grow w-full">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-8 border-b border-shibumi-black/10 pb-5">
              <p className="font-body text-[10px] uppercase tracking-widest text-shibumi-dark-gray/70">
                {isLoading
                  ? "Loading curated pieces..."
                  : `Showing ${filteredAndSortedProducts.length} ${
                      filteredAndSortedProducts.length === 1 ? "Result" : "Results"
                    }`}
              </p>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <select
                    value={sortBy}
                    onChange={(e) => handleSortChange(e.target.value)}
                    aria-label="Sort rugs"
                    className="appearance-none bg-white border border-shibumi-black/20 px-4 sm:px-6 py-2.5 rounded-none font-body text-[10px] uppercase tracking-widest outline-none focus:border-shibumi-maroon transition-colors cursor-pointer pr-10"
                  >
                    <option value="default">Sort: Curated</option>
                    <option value="featured">Featured</option>
                    <option value="newest">Newest First</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A to Z</option>
                  </select>
                  <ChevronDown
                    size={14}
                    className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-shibumi-black/50"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(true)}
                  className="lg:hidden flex items-center gap-2 px-4 py-2.5 border border-shibumi-black/20 rounded-none font-body text-[10px] uppercase tracking-widest hover:bg-shibumi-black hover:text-white transition-all cursor-pointer"
                >
                  <SlidersHorizontal size={14} /> Filters
                </button>
              </div>
            </div>

            {/* Active Filter Chips */}
            {Object.keys(filters).length > 0 && (
              <div className="flex flex-wrap gap-2 mb-8">
                {Object.entries(filters).flatMap(([key, values]) =>
                  values.map((val) => (
                    <div
                      key={`${key}-${val}`}
                      className="flex items-center gap-2 bg-shibumi-light-gray px-4 py-2 rounded-full border border-shibumi-black/10"
                    >
                      <span className="font-body text-[9px] uppercase tracking-widest">{val}</span>
                      <button
                        type="button"
                        onClick={() => handleFilterChange(key, val)}
                        aria-label={`Remove filter ${val}`}
                        className="text-shibumi-black/50 hover:text-shibumi-maroon cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {isLoading ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 lg:gap-10">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="space-y-6 animate-pulse">
                    <div className="aspect-[3/4] bg-shibumi-light-gray" />
                    <div className="h-4 bg-shibumi-light-gray w-1/4" />
                    <div className="h-7 bg-shibumi-light-gray w-3/4" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 lg:gap-8">
                  <AnimatePresence mode="popLayout">
                    {filteredAndSortedProducts.map((product, idx) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        index={idx}
                        handleWishlistToggle={handleWishlistToggle}
                        addToCart={addToCart}
                        isItemInWishlist={isItemInWishlist}
                      />
                    ))}
                  </AnimatePresence>
                </div>
                {filteredAndSortedProducts.length === 0 && (
                  <div className="py-24 text-center bg-shibumi-light-gray/30 border border-dashed border-shibumi-black/10 px-6">
                    <h3 className="font-display text-4xl text-shibumi-black mb-4">
                      No matches found
                    </h3>
                    <p className="font-body text-sm text-shibumi-dark-gray/70 mb-8 max-w-md mx-auto">
                      Refine your search or clear filters to explore our full handmade rug collection.
                    </p>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="px-10 py-4 bg-shibumi-black text-white rounded-none font-body text-[10px] uppercase tracking-widest hover:bg-shibumi-maroon transition-all cursor-pointer"
                    >
                      Clear All Filters
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      <AnimatePresence>
        {isMobileFilterOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileFilterOpen(false)}
              className="fixed inset-0 bg-shibumi-black/60 backdrop-blur-sm z-[100]"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-[85%] max-w-sm bg-white z-[101] p-8 overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-10">
                <h2 className="font-display text-3xl text-shibumi-black">Filters</h2>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  aria-label="Close filters"
                  className="p-1 cursor-pointer"
                >
                  <X size={22} />
                </button>
              </div>
              <div className="space-y-10">
                {FILTER_SECTIONS.map(({ title, key, defaultExpanded }) => (
                  <FilterSection
                    key={key}
                    title={title}
                    filterKey={key}
                    options={availableFilters[key]}
                    selectedValues={filters[key]}
                    defaultExpanded={Boolean(defaultExpanded)}
                    onChange={(val) => handleFilterChange(key, val)}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => {
                    clearFilters();
                    setIsMobileFilterOpen(false);
                  }}
                  className="w-full py-4 border border-shibumi-black/20 font-body text-[10px] uppercase tracking-widest hover:bg-shibumi-black hover:text-white transition-all cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CatalogNew;
