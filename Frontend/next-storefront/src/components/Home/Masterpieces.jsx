"use client";
import { useEffect, useRef, useState, useContext } from "react";
import { ShoppingBag, Check } from "lucide-react";
import Link from "next/link";
import { motion } from "framer-motion";
import { CartContext } from "../../context/CartContext";
import { CurrencyContext } from "../../context/CurrencyContext";
import { getTransformedThumbnailUrl } from "../../lib/cloudinary";
import { formatLuxuryRugTitle } from "../../lib/rug-title";
import { useCms } from "../../context/CmsContext";

const defaultProductsConfig = {
  tag: "Our Collection",
  heading: "Masterpieces for Your Home",
  description:
    "Explore our curated selection of authentic Persian and Oriental rugs. From the geometric boldness of Heriz to the floral elegance of Kashan, each piece represents the pinnacle of weaving artistry.",
  viewAllText: "View All Rugs",
  addToCartText: "Add to Bag",
  addedToCartText: "Added to Bag",
  categories: ["All", "Traditional", "Tribal", "Silk", "Modern"],
};

const Masterpieces = () => {
  const { homepage } = useCms();
  const productsConfig = {
    ...defaultProductsConfig,
    ...(homepage?.masterpieces || {}),
  };
  const { addToCart } = useContext(CartContext);
  const { getPrice, selectedRegion } = useContext(CurrencyContext);
  const sectionRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All");
  const [addedItems, setAddedItems] = useState([]);
  const [medusaProducts, setMedusaProducts] = useState([]);

  useEffect(() => {
    const loadProducts = async () => {
      try {
        const { fetchProducts } = await import("../../services/productService");
        const data = await fetchProducts("reg_01KRQKQ7G3BFCGV3NT7HT91ZJA");
        setMedusaProducts(data.slice(0, 12));
      } catch (err) {
        console.error("Masterpieces load failed", err);
      }
    };
    loadProducts();

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.1 }
    );

    if (sectionRef.current) {
      observer.observe(sectionRef.current);
    }

    return () => observer.disconnect();
  }, []);

  const filteredProducts = (
    activeCategory === "All"
      ? medusaProducts
      : medusaProducts.filter((p) => {
          const text = [p.category, p.pattern, p.material, p.name].join(" ").toLowerCase();
          return text.includes(activeCategory.toLowerCase());
        })
  ).slice(0, 8);

  const handleAddToCart = (product) => {
    addToCart(product);
    setAddedItems((prev) => [...prev, product.id]);
    setTimeout(() => {
      setAddedItems((prev) => prev.filter((id) => id !== product.id));
    }, 2000);
  };

  return (
    <section id="products" ref={sectionRef} className="py-24 md:py-32 bg-white">
      <div className="max-w-[1400px] mx-auto px-6 md:px-12 lg:px-[60px]">
        {/* Header */}
        <div className="text-center mb-12">
          <span
            className={`inline-block mb-4 text-sm tracking-[0.2em] text-[#8b6d4b] font-medium uppercase transition-all duration-700 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
          >
            {productsConfig.tag}
          </span>
          <h2
            className={`font-serif text-4xl md:text-5xl text-black mb-6 transition-all duration-700 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
            style={{ transitionDelay: "200ms" }}
          >
            {productsConfig.heading}
          </h2>
          <p
            className={`max-w-2xl mx-auto text-[#696969] text-lg transition-all duration-700 ${
              isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
            }`}
            style={{ transitionDelay: "400ms" }}
          >
            {productsConfig.description}
          </p>
        </div>

        {/* Category Filter */}
        <div
          className={`flex flex-wrap justify-center gap-3 mb-12 transition-all duration-700 ${
            isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
          style={{ transitionDelay: "500ms" }}
        >
          {productsConfig.categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              className={`px-6 py-2 text-sm tracking-wide transition-all duration-300 cursor-pointer ${
                activeCategory === category
                  ? "bg-[#8b6d4b] text-white"
                  : "bg-[#fafafa] text-[#696969] hover:bg-[#f0f0f0]"
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Products Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          {filteredProducts.map((product, index) => {
            const { price, symbol } = getPrice(product);
            const { luxuryTitle } = formatLuxuryRugTitle(product.name, product.metadata);
            const isAdded = addedItems.includes(product.id);

            return (
              <motion.div
                key={product.id}
                className="group flex flex-col"
                initial={{ opacity: 0, y: 20 }}
                animate={isVisible ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.6, delay: index * 0.08 }}
              >
                {/* Image Container (Sibling link + button so HTML is valid) */}
                <div className="relative aspect-[3/4] overflow-hidden bg-[#fafafa] mb-4">
                  <Link href={`/purchase/${product.id}`} className="block w-full h-full">
                    <img
                      src={getTransformedThumbnailUrl(product.imageUrl)}
                      alt={luxuryTitle || product.name}
                      loading="lazy"
                      className="w-full h-full object-contain p-2 transition-transform duration-700 group-hover:scale-105"
                    />
                    {product.isSoldOut ? (
                      <span className="absolute top-3 left-3 bg-black/90 text-white px-3 py-1 text-[10px] uppercase tracking-[0.2em]">
                        Sold Out
                      </span>
                    ) : (
                      product.discountPercent > 0 && (
                        <span className="absolute top-3 left-3 bg-shibumi-maroon text-white px-2.5 py-1 text-[10px] font-medium tracking-wider">
                          -{product.discountPercent}%
                        </span>
                      )
                    )}
                  </Link>

                  <button
                    type="button"
                    disabled={product.isSoldOut}
                    onClick={() => !product.isSoldOut && handleAddToCart(product)}
                    className={`absolute bottom-4 left-1/2 -translate-x-1/2 px-5 py-2.5 flex items-center gap-2 text-xs uppercase tracking-widest transition-all duration-300 whitespace-nowrap ${
                      product.isSoldOut
                        ? "bg-gray-300 text-gray-600 cursor-not-allowed opacity-100"
                        : isAdded
                        ? "bg-green-700 text-white opacity-100 cursor-pointer"
                        : "bg-[#8b6d4b] text-white opacity-100 lg:opacity-0 lg:translate-y-3 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 cursor-pointer"
                    }`}
                  >
                    {product.isSoldOut ? (
                      <>Sold Out</>
                    ) : isAdded ? (
                      <>
                        <Check size={14} />
                        {productsConfig.addedToCartText}
                      </>
                    ) : (
                      <>
                        <ShoppingBag size={14} />
                        {productsConfig.addToCartText}
                      </>
                    )}
                  </button>
                </div>

                <div className="px-3 py-2 text-center">
                  <p className="text-[#8b6d4b] text-[10px] uppercase tracking-[0.2em] mb-1.5">
                    {product.category}
                  </p>
                  <h3 className="font-serif text-xl text-black mb-1.5 group-hover:text-[#8b6d4b] transition-colors duration-300 truncate">
                    <Link href={`/purchase/${product.id}`}>{luxuryTitle || product.name}</Link>
                  </h3>
                  <div className="flex flex-col items-center">
                    {price > 0 && product.originalPrice > price ? (
                      <div className="flex items-baseline gap-2">
                        <span className="text-gray-400 line-through text-xs tabular-nums">
                          {symbol}
                          {product.originalPrice.toLocaleString(selectedRegion?.locale || "en-IN")}
                        </span>
                        <p className="text-shibumi-maroon font-medium text-sm tabular-nums">
                          {symbol}
                          {price.toLocaleString(selectedRegion?.locale || "en-IN")}
                        </p>
                      </div>
                    ) : (
                      <p className="text-gray-700 font-medium text-sm tabular-nums">
                        {price > 0
                          ? `${symbol}${price.toLocaleString(selectedRegion?.locale || "en-IN")}`
                          : "Price on Request"}
                      </p>
                    )}
                    <span className="text-[10px] uppercase tracking-tighter text-[#696969]">
                      Inclusive of all taxes
                    </span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* View All Link */}
        <div className="text-center mt-12">
          <Link
            href="/catalog"
            className="inline-block px-12 py-4 border-2 border-[#8b6d4b] text-[#8b6d4b] font-light tracking-widest text-sm hover:bg-[#8b6d4b] hover:text-white transition-all duration-300"
          >
            {productsConfig.viewAllText}
          </Link>
        </div>
      </div>
    </section>
  );
};

export default Masterpieces;
