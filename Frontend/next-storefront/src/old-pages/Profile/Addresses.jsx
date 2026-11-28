"use client";
import React, { useEffect, useState } from "react";
import {
  getCustomerAddresses,
  createCustomerAddress,
  updateCustomerAddress,
  deleteCustomerAddress,
} from "../../lib/medusa-auth";
import { MapPin, Plus, Pencil, Trash2, Loader2, X, Star, Phone, Building2 } from "lucide-react";
import toast from "react-hot-toast";

const emptyForm = {
  first_name: "",
  last_name: "",
  address_1: "",
  address_2: "",
  city: "",
  province: "",
  postal_code: "",
  country_code: "in",
  phone: "",
  company: "",
  is_default_shipping: false,
  is_default_billing: false,
};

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

const Addresses = () => {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [settingDefaultId, setSettingDefaultId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const loadAddresses = async () => {
    setLoading(true);
    try {
      const list = await getCustomerAddresses();
      setAddresses(list);
    } catch (e) {
      toast.error(e.message || "Could not load addresses", toastOptions);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAddresses();
  }, []);

  const openAdd = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      is_default_shipping: addresses.length === 0,
      is_default_billing: addresses.length === 0,
    });
    setModalOpen(true);
  };

  const openEdit = (addr) => {
    setEditingId(addr.id);
    setForm({
      first_name: addr.first_name || "",
      last_name: addr.last_name || "",
      address_1: addr.address_1 || "",
      address_2: addr.address_2 || "",
      city: addr.city || "",
      province: addr.province || "",
      postal_code: addr.postal_code || "",
      country_code: addr.country_code || "in",
      phone: addr.phone || "",
      company: addr.company || "",
      is_default_shipping: !!addr.is_default_shipping,
      is_default_billing: !!addr.is_default_billing,
    });
    setModalOpen(true);
  };

  const handleSetDefault = async (addr) => {
    setSettingDefaultId(addr.id);
    try {
      await updateCustomerAddress(addr.id, {
        first_name: addr.first_name || "",
        last_name: addr.last_name || "",
        address_1: addr.address_1 || "",
        address_2: addr.address_2 || "",
        city: addr.city || "",
        province: addr.province || "",
        postal_code: addr.postal_code || "",
        country_code: addr.country_code || "in",
        phone: addr.phone || "",
        company: addr.company || "",
        is_default_shipping: true,
        is_default_billing: true,
      });
      toast.success("Default delivery address updated", toastOptions);
      await loadAddresses();
    } catch (err) {
      toast.error(err.message || "Could not set default address", toastOptions);
    } finally {
      setSettingDefaultId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await updateCustomerAddress(editingId, form);
        toast.success("Address updated", toastOptions);
      } else {
        await createCustomerAddress(form);
        toast.success("Address saved", toastOptions);
      }
      setModalOpen(false);
      await loadAddresses();
    } catch (err) {
      toast.error(err.message || "Could not save address", toastOptions);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Remove this address from your account?")) return;
    try {
      await deleteCustomerAddress(id);
      toast.success("Address removed", toastOptions);
      await loadAddresses();
    } catch (err) {
      toast.error(err.message || "Could not delete address", toastOptions);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-black/6">
        <div>
          <p className="text-sm font-medium text-black">
            {addresses.length} Saved {addresses.length === 1 ? "Location" : "Locations"}
          </p>
          <p className="text-xs text-black/50 mt-0.5">
            Your default address is pre-filled at checkout for faster insured delivery.
          </p>
        </div>
        <button type="button" className="profile-btn-primary" onClick={openAdd}>
          <Plus size={14} />
          Add New Address
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#7A0C13]" />
        </div>
      ) : addresses.length === 0 ? (
        <div className="profile-empty">
          <MapPin className="profile-empty-icon" strokeWidth={1} />
          <h2 className="font-display text-2xl font-light mb-2">No addresses saved yet</h2>
          <p className="text-sm text-black/50 mb-6 max-w-sm mx-auto">
            Save your home or studio delivery address for seamless checkout and white-glove shipping.
          </p>
          <button type="button" className="profile-btn-primary" onClick={openAdd}>
            <Plus size={14} />
            Add Your First Address
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {addresses.map((addr) => {
            const isDefault = addr.is_default_shipping || addr.is_default_billing;
            return (
              <div
                key={addr.id}
                className={`profile-address-card flex flex-col justify-between ${
                  isDefault ? "border-[#7A0C13]/35 bg-[#faf8f6]/70" : ""
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap gap-1.5">
                      {addr.is_default_shipping && (
                        <span className="profile-address-default mb-0">Default Shipping</span>
                      )}
                      {addr.is_default_billing && (
                        <span className="px-2 py-0.5 text-[9px] uppercase tracking-wider bg-black/5 text-black/70">
                          Default Billing
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="font-medium text-base text-black">
                    {addr.first_name} {addr.last_name}
                  </p>
                  {addr.company && (
                    <p className="text-xs text-black/55 mt-1 flex items-center gap-1.5">
                      <Building2 size={12} />
                      {addr.company}
                    </p>
                  )}
                  <p className="text-sm text-black/75 mt-3 leading-relaxed">
                    {addr.address_1}
                    {addr.address_2 && <>, {addr.address_2}</>}
                    <br />
                    {addr.city}
                    {addr.province && `, ${addr.province}`} — {addr.postal_code}
                    <br />
                    {addr.country_code?.toUpperCase() === "IN" ? "India" : addr.country_code?.toUpperCase()}
                  </p>
                  {addr.phone && (
                    <p className="text-xs text-black/55 mt-2.5 flex items-center gap-1.5">
                      <Phone size={12} />
                      {addr.phone}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-black/6">
                  {!isDefault && (
                    <button
                      type="button"
                      disabled={settingDefaultId === addr.id}
                      className="profile-btn-outline py-2 px-3 text-[9px]"
                      onClick={() => handleSetDefault(addr)}
                    >
                      {settingDefaultId === addr.id ? (
                        <Loader2 size={11} className="animate-spin" />
                      ) : (
                        <Star size={11} />
                      )}
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    className="profile-btn-outline py-2 px-3 text-[9px]"
                    onClick={() => openEdit(addr)}
                  >
                    <Pencil size={11} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="profile-btn-outline py-2 px-3 text-[9px] text-[#7A0C13] border-[#7A0C13]/30 ml-auto"
                    onClick={() => handleDelete(addr.id)}
                  >
                    <Trash2 size={11} />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="profile-modal-overlay"
          onClick={() => !saving && setModalOpen(false)}
          role="presentation"
        >
          <div
            className="profile-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-black/8">
              <div>
                <p className="profile-eyebrow mb-1">Delivery Details</p>
                <h2 className="font-display text-2xl text-black">
                  {editingId ? "Edit Address" : "Add New Address"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="p-2 text-black/50 hover:text-black"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="profile-label">First Name</label>
                  <input
                    className="profile-input"
                    value={form.first_name}
                    onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="profile-label">Last Name</label>
                  <input
                    className="profile-input"
                    value={form.last_name}
                    onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="profile-label">Phone Number</label>
                  <input
                    className="profile-input"
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="profile-label">Company / Studio (Optional)</label>
                  <input
                    className="profile-input"
                    value={form.company}
                    onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label className="profile-label">Street / House / Building</label>
                <input
                  className="profile-input"
                  value={form.address_1}
                  onChange={(e) => setForm((f) => ({ ...f, address_1: e.target.value }))}
                  required
                />
              </div>

              <div>
                <label className="profile-label">Apartment / Landmark (Optional)</label>
                <input
                  className="profile-input"
                  value={form.address_2}
                  onChange={(e) => setForm((f) => ({ ...f, address_2: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="profile-label">City</label>
                  <input
                    className="profile-input"
                    value={form.city}
                    onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="profile-label">State</label>
                  <input
                    className="profile-input"
                    value={form.province}
                    onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="profile-label">PIN Code</label>
                  <input
                    className="profile-input"
                    value={form.postal_code}
                    onChange={(e) => setForm((f) => ({ ...f, postal_code: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-2 text-xs text-black/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_default_shipping}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, is_default_shipping: e.target.checked }))
                    }
                  />
                  Set as default shipping address
                </label>
                <label className="flex items-center gap-2 text-xs text-black/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_default_billing}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, is_default_billing: e.target.checked }))
                    }
                  />
                  Set as default billing address
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-black/8">
                <button
                  type="button"
                  className="profile-btn-outline"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="profile-btn-primary" disabled={saving}>
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  {editingId ? "Save Address" : "Add Address"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Addresses;
