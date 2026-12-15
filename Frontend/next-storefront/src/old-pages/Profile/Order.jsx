"use client";
import React, { useState, useContext, useEffect, useMemo } from "react";
import Link from "next/link";
import { AuthContext } from "../../context/AuthContext";
import { getCustomerOrders } from "../../lib/medusa-auth";
import {
  ShoppingBag,
  ChevronDown,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Package,
  Truck,
  Sparkles,
  Search,
  MapPin,
  CreditCard,
  MessageSquare,
} from "lucide-react";

function isLegacyMinorUnitOrder(order) {
  const meta = order?.metadata || {};
  return (
    meta.price_unit !== "inr_major" &&
    (meta.source === "razorpay_custom_flow" || meta.source === "razorpay_webhook")
  );
}

function formatMoney(amount, currencyCode = "inr", isMinorUnit = false) {
  const raw = typeof amount === "number" ? amount : Number(amount) || 0;
  const value = isMinorUnit ? raw / 100 : raw;
  const code = (currencyCode || "inr").toUpperCase();
  try {
    return new Intl.NumberFormat(code === "USD" ? "en-US" : "en-IN", {
      style: "currency",
      currency: ["EUR", "USD", "GBP", "INR"].includes(code) ? code : "INR",
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `₹${Math.round(value).toLocaleString("en-IN")}`;
  }
}

function statusClass(status, fulfillmentStatus) {
  const s = (status || "").toLowerCase();
  const f = (fulfillmentStatus || "").toLowerCase();

  if (s === "canceled" || s === "cancelled") return "pending";
  if (f === "shipped" || f === "delivered") return "completed";
  if (f === "fulfilled") return "processing";
  if (["completed", "delivered", "fulfilled"].some((x) => s.includes(x))) return "completed";
  if (["pending", "awaiting"].some((x) => s.includes(x))) return "pending";
  return "processing";
}

function statusLabel(status, fulfillmentStatus) {
  const s = (status || "").toLowerCase();
  const f = (fulfillmentStatus || "").toLowerCase();
  if (s === "canceled" || s === "cancelled") return "Cancelled";
  if (f === "delivered") return "Delivered";
  if (f === "shipped") return "Dispatched & In Transit";
  if (f === "fulfilled") return "Order Packed & Ready";
  if (f === "partially_shipped") return "Partially Dispatched";
  if (!status || s === "pending") return "Order Confirmed";
  return status.replace(/_/g, " ");
}

function getOrderStepIndex(status, fulfillmentStatus) {
  const f = (fulfillmentStatus || "").toLowerCase();
  const s = (status || "").toLowerCase();
  if (f === "delivered" || s === "completed") return 3;
  if (f === "shipped" || f === "partially_shipped") return 2;
  if (f === "fulfilled") return 1;
  return 0;
}

const TIMELINE_STEPS = [
  { label: "Order Confirmed", icon: CheckCircle2 },
  { label: "Craft & Quality Check", icon: Sparkles },
  { label: "Dispatched", icon: Truck },
  { label: "Delivered", icon: Package },
];

const OrderSkeleton = () => (
  <div className="profile-card animate-pulse space-y-4">
    <div className="h-3 bg-black/5 w-1/4" />
    <div className="h-3 bg-black/5 w-1/2" />
    <div className="h-8 bg-black/5 w-1/3 ml-auto" />
  </div>
);

const MyOrdersPage = () => {
  const { user } = useContext(AuthContext);
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadOrders = async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setFetchError("");
    try {
      const data = await getCustomerOrders();
      const sorted = [...data].sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );
      setOrders(sorted);
      if (sorted[0]?.id) {
        setExpandedId(sorted[0].id);
      }
    } catch (e) {
      setFetchError(e?.message || "Unable to load your orders right now.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [user]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const s = (o.status || "").toLowerCase();
      const f = (o.fulfillment_status || "").toLowerCase();
      if (statusFilter === "active") {
        if (s === "canceled" || s === "cancelled" || f === "delivered" || s === "completed") {
          return false;
        }
      } else if (statusFilter === "completed") {
        if (f !== "delivered" && f !== "shipped" && s !== "completed") return false;
      } else if (statusFilter === "cancelled") {
        if (s !== "canceled" && s !== "cancelled") return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const idStr = String(o.display_id || o.id || "").toLowerCase();
        const itemsMatch = (o.items || []).some((it) =>
          `${it.title || ""} ${it.product_title || ""}`.toLowerCase().includes(q)
        );
        return idStr.includes(q) || itemsMatch;
      }
      return true;
    });
  }, [orders, statusFilter, searchQuery]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <OrderSkeleton />
        <OrderSkeleton />
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="profile-empty">
        <ShoppingBag className="profile-empty-icon" strokeWidth={1} />
        <h2 className="font-display text-2xl font-light text-black mb-2">
          Could not load orders
        </h2>
        <p className="text-sm text-black/50 mb-6 max-w-sm mx-auto">{fetchError}</p>
        <button type="button" onClick={loadOrders} className="profile-btn-primary inline-flex">
          <RefreshCw size={14} />
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {orders.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-black/6">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: `All (${orders.length})` },
              { id: "active", label: "In Progress" },
              { id: "completed", label: "Dispatched / Delivered" },
              { id: "cancelled", label: "Cancelled" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-2 text-[10px] uppercase tracking-[0.16em] border transition-colors ${
                  statusFilter === tab.id
                    ? "bg-black text-white border-black"
                    : "bg-white text-black/60 border-black/10 hover:border-black/30"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order # or rug..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-black/12 bg-white outline-none focus:border-[#7A0C13]"
            />
          </div>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="profile-empty">
          <ShoppingBag className="profile-empty-icon" strokeWidth={1} />
          <h2 className="font-display text-2xl font-light text-black mb-2">
            No orders yet
          </h2>
          <p className="text-sm text-black/50 mb-6 max-w-sm mx-auto">
            When you complete a purchase, your order details, tracking timeline, and invoice summary will appear here.
          </p>
          <Link href="/catalog" className="profile-btn-primary inline-flex">
            Explore collection
            <ArrowRight size={14} />
          </Link>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="profile-empty">
          <p className="text-sm text-black/55">No orders match the selected filter.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredOrders.map((order) => {
            const open = expandedId === order.id;
            const items = order.items || [];
            const itemCount = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
            const activeStep = getOrderStepIndex(order.status, order.fulfillment_status);
            const isCancelled = ["canceled", "cancelled"].includes((order.status || "").toLowerCase());
            const isMinorUnit = isLegacyMinorUnitOrder(order);
            const gstRupees = Number(order.metadata?.gst_rupees || 0);
            const paidPaise = Number(order.metadata?.paid_paise || 0);
            const displayTotal = paidPaise > 0
              ? Math.round(paidPaise / 100)
              : isMinorUnit
              ? Math.round((Number(order.total) || 0) / 100)
              : Number(order.total) || 0;

            return (
              <article key={order.id} className="profile-card p-0 overflow-hidden">
                <button
                  type="button"
                  className="w-full text-left p-6 bg-[#faf8f6]/70 hover:bg-[#faf8f6] transition-colors"
                  onClick={() => setExpandedId(open ? null : order.id)}
                >
                  <div className="flex flex-wrap justify-between gap-4 items-center">
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-medium text-black">
                          Order #{order.display_id ?? order.id?.slice(-8)}
                        </span>
                        <span
                          className={`profile-order-status ${statusClass(
                            order.status,
                            order.fulfillment_status
                          )}`}
                        >
                          {statusLabel(order.status, order.fulfillment_status)}
                        </span>
                      </div>
                      <p className="text-xs text-black/50">
                        Placed on{" "}
                        {new Date(order.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}{" "}
                        · {itemCount} {itemCount === 1 ? "piece" : "pieces"}
                      </p>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-[0.18em] text-black/45">
                          Total Paid
                        </p>
                        <p className="font-body text-lg font-medium text-[#7A0C13] tabular-nums">
                          {formatMoney(displayTotal, order.currency_code, false)}
                        </p>
                      </div>
                      <ChevronDown
                        size={18}
                        className={`text-black/45 transition-transform ${open ? "rotate-180" : ""}`}
                      />
                    </div>
                  </div>
                </button>

                {open && (
                  <div className="p-6 space-y-6 border-t border-black/6 bg-white">
                    {/* Fulfillment Progress Timeline */}
                    {!isCancelled && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-black/6">
                        {TIMELINE_STEPS.map((step, idx) => {
                          const StepIcon = step.icon;
                          const done = idx <= activeStep;
                          return (
                            <div
                              key={step.label}
                              className={`flex items-center gap-2.5 p-2.5 border ${
                                done
                                  ? "border-[#7A0C13]/30 bg-[#7A0C13]/[0.03] text-black"
                                  : "border-black/6 text-black/35"
                              }`}
                            >
                              <StepIcon
                                size={15}
                                className={done ? "text-[#7A0C13]" : "text-black/25"}
                              />
                              <span className="text-[11px] font-medium leading-tight">
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Line Items */}
                    <div className="space-y-4">
                      <p className="profile-label mb-2">Ordered Pieces</p>
                      {items.length > 0 ? (
                        items.map((item) => {
                          const productId = item.product_id || item.variant?.product_id;
                          return (
                            <div
                              key={item.id}
                              className="flex flex-wrap sm:flex-nowrap gap-4 items-center pb-4 border-b border-black/5 last:border-b-0 last:pb-0"
                            >
                              {item.thumbnail ? (
                                <img
                                  src={item.thumbnail}
                                  alt={item.title || item.product_title || "Ordered rug"}
                                  className="w-16 h-20 object-cover bg-[#f5f0ec] border border-black/6 shrink-0"
                                />
                              ) : (
                                <div className="w-16 h-20 bg-[#f5f0ec] flex items-center justify-center shrink-0">
                                  <ShoppingBag size={18} className="text-black/30" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-black truncate">
                                  {item.product_title || item.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-black/55">
                                  {item.variant_title && item.variant_title !== "Default Variant" && (
                                    <span className="px-2 py-0.5 bg-[#faf8f6] border border-black/8 text-[10px] uppercase tracking-wider">
                                      Size: {item.variant_title}
                                    </span>
                                  )}
                                  {item.variant_sku && (
                                    <span className="font-mono text-[10px] text-black/45">
                                      SKU: {item.variant_sku}
                                    </span>
                                  )}
                                  <span>Qty: {item.quantity}</span>
                                </div>
                                {productId && (
                                  <Link
                                    href={`/purchase/${productId}`}
                                    className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#7A0C13] hover:underline mt-2"
                                  >
                                    View Rug <ArrowRight size={10} />
                                  </Link>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-medium text-black tabular-nums">
                                  {formatMoney(item.unit_price * item.quantity, order.currency_code, isMinorUnit)}
                                </p>
                                <p className="text-[10px] text-black/45 tabular-nums">
                                  {formatMoney(item.unit_price, order.currency_code, isMinorUnit)} each
                                </p>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <p className="text-sm text-black/50">No line items recorded.</p>
                      )}
                    </div>

                    {/* Shipping + Payment Summary */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-black/8">
                      {order.shipping_address && (
                        <div className="space-y-1.5">
                          <p className="profile-label flex items-center gap-1.5">
                            <MapPin size={12} className="text-[#7A0C13]" />
                            Delivery Address
                          </p>
                          <p className="text-sm font-medium text-black">
                            {order.shipping_address.first_name} {order.shipping_address.last_name}
                          </p>
                          <p className="text-xs text-black/65 leading-relaxed">
                            {order.shipping_address.address_1}
                            {order.shipping_address.address_2 ? `, ${order.shipping_address.address_2}` : ""}
                            <br />
                            {order.shipping_address.city}
                            {order.shipping_address.province ? `, ${order.shipping_address.province}` : ""}{" "}
                            {order.shipping_address.postal_code}
                            <br />
                            {order.shipping_address.phone ? `Phone: ${order.shipping_address.phone}` : ""}
                          </p>
                        </div>
                      )}

                      <div className="space-y-2 bg-[#faf8f6] p-4 border border-black/6">
                        <p className="profile-label flex items-center gap-1.5 mb-2">
                          <CreditCard size={12} className="text-[#7A0C13]" />
                          Payment Summary
                        </p>
                        <div className="flex justify-between text-xs text-black/65">
                          <span>Subtotal</span>
                          <span className="tabular-nums">
                            {formatMoney(order.subtotal ?? order.item_subtotal ?? order.total, order.currency_code, isMinorUnit)}
                          </span>
                        </div>
                        {gstRupees > 0 && (
                          <div className="flex justify-between text-xs text-black/65">
                            <span>GST (5%)</span>
                            <span className="tabular-nums">
                              {formatMoney(gstRupees, order.currency_code, false)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-black/65">
                          <span>Insured Shipping</span>
                          <span>
                            {Number(order.shipping_total || 0) > 0
                              ? formatMoney(order.shipping_total, order.currency_code, isMinorUnit)
                              : "Complimentary"}
                          </span>
                        </div>
                        {Number(order.discount_total || 0) > 0 && (
                          <div className="flex justify-between text-xs text-emerald-700">
                            <span>Discount</span>
                            <span className="tabular-nums">
                              -{formatMoney(order.discount_total, order.currency_code, isMinorUnit)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between text-sm font-medium text-black pt-2 border-t border-black/10">
                          <span>Total Paid</span>
                          <span className="text-[#7A0C13] tabular-nums">
                            {formatMoney(displayTotal, order.currency_code, false)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-3 pt-2">
                      <Link
                        href="/contact"
                        className="profile-btn-outline py-2 px-4 text-[10px]"
                      >
                        <MessageSquare size={12} />
                        Need Help With This Order
                      </Link>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyOrdersPage;
