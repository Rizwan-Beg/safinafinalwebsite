"use client";
import React, { createContext, useState, useEffect, useContext } from "react";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";
import { AuthContext } from "./AuthContext";
import { getStoredToken } from "../lib/medusa-auth";

export const WishlistContext = createContext(null);

const META_STORAGE_KEY = "safina_wishlist_meta";

function readMetaCache() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(META_STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function writeMetaCache(meta) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {}
}

export const WishlistProvider = ({ children }) => {
  const router = useRouter();
  const { user } = useContext(AuthContext);
  const [wishlistItems, setWishlistItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const MEDUSA_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";

  const getHeaders = () => {
    const token = getStoredToken();
    return {
      "Content-Type": "application/json",
      "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  useEffect(() => {
    const fetchFavorites = async () => {
      if (!user) {
        setWishlistItems([]);
        setIsLoading(false);
        return;
      }
      try {
        const res = await fetch(`${MEDUSA_URL}/store/favorites`, {
          headers: getHeaders(),
        });
        if (res.ok) {
          const data = await res.json();
          const metaCache = readMetaCache();
          const items = (data.favorites || []).map((fav) => {
            const cached = metaCache[fav.product_id] || {};
            return {
              ...cached,
              id: fav.product_id,
              _id: fav.product_id,
              title: fav.product_title || cached.title || cached.name,
              handle: fav.product_handle || cached.handle,
              thumbnail: fav.product_thumbnail || cached.thumbnail,
            };
          });
          setWishlistItems(items);
        }
      } catch (error) {
        console.error("Failed to fetch favorites", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchFavorites();
  }, [user]);

  const addToWishlist = async (product) => {
    if (!user) {
      toast.error("Please log in to add items to your wishlist.", { icon: "🔒" });
      router.push("/login");
      return;
    }

    if (!product || typeof product === "string") {
      toast.error("Unable to save product to wishlist.");
      return;
    }

    const productId = product.id || product._id;
    if (!productId) return;

    const exists = wishlistItems.some(
      (item) => item.id === productId || item._id === productId
    );
    if (exists) return;

    const normalizedProduct = {
      ...product,
      id: productId,
      _id: productId,
      title: product.title || product.name,
    };

    // Save extra UI/variant fields locally so Wishlist page shows price & Add-to-Cart cleanly
    const meta = readMetaCache();
    meta[productId] = {
      price: product.price,
      priceData: product.priceData,
      size: product.size,
      color: product.color,
      material: product.material,
      variant_id: product.variant_id || product.variants?.[0]?.id,
      variants: product.variants,
      thumbnail: product.thumbnail,
      handle: product.handle,
      title: normalizedProduct.title,
    };
    writeMetaCache(meta);

    setWishlistItems((prev) => [...prev, normalizedProduct]);

    try {
      const res = await fetch(`${MEDUSA_URL}/store/favorites`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          customer_name: user.name,
          customer_email: user.email,
          product_id: productId,
          product_handle: product.handle || "",
          product_title: product.title || product.name || "Handcrafted Rug",
          product_thumbnail: product.thumbnail || null,
        }),
      });
      if (!res.ok) throw new Error("Failed to save favorite");
      toast.success(`${normalizedProduct.title || "Item"} added to wishlist!`, { icon: "❤️" });
    } catch (err) {
      setWishlistItems((prev) =>
        prev.filter((item) => item.id !== productId && item._id !== productId)
      );
      toast.error(err?.message || "Could not save item to wishlist.");
    }
  };

  const removeFromWishlist = async (productIdOrObj) => {
    if (!user) return;
    const productId =
      typeof productIdOrObj === "string"
        ? productIdOrObj
        : productIdOrObj?.id || productIdOrObj?._id;
    if (!productId) return;

    const previous = wishlistItems;
    setWishlistItems((prev) =>
      prev.filter((item) => item.id !== productId && item._id !== productId)
    );

    try {
      const res = await fetch(
        `${MEDUSA_URL}/store/favorites?product_id=${encodeURIComponent(productId)}`,
        {
          method: "DELETE",
          headers: getHeaders(),
        }
      );
      if (!res.ok) throw new Error("Failed to remove favorite");
      toast.success("Item removed from wishlist.");
    } catch {
      setWishlistItems(previous);
      toast.error("Could not remove item from wishlist.");
    }
  };

  const isItemInWishlist = (productId) => {
    return wishlistItems.some((item) => item.id === productId || item._id === productId);
  };

  return (
    <WishlistContext.Provider
      value={{
        wishlistItems,
        isLoading,
        addToWishlist,
        removeFromWishlist,
        isItemInWishlist,
        wishlistCount: wishlistItems.length,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
};
