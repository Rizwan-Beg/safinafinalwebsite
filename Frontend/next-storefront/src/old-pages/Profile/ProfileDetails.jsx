"use client";
import React, { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { AuthContext } from "../../context/AuthContext";
import { WishlistContext } from "../../context/WishlistContext";
import {
  updateCustomer,
  getCustomerOrders,
  getCustomerAddresses,
} from "../../lib/medusa-auth";
import {
  Loader2,
  Save,
  ShoppingBag,
  MapPin,
  Heart,
  CheckCircle2,
  ShieldCheck,
  Truck,
  Sparkles,
  ArrowRight,
  Pencil,
} from "lucide-react";
import toast from "react-hot-toast";

const toastOptions = {
  style: {
    borderRadius: "0",
    background: "#000",
    color: "#fff",
    fontSize: "10px",
    textTransform: "uppercase",
    letterSpacing: "0.12em",
  },
};

const ProfileDetail = () => {
  const { user, customer, refreshUser } = useContext(AuthContext);
  const { wishlistCount } = useContext(WishlistContext);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState({ orders: 0, addresses: 0, latestOrder: null });
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
  });

  useEffect(() => {
    if (customer) {
      setForm({
        first_name: customer.first_name || "",
        last_name: customer.last_name || "",
        phone: customer.phone || "",
      });
    } else if (user) {
      const parts = (user.name || "").split(" ");
      setForm({
        first_name: user.firstName || parts[0] || "",
        last_name: user.lastName || parts.slice(1).join(" ") || "",
        phone: user.phone || "",
      });
    }
  }, [customer, user]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getCustomerOrders(), getCustomerAddresses()]).then(
      ([ordersRes, addrRes]) => {
        if (!active) return;
        const ordersList =
          ordersRes.status === "fulfilled" && Array.isArray(ordersRes.value)
            ? [...ordersRes.value].sort(
                (a, b) => new Date(b.created_at) - new Date(a.created_at)
              )
            : [];
        const addrList =
          addrRes.status === "fulfilled" && Array.isArray(addrRes.value)
            ? addrRes.value
            : [];
        setStats({
          orders: ordersList.length,
          addresses: addrList.length,
          latestOrder: ordersList[0] || null,
        });
      }
    );
    return () => {
      active = false;
    };
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateCustomer({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim() || null,
      });
      await refreshUser();
      setEditing(false);
      toast.success("Profile updated", toastOptions);
    } catch (err) {
      toast.error(err.message || "Could not save profile", toastOptions);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          href="/profile/orders"
          className="p-5 border border-black/8 bg-[#faf8f6] hover:border-[#7A0C13]/40 transition-colors group"
        >
          <div className="flex items-center justify-between text-black/45 mb-3">
            <span className="text-[10px] uppercase tracking-[0.2em]">Orders Placed</span>
            <ShoppingBag size={16} className="text-[#7A0C13]" strokeWidth={1.35} />
          </div>
          <p className="font-display text-3xl text-black">{stats.orders}</p>
          <p className="text-[11px] text-[#7A0C13] mt-2 inline-flex items-center gap-1 group-hover:underline">
            View order history <ArrowRight size={11} />
          </p>
        </Link>

        <Link
          href="/profile/addresses"
          className="p-5 border border-black/8 bg-[#faf8f6] hover:border-[#7A0C13]/40 transition-colors group"
        >
          <div className="flex items-center justify-between text-black/45 mb-3">
            <span className="text-[10px] uppercase tracking-[0.2em]">Saved Addresses</span>
            <MapPin size={16} className="text-[#7A0C13]" strokeWidth={1.35} />
          </div>
          <p className="font-display text-3xl text-black">{stats.addresses}</p>
          <p className="text-[11px] text-[#7A0C13] mt-2 inline-flex items-center gap-1 group-hover:underline">
            Manage delivery locations <ArrowRight size={11} />
          </p>
        </Link>

        <Link
          href="/wishlist"
          className="p-5 border border-black/8 bg-[#faf8f6] hover:border-[#7A0C13]/40 transition-colors group"
        >
          <div className="flex items-center justify-between text-black/45 mb-3">
            <span className="text-[10px] uppercase tracking-[0.2em]">Saved Wishlist</span>
            <Heart size={16} className="text-[#7A0C13]" strokeWidth={1.35} />
          </div>
          <p className="font-display text-3xl text-black">{wishlistCount || 0}</p>
          <p className="text-[11px] text-[#7A0C13] mt-2 inline-flex items-center gap-1 group-hover:underline">
            View saved rugs <ArrowRight size={11} />
          </p>
        </Link>
      </div>

      {/* Personal Information Form */}
      <section className="border border-black/8 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="font-display text-2xl text-black">Personal Information</h2>
            <p className="text-xs text-black/50 mt-0.5">
              Used for order invoices, white-glove delivery coordination, and concierge support.
            </p>
          </div>
          {!editing && (
            <button
              type="button"
              className="profile-btn-outline py-2 px-4 text-[10px]"
              onClick={() => setEditing(true)}
            >
              <Pencil size={12} />
              Edit Details
            </button>
          )}
        </div>

        <form onSubmit={handleSave} className="max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
            <div className="profile-field">
              <label className="profile-label" htmlFor="first_name">
                First name
              </label>
              <input
                id="first_name"
                className="profile-input"
                value={form.first_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, first_name: e.target.value }))
                }
                disabled={!editing}
                required
              />
            </div>
            <div className="profile-field">
              <label className="profile-label" htmlFor="last_name">
                Last name
              </label>
              <input
                id="last_name"
                className="profile-input"
                value={form.last_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, last_name: e.target.value }))
                }
                disabled={!editing}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
            <div className="profile-field">
              <label className="profile-label" htmlFor="email">
                Email Address
              </label>
              <div className="relative">
                <input
                  id="email"
                  className="profile-input pr-20"
                  value={user?.email || ""}
                  disabled
                />
                <span className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5">
                  <CheckCircle2 size={10} />
                  Verified
                </span>
              </div>
            </div>

            <div className="profile-field">
              <label className="profile-label" htmlFor="phone">
                Mobile / WhatsApp Number
              </label>
              <input
                id="phone"
                type="tel"
                className="profile-input"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                disabled={!editing}
              />
            </div>
          </div>

          {editing && (
            <div className="flex flex-wrap gap-3 pt-4 border-t border-black/5 mt-4">
              <button
                type="submit"
                className="profile-btn-primary"
                disabled={saving}
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                Save Changes
              </button>
              <button
                type="button"
                className="profile-btn-outline"
                onClick={() => {
                  setEditing(false);
                  if (customer) {
                    setForm({
                      first_name: customer.first_name || "",
                      last_name: customer.last_name || "",
                      phone: customer.phone || "",
                    });
                  }
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Latest Order Snapshot or Concierge */}
      {stats.latestOrder ? (
        <section className="border border-black/8 p-6 bg-[#faf8f6]/70 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="profile-label mb-1">Latest Order</p>
            <p className="text-sm font-medium text-black">
              Order #{stats.latestOrder.display_id ?? stats.latestOrder.id?.slice(-8)} ·{" "}
              {new Date(stats.latestOrder.created_at).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
            <p className="text-xs text-black/55 mt-1">
              {(stats.latestOrder.items || []).length} item(s) · Status:{" "}
              <span className="capitalize text-black">
                {(stats.latestOrder.fulfillment_status || stats.latestOrder.status || "Processing").replace(/_/g, " ")}
              </span>
            </p>
          </div>
          <Link href="/profile/orders" className="profile-btn-outline py-2.5 px-4 text-[10px]">
            Track Order
            <ArrowRight size={12} />
          </Link>
        </section>
      ) : null}

      {/* Private Client Privileges */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        <div className="p-4 border border-black/6 flex items-start gap-3">
          <Truck size={18} className="text-[#7A0C13] shrink-0 mt-0.5" strokeWidth={1.35} />
          <div>
            <p className="text-xs font-medium text-black">Insured Pan-India Delivery</p>
            <p className="text-[11px] text-black/50 mt-0.5">
              Complimentary insured shipping on every hand-knotted rug.
            </p>
          </div>
        </div>
        <div className="p-4 border border-black/6 flex items-start gap-3">
          <ShieldCheck size={18} className="text-[#7A0C13] shrink-0 mt-0.5" strokeWidth={1.35} />
          <div>
            <p className="text-xs font-medium text-black">Certificate of Authenticity</p>
            <p className="text-[11px] text-black/50 mt-0.5">
              Signed artisan provenance &amp; knot-density documentation.
            </p>
          </div>
        </div>
        <div className="p-4 border border-black/6 flex items-start gap-3">
          <Sparkles size={18} className="text-[#7A0C13] shrink-0 mt-0.5" strokeWidth={1.35} />
          <div>
            <p className="text-xs font-medium text-black">Home Trial &amp; Styling</p>
            <p className="text-[11px] text-black/50 mt-0.5">
              Dedicated rug specialists available for room matching.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ProfileDetail;
