"use client";
import React, { useState, useEffect, useContext, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Heart,
  ShoppingBag,
  Minus,
  Plus,
  Camera,
  AlertTriangle,
  ChevronDown,
  Award,
  Truck,
  ShieldCheck,
  X,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Palette,
  Ruler,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { CartContext } from "../../context/CartContext";
import { WishlistContext } from "../../context/WishlistContext";
import { AuthContext } from "../../context/AuthContext";
import { CurrencyContext } from "../../context/CurrencyContext";
import { motion, AnimatePresence, useMotionValue, useSpring, useMotionTemplate } from "framer-motion";
import { getTransformedGalleryUrl, getTransformedThumbnailUrl } from "../../lib/cloudinary";
import { formatLuxuryRugTitle } from "../../lib/rug-title";
import EtsyReviewsSection from "../../components/Reviews/EtsyReviewsSection";

const RECENTLY_VIEWED_KEY = "safina_recently_viewed";

const AccordionItem = ({ title, content, isOpen, onClick }) => (
  <div className="border-b border-shibumi-black/10">
    <button
      type="button"
      className="flex justify-between items-center w-full py-4 text-left group"
      onClick={onClick}
    >
      <span className="font-display text-lg text-shibumi-black group-hover:text-shibumi-maroon transition-colors">
        {title}
      </span>
      <ChevronDown
        className={`w-4 h-4 text-shibumi-black/40 transition-transform duration-300 ${
          isOpen ? "transform rotate-180 text-shibumi-maroon" : ""
        }`}
      />
    </button>
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className="overflow-hidden"
        >
          <div className="pb-5 font-body text-shibumi-dark-gray/80 leading-relaxed text-sm whitespace-pre-line">
            {content}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </div>
);

export const Purchase = ({ initialProduct = null }) => {
  const { productId } = useParams();
  const router = useRouter();
  const { addToCart, cartItems } = useContext(CartContext);
  const { addToWishlist, removeFromWishlist, isItemInWishlist } = useContext(WishlistContext);
  const { user } = useContext(AuthContext);
  const { getPrice, selectedRegion } = useContext(CurrencyContext);

  const [product, setProduct] = useState(() => initialProduct || null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [isLoading, setIsLoading] = useState(!initialProduct);
  const [selectedImage, setSelectedImage] = useState(() => {
    if (!initialProduct) return "";
    return initialProduct.images && initialProduct.images.length > 0
      ? initialProduct.images[0]
      : initialProduct.imageUrl || "";
  });
  const [selectedSize, setSelectedSize] = useState(initialProduct?.size || "Standard");
  const [selectedColor, setSelectedColor] = useState(initialProduct?.color || "Default");
  const [quantity, setQuantity] = useState(1);
  const [openAccordion, setOpenAccordion] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [isLightboxZoomed, setIsLightboxZoomed] = useState(false);

  const springConfig = { damping: 30, stiffness: 100, mass: 0.5 };
  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(50);
  const smoothX = useSpring(mouseX, springConfig);
  const smoothY = useSpring(mouseY, springConfig);
  const transformOrigin = useMotionTemplate`${smoothX}% ${smoothY}%`;

  const lbMouseX = useMotionValue(50);
  const lbMouseY = useMotionValue(50);
  const lbSmoothX = useSpring(lbMouseX, springConfig);
  const lbSmoothY = useSpring(lbMouseY, springConfig);
  const lbTransformOrigin = useMotionTemplate`${lbSmoothX}% ${lbSmoothY}%`;

  const toggleVisualizer = () => {
    router.push(`/visualizer?rugUrl=${encodeURIComponent(selectedImage)}`);
  };

  const openInRugStudio = () => {
    const activeImg = selectedImage || product?.imageUrl || "";
    const { luxuryTitle } = formatLuxuryRugTitle(product?.name, product?.metadata);
    const params = new URLSearchParams();
    if (activeImg) params.set("imageUrl", activeImg);
    if (luxuryTitle) params.set("name", luxuryTitle);
    router.push(`/rug-studio?${params.toString()}`);
  };

  const toggleAccordion = (index) =>
    setOpenAccordion(openAccordion === index ? null : index);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      requestAnimationFrame(() => window.scrollTo(0, 0));
    }
  }, [productId]);

  useEffect(() => {
    if (initialProduct && (initialProduct.id === productId || initialProduct._id === productId)) {
      return;
    }

    const fetchProduct = async () => {
      try {
        setIsLoading(true);
        const { fetchProductById } = await import("../../services/productService");
        const data = await fetchProductById(productId);
        setProduct(data);

        const imageUrl =
          data.images && data.images.length > 0 ? data.images[0] : data.imageUrl;
        setSelectedImage(imageUrl);
        setSelectedSize(data.size || "Standard");
        setSelectedColor(data.color || "Default");
      } catch (err) {
        console.error("Error fetching product:", err);
        setProduct(null);
      } finally {
        setIsLoading(false);
      }
    };
    fetchProduct();
    window.scrollTo(0, 0);
  }, [productId, initialProduct]);

  // Track Recently Viewed + load Related Rugs
  useEffect(() => {
    if (!product?.id) return;

    if (typeof window !== "undefined") {
      try {
        const stored = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_KEY) || "[]");
        const existing = Array.isArray(stored) ? stored : [];
        const compact = {
          id: product.id,
          _id: product.id,
          name: product.name,
          imageUrl: product.imageUrl || product.image || product.images?.[0],
          category: product.category,
          price: product.price,
          metadata: product.metadata,
        };
        const updated = [compact, ...existing.filter((p) => p.id !== product.id)].slice(0, 8);
        localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(updated));
        setRecentlyViewed(updated.filter((p) => p.id !== product.id).slice(0, 4));
      } catch {}
    }

    let cancelled = false;
    import("../../services/productService")
      .then(({ fetchProducts }) => fetchProducts())
      .then((all) => {
        if (cancelled) return;
        const others = (all || []).filter((p) => p.id !== product.id);
        // Prioritize matching category, material, or pattern
        const scored = others
          .map((p) => {
            let score = 0;
            if (p.category && p.category === product.category) score += 3;
            if (p.material && p.material === product.material) score += 2;
            if (p.pattern && p.pattern === product.pattern) score += 1;
            return { p, score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((entry) => entry.p);
        setRelatedProducts(scored);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [product?.id]);

  // Match selected size to variant for dynamic per-size pricing & variant_id
  const activeVariant = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return null;
    const match = product.variants.find(
      (v) =>
        v.title?.toLowerCase() === selectedSize?.toLowerCase() ||
        v.options?.some((o) => o.value?.toLowerCase() === selectedSize?.toLowerCase())
    );
    return match || product.variants[0];
  }, [product, selectedSize]);

  // Truthful inventory check: only enforce finite limit when Medusa manage_inventory is enabled
  const trackedInventory =
    activeVariant?.manage_inventory && typeof activeVariant?.inventory_quantity === "number"
      ? activeVariant.inventory_quantity
      : null;

  const availableStockForAdding = useMemo(() => {
    if (!product) return 0;
    if (trackedInventory === null) return 99;
    const itemInCart = cartItems.find((item) => item.variant_id === activeVariant?.id || item.product_id === product.id);
    const cartQuantity = itemInCart ? itemInCart.quantity : 0;
    return Math.max(0, trackedInventory - cartQuantity);
  }, [cartItems, product, trackedInventory, activeVariant?.id]);

  const productForPricing = useMemo(() => {
    if (!product) return null;
    if (!activeVariant) return product;

    let raw = 0;
    let origRaw = 0;
    if (activeVariant.calculated_price && typeof activeVariant.calculated_price === "object") {
      raw = Number(activeVariant.calculated_price.calculated_amount) || 0;
      const orig = Number(activeVariant.calculated_price.original_amount) || 0;
      if (orig > raw && raw > 0) origRaw = orig;
    } else if (typeof activeVariant.calculated_price === "number") {
      raw = activeVariant.calculated_price;
    } else if (activeVariant.prices?.length > 0) {
      const inr = activeVariant.prices.find((p) => p.currency_code === "inr");
      const fallback = activeVariant.prices.find((p) => p.currency_code === "usd") || activeVariant.prices[0];
      raw = (inr || fallback)?.amount || 0;
    }
    if (raw <= 0) return product;
    const withTax = Math.round(raw * 1.05);
    const originalPrice = origRaw > raw ? Math.round(origRaw * 1.05) : 0;
    const discountPercent =
      originalPrice > withTax && withTax > 0
        ? Math.round(((originalPrice - withTax) / originalPrice) * 100)
        : 0;
    return {
      ...product,
      price: withTax,
      originalPrice,
      discountPercent,
      basePrice: raw,
      variant_id: activeVariant.id,
    };
  }, [product, activeVariant]);

  const handleQuantityChange = (amount) => {
    setQuantity((prev) => Math.max(1, prev + amount));
  };

  const handleAddToCart = () => {
    if (!product || availableStockForAdding <= 0) return;
    const itemToAdd = {
      ...(productForPricing || product),
      size: selectedSize,
      color: selectedColor,
      quantity,
    };
    addToCart(itemToAdd);
  };

  const handleWishlistClick = () => {
    if (!product) return;
    if (isItemInWishlist(product._id || product.id)) {
      removeFromWishlist(product._id || product.id);
    } else {
      addToWishlist({
        ...product,
        title: product.name,
        thumbnail: product.imageUrl || product.image,
        price: productForPricing?.price || product.price,
        variant_id: activeVariant?.id || product.variant_id,
      });
    }
  };

  const handleMouseMove = (e) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    mouseX.set(((e.clientX - left) / width) * 100);
    mouseY.set(((e.clientY - top) / height) * 100);
  };

  const handleMouseLeave = () => {
    mouseX.set(50);
    mouseY.set(50);
  };

  const openLightbox = () => {
    const imagesArray = product.images?.length > 0 ? product.images : [product.imageUrl];
    const currentIndex = imagesArray.indexOf(selectedImage) !== -1 ? imagesArray.indexOf(selectedImage) : 0;
    setLightboxIndex(currentIndex);
    setIsLightboxZoomed(false);
    setIsLightboxOpen(true);
  };

  const nextLightboxImage = (e) => {
    e.stopPropagation();
    setIsLightboxZoomed(false);
    const imagesArray = product.images?.length > 0 ? product.images : [product.imageUrl];
    setLightboxIndex((prev) => (prev + 1) % imagesArray.length);
  };

  const prevLightboxImage = (e) => {
    e.stopPropagation();
    setIsLightboxZoomed(false);
    const imagesArray = product.images?.length > 0 ? product.images : [product.imageUrl];
    setLightboxIndex((prev) => (prev - 1 + imagesArray.length) % imagesArray.length);
  };

  const handleLightboxMouseMove = (e) => {
    if (!isLightboxZoomed) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    lbMouseX.set(((e.clientX - left) / width) * 100);
    lbMouseY.set(((e.clientY - top) / height) * 100);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-screen font-display text-xl text-shibumi-maroon">
        Loading Masterpiece…
      </div>
    );
  }
  if (!product) {
    return (
      <div className="flex justify-center items-center h-screen font-display text-xl text-red-700">
        Product Not Found
      </div>
    );
  }

  const images = product.images?.length > 0 ? product.images : [product.imageUrl];
  const sizes = product.specifications?.sizeOptions || [product.size].filter(Boolean);
  const sizeLabel = selectedSize || product.size || (sizes.length > 0 ? sizes[0] : "Standard");

  const resolvedMaterial =
    product.metadata?.material || product.material || "100% Natural Wool";
  const resolvedTechnique =
    product.metadata?.technique || product.technique || "Hand-Knotted";
  const resolvedShape =
    product.metadata?.shape || product.shape || "Rectangle";
  const resolvedPattern =
    product.metadata?.pattern || product.pattern || "Traditional";
  const resolvedColors = Array.isArray(product.metadata?.colors) && product.metadata.colors.length > 0
    ? product.metadata.colors.join(", ")
    : (product.colors?.length > 0 ? product.colors.join(", ") : "Heritage Palette");
  const resolvedRooms = Array.isArray(product.metadata?.rooms) && product.metadata.rooms.length > 0
    ? product.metadata.rooms.join(", ")
    : "Living Room, Bedroom";

  const { luxuryTitle, subtitle } = formatLuxuryRugTitle(product.name, product.metadata);
  const skuLabel = activeVariant?.sku || product.metadata?.etsy_sku || product.id?.slice(-8)?.toUpperCase();

  const isLowStock = trackedInventory !== null && availableStockForAdding > 0 && availableStockForAdding <= 5;
  const isOutOfStock = trackedInventory !== null && availableStockForAdding <= 0;

  const { price, symbol } = getPrice(productForPricing || product);

  const specRows = [
    { label: "Material", value: resolvedMaterial },
    { label: "Weave / Technique", value: resolvedTechnique },
    { label: "Pattern", value: resolvedPattern },
    { label: "Shape", value: resolvedShape },
    { label: "Color Palette", value: resolvedColors },
    { label: "Ideal For", value: resolvedRooms },
  ];

  const accordionItems = [
    {
      title: "Craftsmanship & Story",
      content:
        product.description ||
        `Woven by master artisans using ${resolvedMaterial.toLowerCase()} and ${resolvedTechnique.toLowerCase()} techniques, this piece brings timeless warmth and heritage character to your space.`,
    },
    {
      title: "Custom Sizing & Bespoke Colours",
      content:
        "Want this design in a custom size or tailored to your room's exact wool yarn palette? Click 'Customize in Rug Studio' above to recolour the rug using Safina wool shades and request a bespoke quote.",
    },
    {
      title: "Shipping & Returns",
      content:
        "Complimentary insured shipping across India. Eligible for easy return within 14 days of delivery in original unused condition.",
    },
    {
      title: "Care & Maintenance",
      content:
        "Vacuum gently without a beater bar. Blot spills immediately with a clean, dry cloth and rotate every 6 months for even wear. Professional rug cleaning recommended.",
    },
  ];

  return (
    <>
      <div className="bg-[#fcfbf9] pt-8 md:pt-12 pb-20">
        <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="mb-8 flex items-center gap-2 font-body text-[10px] uppercase tracking-[0.2em] text-shibumi-dark-gray/60 overflow-x-auto whitespace-nowrap py-1"
          >
            <Link href="/" className="hover:text-shibumi-maroon transition-colors">Home</Link>
            <span className="text-shibumi-black/20">/</span>
            <Link href="/catalog" className="hover:text-shibumi-maroon transition-colors">Rugs</Link>
            {sizeLabel && (
              <>
                <span className="text-shibumi-black/20">/</span>
                <Link
                  href={`/catalog?size=${encodeURIComponent(sizeLabel)}`}
                  className="hover:text-shibumi-maroon transition-colors"
                >
                  {sizeLabel}
                </Link>
              </>
            )}
            <span className="text-shibumi-black/20">/</span>
            <span className="text-shibumi-black font-semibold truncate max-w-[240px]">
              {luxuryTitle}
            </span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* LEFT COLUMN: Gallery (7 cols) */}
            <div className="lg:col-span-7 lg:sticky lg:top-24 flex flex-col-reverse sm:flex-row gap-4 items-start justify-center min-w-0">
              {/* Thumbnails */}
              <div className="flex sm:flex-col gap-2.5 sm:max-h-[82vh] overflow-x-auto sm:overflow-y-auto w-full sm:w-20 shrink-0 pb-2 sm:pb-0">
                {images.map((img, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => setSelectedImage(img)}
                    className={`w-16 h-20 sm:w-20 sm:h-24 shrink-0 overflow-hidden border transition-all duration-200 bg-white ${
                      selectedImage === img
                        ? "border-shibumi-maroon ring-1 ring-shibumi-maroon opacity-100"
                        : "border-shibumi-black/10 opacity-65 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={getTransformedGalleryUrl(img)}
                      alt={`${luxuryTitle} view ${index + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>

              {/* Main Image */}
              <div
                className="relative w-full max-w-[640px] aspect-[4/5] max-h-[600px] sm:max-h-[660px] lg:max-h-[82vh] bg-white overflow-hidden border border-shibumi-black/10 flex-1 group cursor-zoom-in shadow-sm"
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                onClick={openLightbox}
              >
                <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
                  <span className="bg-white/95 backdrop-blur px-3 py-1.5 text-[9px] font-body uppercase tracking-[0.2em] text-shibumi-black border border-shibumi-black/10">
                    {resolvedTechnique}
                  </span>
                  {isOutOfStock && (
                    <span className="bg-shibumi-black text-white text-[9px] font-body uppercase tracking-[0.2em] px-3 py-1.5">
                      Out of Stock
                    </span>
                  )}
                </div>

                <div className="absolute top-4 right-4 bg-white/90 backdrop-blur p-2 rounded-full opacity-0 group-hover:opacity-100 transition-opacity z-10 text-shibumi-black shadow-sm pointer-events-none">
                  <Maximize2 size={15} />
                </div>

                <AnimatePresence mode="wait">
                  <motion.img
                    key={selectedImage}
                    src={getTransformedGalleryUrl(selectedImage)}
                    alt={luxuryTitle}
                    initial={{ opacity: 0.4 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25 }}
                    style={{ transformOrigin }}
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.45]"
                  />
                </AnimatePresence>
              </div>
            </div>

            {/* RIGHT COLUMN: Luxury Details & Specs (5 cols) */}
            <div className="lg:col-span-5 flex flex-col min-w-0">
              {/* Eyebrow & SKU */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="font-body text-[10px] uppercase tracking-[0.25em] text-shibumi-maroon font-medium">
                  {product.category || "Heritage Collection"} · {resolvedMaterial}
                </span>
                {skuLabel && (
                  <span className="font-mono text-[10px] text-shibumi-dark-gray/50">
                    SKU: {skuLabel}
                  </span>
                )}
              </div>

              {/* Refined Title */}
              <h1 className="font-display text-3xl sm:text-4xl text-shibumi-black leading-snug tracking-tight">
                {luxuryTitle}
              </h1>

              {subtitle && (
                <p className="font-body text-xs text-shibumi-dark-gray/65 mt-1.5 leading-relaxed">
                  {subtitle}
                </p>
              )}

              {/* Price Block */}
              <div className="mt-5 pb-5 border-b border-shibumi-black/10 flex items-baseline justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="font-body font-normal tracking-wide text-xl sm:text-2xl text-shibumi-maroon tabular-nums">
                      {price > 0
                        ? `${symbol}${price.toLocaleString(selectedRegion?.locale || "en-IN")}`
                        : "Price on Request"}
                    </p>
                    {price > 0 && (productForPricing?.originalPrice || product?.originalPrice) > price && (
                      <>
                        <span className="font-body text-sm sm:text-base text-shibumi-dark-gray/45 line-through tabular-nums">
                          {symbol}
                          {(productForPricing?.originalPrice || product?.originalPrice).toLocaleString(
                            selectedRegion?.locale || "en-IN"
                          )}
                        </span>
                        {(productForPricing?.discountPercent || product?.discountPercent) > 0 && (
                          <span className="font-body text-xs sm:text-sm font-medium text-shibumi-maroon">
                            {productForPricing?.discountPercent || product?.discountPercent}% off
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <span className="text-[10px] font-body uppercase tracking-[0.18em] text-shibumi-dark-gray/60">
                    Inclusive of all taxes · Free Insured Shipping
                  </span>
                </div>
                {!isOutOfStock && (
                  <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] uppercase tracking-wider font-body">
                    {trackedInventory !== null ? "In Stock" : "Made to Order / Ready"}
                  </span>
                )}
              </div>

              {/* Short Summary (no undefined!) */}
              <p className="mt-5 font-body text-sm text-shibumi-dark-gray/85 leading-relaxed">
                {`Crafted with ${resolvedMaterial.toLowerCase()} using authentic ${resolvedTechnique.toLowerCase()} artistry, featuring a ${resolvedPattern.toLowerCase()} motif designed to elevate ${resolvedRooms.toLowerCase()}.`}
              </p>

              {/* Size Selector */}
              <div className="mt-6 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-body text-[10px] uppercase tracking-[0.2em] text-shibumi-black font-semibold flex items-center gap-1.5">
                    <Ruler size={13} className="text-shibumi-maroon" /> Select Size
                  </span>
                  <button
                    type="button"
                    onClick={openInRugStudio}
                    className="font-body text-[10px] uppercase tracking-wider text-shibumi-maroon hover:underline"
                  >
                    Need Custom Size?
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sizes.map((s) => {
                    const active = sizeLabel === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedSize(s)}
                        className={`px-4 py-2 text-xs font-body border transition-all ${
                          active
                            ? "border-shibumi-maroon bg-shibumi-maroon text-white"
                            : "border-shibumi-black/20 bg-white text-shibumi-black hover:border-shibumi-black"
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Low Stock Notice */}
              {isLowStock && (
                <div className="mt-5 flex items-center gap-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2.5">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>One-of-a-kind artisan piece — only {availableStockForAdding} available.</span>
                </div>
              )}

              {/* Primary Commerce Actions */}
              <div className="mt-6 space-y-3">
                <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-3">
                  <div className="flex items-center border border-shibumi-black/20 bg-white">
                    <button
                      type="button"
                      onClick={() => handleQuantityChange(-1)}
                      disabled={isOutOfStock || quantity <= 1}
                      aria-label="Decrease quantity"
                      className="px-3.5 py-3.5 text-shibumi-black hover:bg-shibumi-light-gray disabled:opacity-40 transition-colors"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-4 text-sm font-semibold text-shibumi-black">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQuantityChange(1)}
                      disabled={isOutOfStock || quantity >= availableStockForAdding}
                      aria-label="Increase quantity"
                      className="px-3.5 py-3.5 text-shibumi-black hover:bg-shibumi-light-gray disabled:opacity-40 transition-colors"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    className="flex-1 flex items-center justify-center bg-shibumi-black text-white font-body text-[11px] uppercase tracking-[0.2em] py-4 px-6 hover:bg-shibumi-maroon transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                  >
                    <ShoppingBag className="mr-2.5" size={15} />
                    {isOutOfStock ? "Sold Out" : "Add to Bag"}
                  </button>

                  <button
                    type="button"
                    onClick={handleWishlistClick}
                    aria-label="Save to wishlist"
                    className="px-4 border border-shibumi-black/20 bg-white text-shibumi-black hover:text-shibumi-maroon hover:border-shibumi-maroon transition-colors"
                  >
                    <Heart
                      className={
                        isItemInWishlist(product?._id)
                          ? "text-shibumi-maroon fill-shibumi-maroon"
                          : "text-shibumi-black"
                      }
                      size={18}
                    />
                  </button>
                </div>

                {/* Customize in Rug Studio CTA */}
                <button
                  type="button"
                  onClick={openInRugStudio}
                  className="w-full flex items-center justify-center gap-2.5 bg-[#7A0C13]/10 border border-[#7A0C13]/40 text-[#7A0C13] font-body text-[11px] font-medium uppercase tracking-[0.2em] py-3.5 px-5 hover:bg-[#7A0C13] hover:text-white transition-colors"
                >
                  <Palette size={15} />
                  <span>Customize Colours & Size in Rug Studio</span>
                  <Sparkles size={13} />
                </button>

                {/* Visualize in Room CTA */}
                <button
                  type="button"
                  onClick={toggleVisualizer}
                  className="w-full flex items-center justify-center gap-2.5 border border-shibumi-black/25 bg-white text-shibumi-black font-body text-[10px] uppercase tracking-[0.2em] py-3.5 px-5 hover:border-shibumi-black transition-colors"
                >
                  <Camera size={15} />
                  <span>Visualize In Your Room</span>
                </button>
              </div>

              {/* Structured Specifications Table (Jaipur Rugs / Rugberry style) */}
              <div className="mt-8 border border-shibumi-black/10 bg-white p-5">
                <h2 className="font-body text-[10px] uppercase tracking-[0.25em] text-shibumi-black/50 mb-4">
                  Rug Specifications
                </h2>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 text-xs">
                  {specRows.map((row) => (
                    <div key={row.label} className="border-b border-shibumi-black/5 pb-2.5">
                      <div className="font-body text-[10px] uppercase tracking-wider text-shibumi-dark-gray/50">
                        {row.label}
                      </div>
                      <div className="font-body text-shibumi-black font-medium mt-0.5">
                        {row.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4-Point Trust Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 py-4 border-y border-shibumi-black/10 text-center">
                <div className="flex flex-col items-center gap-1.5">
                  <Award size={16} className="text-shibumi-maroon" />
                  <span className="font-body text-[9px] uppercase tracking-wider text-shibumi-dark-gray/70">
                    Artisan Certified
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Truck size={16} className="text-shibumi-maroon" />
                  <span className="font-body text-[9px] uppercase tracking-wider text-shibumi-dark-gray/70">
                    Free Shipping
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <RotateCcw size={16} className="text-shibumi-maroon" />
                  <span className="font-body text-[9px] uppercase tracking-wider text-shibumi-dark-gray/70">
                    14-Day Returns
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <ShieldCheck size={16} className="text-shibumi-maroon" />
                  <span className="font-body text-[9px] uppercase tracking-wider text-shibumi-dark-gray/70">
                    Secure Checkout
                  </span>
                </div>
              </div>

              {/* Accordions */}
              <div className="mt-4">
                {accordionItems.map((item, index) => (
                  <AccordionItem
                    key={index}
                    title={item.title}
                    content={item.content}
                    isOpen={openAccordion === index}
                    onClick={() => toggleAccordion(index)}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Verified Etsy Reviews */}
          <EtsyReviewsSection />

          {/* Related / Recommended Rugs */}
          {relatedProducts.length > 0 && (
            <section className="mt-20 pt-16 border-t border-shibumi-black/10">
              <div className="flex items-end justify-between mb-8">
                <div>
                  <p className="font-body text-[10px] uppercase tracking-[0.28em] text-shibumi-maroon mb-1.5">
                    Curated Pairings
                  </p>
                  <h2 className="font-display text-3xl text-shibumi-black">
                    You May Also Like
                  </h2>
                </div>
                <Link
                  href="/catalog"
                  className="font-body text-[10px] uppercase tracking-[0.2em] text-shibumi-maroon hover:underline"
                >
                  View All →
                </Link>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                {relatedProducts.map((rel) => {
                  const { luxuryTitle: relTitle } = formatLuxuryRugTitle(rel.name, rel.metadata);
                  const { price: relPrice, symbol: relSym } = getPrice(rel);
                  return (
                    <Link
                      key={rel.id}
                      href={`/purchase/${rel.id}`}
                      className="group bg-white border border-black/[0.06] hover:border-shibumi-maroon/30 transition-colors flex flex-col"
                    >
                      <div className="aspect-[3/4] bg-[#f7f7f7] overflow-hidden">
                        <img
                          src={getTransformedThumbnailUrl(rel.imageUrl)}
                          alt={relTitle}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="p-4">
                        <p className="font-body text-[9px] uppercase tracking-[0.18em] text-shibumi-maroon mb-1">
                          {rel.category}
                        </p>
                        <h3 className="font-display text-lg text-shibumi-black truncate group-hover:text-shibumi-maroon transition-colors">
                          {relTitle}
                        </h3>
                        <p className="font-body text-xs text-shibumi-dark-gray/75 mt-1">
                          {relPrice > 0
                            ? `${relSym}${relPrice.toLocaleString(selectedRegion?.locale || "en-IN")}`
                            : "Price on Request"}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recently Viewed Rugs */}
          {recentlyViewed.length > 0 && (
            <section className="mt-16 pt-12 border-t border-shibumi-black/10">
              <div className="mb-8">
                <p className="font-body text-[10px] uppercase tracking-[0.28em] text-shibumi-black/50 mb-1.5">
                  Your History
                </p>
                <h2 className="font-display text-2xl text-shibumi-black">
                  Recently Viewed Pieces
                </h2>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                {recentlyViewed.map((rv) => {
                  const { luxuryTitle: rvTitle } = formatLuxuryRugTitle(rv.name, rv.metadata);
                  const { price: rvPrice, symbol: rvSym } = getPrice(rv);
                  return (
                    <Link
                      key={rv.id}
                      href={`/purchase/${rv.id}`}
                      className="group bg-white border border-black/[0.06] hover:border-shibumi-maroon/30 transition-colors flex flex-col"
                    >
                      <div className="aspect-[3/4] bg-[#f7f7f7] overflow-hidden">
                        <img
                          src={getTransformedThumbnailUrl(rv.imageUrl)}
                          alt={rvTitle}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="p-4">
                        <h3 className="font-display text-base text-shibumi-black truncate group-hover:text-shibumi-maroon transition-colors">
                          {rvTitle}
                        </h3>
                        {rvPrice > 0 && (
                          <p className="font-body text-xs text-shibumi-dark-gray/75 mt-1">
                            {rvSym}
                            {rvPrice.toLocaleString(selectedRegion?.locale || "en-IN")}
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* LIGHTBOX MODAL */}
      <AnimatePresence>
        {isLightboxOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4 md:p-12 backdrop-blur-md"
            onClick={() => setIsLightboxOpen(false)}
          >
            <div className="absolute top-6 right-6 md:top-10 md:right-10 flex gap-4 z-50">
              <button
                type="button"
                aria-label={isLightboxZoomed ? "Zoom out" : "Zoom in"}
                className="text-white/70 hover:text-white transition-colors p-3 bg-black/40 rounded-full hover:bg-black/80"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsLightboxZoomed(!isLightboxZoomed);
                  if (isLightboxZoomed) {
                    lbMouseX.set(50);
                    lbMouseY.set(50);
                  }
                }}
              >
                {isLightboxZoomed ? <ZoomOut size={24} /> : <ZoomIn size={24} />}
              </button>
              <button
                type="button"
                aria-label="Close lightbox"
                className="text-white/70 hover:text-white transition-colors p-3 bg-black/40 rounded-full hover:bg-black/80"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsLightboxOpen(false);
                }}
              >
                <X size={24} />
              </button>
            </div>

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  className="absolute left-4 md:left-10 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors p-4 z-50 hover:bg-white/10 rounded-full"
                  onClick={prevLightboxImage}
                >
                  <ChevronLeft size={40} />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  className="absolute right-4 md:right-10 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors p-4 z-50 hover:bg-white/10 rounded-full"
                  onClick={nextLightboxImage}
                >
                  <ChevronRight size={40} />
                </button>
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-white/60 font-body tracking-widest text-sm z-50 bg-black/40 px-4 py-2 rounded-full">
                  {lightboxIndex + 1} / {images.length}
                </div>
              </>
            )}

            <div
              className={`relative w-full h-full flex items-center justify-center overflow-hidden ${
                isLightboxZoomed ? "cursor-zoom-out" : "cursor-zoom-in"
              }`}
              onMouseMove={handleLightboxMouseMove}
              onClick={(e) => {
                e.stopPropagation();
                setIsLightboxZoomed(!isLightboxZoomed);
                if (isLightboxZoomed) {
                  lbMouseX.set(50);
                  lbMouseY.set(50);
                }
              }}
            >
              <AnimatePresence mode="wait">
                <motion.img
                  key={lightboxIndex}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ type: "tween", duration: 0.2 }}
                  src={getTransformedGalleryUrl(images[lightboxIndex])}
                  alt={`${luxuryTitle} gallery image`}
                  style={{ transformOrigin: isLightboxZoomed ? lbTransformOrigin : "50% 50%" }}
                  className={`max-w-full max-h-full object-contain shadow-2xl transition-transform duration-500 ease-out ${
                    isLightboxZoomed ? "scale-[2.5]" : "scale-100"
                  }`}
                />
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Purchase;
