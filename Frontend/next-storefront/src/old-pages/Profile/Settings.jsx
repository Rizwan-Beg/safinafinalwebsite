"use client";
import React, { useContext, useState, useEffect } from "react";
import Link from "next/link";
import { AuthContext } from "../../context/AuthContext";
import {
  Bell,
  Globe,
  Shield,
  LogOut,
  ChevronRight,
  Mail,
  BookOpen,
  Calendar,
} from "lucide-react";
import toast from "react-hot-toast";

const PREFS_KEY = "safina_client_prefs";

const Settings = () => {
  const { user, logout } = useContext(AuthContext);
  const [prefs, setPrefs] = useState({
    orderUpdates: true,
    privatePreviews: true,
    careReminders: false,
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      if (saved) setPrefs((p) => ({ ...p, ...JSON.parse(saved) }));
    } catch {
      // ignore storage errors
    }
  }, []);

  const togglePref = (key) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      toast.success("Preference saved", {
        style: {
          borderRadius: "0",
          background: "#000",
          color: "#fff",
          fontSize: "10px",
          textTransform: "uppercase",
          letterSpacing: "0.12em",
        },
      });
      return next;
    });
  };

  return (
    <div className="space-y-8">
      <section>
        <h3 className="profile-label mb-3">Regional &amp; Pricing</h3>
        <div className="profile-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Globe size={18} className="text-[#7A0C13]" strokeWidth={1.35} />
            <div>
              <p className="text-sm text-black font-medium">Display Currency &amp; Region</p>
              <p className="text-xs text-black/50 mt-0.5">
                All boutique prices are shown in INR inclusive of GST &amp; insured Pan-India delivery
              </p>
            </div>
          </div>
          <div className="px-4 py-2 text-[10px] uppercase tracking-[0.2em] bg-black text-white">
            🇮🇳 ₹ INR (India)
          </div>
        </div>
      </section>

      <section>
        <h3 className="profile-label mb-3">Communication Preferences</h3>
        <div className="profile-card space-y-4">
          {[
            {
              key: "orderUpdates",
              title: "Order & Dispatch Notifications",
              desc: `Real-time order confirmations and courier tracking sent to ${user?.email || "your email"}.`,
            },
            {
              key: "privatePreviews",
              title: "Private Collection & Sale Previews",
              desc: "Early access to limited-edition Kashmiri & Persian arrivals and seasonal sales.",
            },
            {
              key: "careReminders",
              title: "Annual Rug Care & Conservation Guide",
              desc: "Seasonal tips for maintaining natural wool and silk carpets.",
            },
          ].map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-4 pb-4 border-b border-black/6 last:border-b-0 last:pb-0"
            >
              <div className="flex items-start gap-3">
                <Bell size={16} className="text-[#7A0C13] mt-0.5 shrink-0" strokeWidth={1.35} />
                <div>
                  <p className="text-sm text-black font-medium">{item.title}</p>
                  <p className="text-xs text-black/50 mt-0.5">{item.desc}</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs[item.key]}
                onClick={() => togglePref(item.key)}
                className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                  prefs[item.key] ? "bg-[#7A0C13]" : "bg-black/15"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${
                    prefs[item.key] ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="profile-label mb-3">Security &amp; Sign-In</h3>
        <div className="space-y-3">
          <div className="profile-card flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Shield size={18} className="text-[#7A0C13]" strokeWidth={1.35} />
              <div>
                <p className="text-sm text-black font-medium">Account Password</p>
                <p className="text-xs text-black/50">Send a secure password reset link to your email</p>
              </div>
            </div>
            <Link href="/login?forgot=1" className="profile-btn-outline py-2 px-4 text-[10px]">
              Reset Password
            </Link>
          </div>

          <div className="profile-card flex items-center gap-3">
            <Mail size={18} className="text-[#7A0C13]" strokeWidth={1.35} />
            <div>
              <p className="text-sm text-black font-medium">Primary Login Email</p>
              <p className="text-xs text-black/65 mt-0.5">{user?.email}</p>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h3 className="profile-label mb-3">Client Services</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            href="/guide"
            className="profile-card flex items-center justify-between hover:border-[#7A0C13]/40 transition-colors"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-black">
              <BookOpen size={16} className="text-[#7A0C13]" />
              Rug Sizing &amp; Care Guide
            </span>
            <ChevronRight size={14} className="text-black/40" />
          </Link>
          <Link
            href="/appointment"
            className="profile-card flex items-center justify-between hover:border-[#7A0C13]/40 transition-colors"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-black">
              <Calendar size={16} className="text-[#7A0C13]" />
              Book Private Consultation
            </span>
            <ChevronRight size={14} className="text-black/40" />
          </Link>
        </div>
      </section>

      <section className="pt-4 border-t border-black/6">
        <button
          type="button"
          onClick={logout}
          className="w-full sm:w-auto flex items-center justify-center gap-2 border border-[#7A0C13] text-[#7A0C13] px-8 py-3 text-[10px] uppercase tracking-[0.2em] hover:bg-[#7A0C13] hover:text-white transition-colors cursor-pointer"
        >
          <LogOut size={14} />
          Sign Out of Account
        </button>
      </section>
    </div>
  );
};

export default Settings;
