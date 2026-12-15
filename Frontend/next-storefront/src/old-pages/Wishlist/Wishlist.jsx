"use client";
import React, { useEffect, useContext } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, ShoppingBag, Trash2, ArrowRight } from "lucide-react";
import { CartContext } from "../../context/CartContext";
import { WishlistContext } from "../../context/WishlistContext";
import { AuthContext } from "../../context/AuthContext";
import { CurrencyContext } from "../../context/CurrencyContext";
import { fetchProductById } from "../../services/productService";
import { getProductImageUrl, getProductTitle } from "../../lib/product-image";
import "../../components/profile/Profile.css";

const Wishlist = () => {
  const router = useRouter();
  const { wishlistItems, removeFromWishlist } = useContext(WishlistContext);
  const { addToCart } = useContext(CartContext);
  const { user } = useContext(AuthContext);
  const { formatAmount } = useContext(CurrencyContext);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const productId = (item) => item.id || item._id;

  const handleRemoveItem = (product) => {
    removeFromWishlist(productId(product));
  };

  const handleAddToCartAndRemove = async (product) => {
    const id = productId(product);
    let itemToAdd = product;

    if (!itemToAdd.variant_id && !(itemToAdd.variants && itemToAdd.variants[0]?.id)) {
      try {
        const fetched = await fetchProductById(id);
        if (fetched?.variants?.length) {
          itemToAdd = { ...product, ...fetched, variant_id: fetched.variants[0].id };
        } else {
          router.push(`/purchase/${id}`);
          return;
        }
      } catch {
        router.push(`/purchase/${id}`);
        return;
      }
    }

    const added = await addToCart({
      ...itemToAdd,
      name: getProductTitle(itemToAdd),
    });
    if (added) {
      await removeFromWishlist(id);
    }
  };

  return (
    <div className={user ? "" : "profile-wishlist-page"}>
      <div className={user ? "" : "profile-container max-w-4xl mx-auto px-4"}>
        {!user && (
          <header className="text-center mb-12 pt-4">
            <Heart className="h-8 w-8 text-[#7A0C13] mx-auto mb-4" strokeWidth={1} />
            <h1 className="font-display text-4xl font-light text-black">
              Curated wishlist
            </h1>
            <p className="mt-3 text-sm text-black/50 max-w-md mx-auto">
              Pieces you have marked for future acquisition.
            </p>
          </header>
        )}

        {wishlistItems.length === 0 ? (
          <div className="profile-empty">
            <Heart className="profile-empty-icon" strokeWidth={1} />
            <h2 className="font-display text-2xl font-light mb-2">
              No pieces saved yet
            </h2>
            <p className="text-sm text-black/50 mb-6">
              Tap the heart on any rug to build your private edit.
            </p>
            <Link href="/catalog" className="profile-btn-primary inline-flex">
              Explore collection
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <div className="space-y-4 max-w-4xl">
            {wishlistItems.map((item) => {
              const id = productId(item);
              const numericPrice =
                Number(item.price) ||
                Number(item.priceData?.inr) ||
                Number(item.variants?.[0]?.calculated_price?.calculated_amount) ||
                0;

              return (
                <article key={id} className="profile-wishlist-item">
                  <Link href={`/purchase/${id}`} className="block">
                    <img
                      src={getProductImageUrl(item)}
                      alt={getProductTitle(item)}
                      className="profile-wishlist-img"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src =
                          "https://placehold.co/400x400/f5f0ec/7a0c13?text=Safina";
                      }}
                    />
                  </Link>

                  <div className="text-center md:text-left min-w-0">
                    <Link href={`/purchase/${id}`}>
                      <h3 className="font-display text-xl font-light text-black hover:text-[#7A0C13] transition-colors truncate">
                        {getProductTitle(item)}
                      </h3>
                    </Link>
                    {(item.size || item.color || item.material) && (
                      <p className="text-[10px] uppercase tracking-widest text-black/45 mt-2">
                        {[item.material, item.size, item.color].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {numericPrice > 0 ? (
                      <p className="font-display text-2xl text-[#7A0C13] mt-3">
                        {formatAmount(numericPrice)}
                      </p>
                    ) : (
                      <Link
                        href={`/purchase/${id}`}
                        className="inline-block text-xs uppercase tracking-widest text-[#7A0C13] underline mt-3"
                      >
                        View details & pricing
                      </Link>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-3 justify-center md:justify-end">
                    <button
                      type="button"
                      onClick={() => handleAddToCartAndRemove(item)}
                      className="profile-btn-primary w-full sm:w-auto cursor-pointer"
                    >
                      <ShoppingBag size={14} />
                      Add to cart
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item)}
                      className="p-3 text-black/40 hover:text-[#7A0C13] transition-colors cursor-pointer"
                      title="Remove from wishlist"
                      aria-label="Remove from wishlist"
                    >
                      <Trash2 size={18} strokeWidth={1.25} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Wishlist;
