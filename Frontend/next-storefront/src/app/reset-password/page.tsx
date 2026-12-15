"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { updatePasswordWithToken } from "../../lib/medusa-auth";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams?.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast.error("Missing or invalid password reset token.");
      return;
    }
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await updatePasswordWithToken(token, password);
      toast.success("Your password has been updated. Please sign in.");
      router.push("/login");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white border border-black/10 p-8 text-center">
          <h1 className="font-display text-2xl font-light text-black mb-3">Reset Link Required</h1>
          <p className="text-sm text-black/60 mb-6">
            This page requires a valid password reset link sent to your email address.
          </p>
          <Link
            href="/login?forgot=1"
            className="inline-block px-6 py-3 bg-[#7A0C13] text-white text-xs uppercase tracking-[0.2em]"
          >
            Request New Reset Link
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-white border border-black/10 p-8">
        <h1 className="font-display text-2xl font-light text-black mb-2">Choose New Password</h1>
        <p className="text-xs text-black/55 mb-6">
          Enter a strong password of at least 8 characters for your Safina Carpets account.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-black/60 mb-1.5">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-black/15 px-3 py-2.5 text-sm focus:outline-none focus:border-[#7A0C13]"
              placeholder="Minimum 8 characters"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-black/60 mb-1.5">
              Confirm Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full border border-black/15 px-3 py-2.5 text-sm focus:outline-none focus:border-[#7A0C13]"
              placeholder="Re-enter new password"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-[#7A0C13] text-white text-xs uppercase tracking-[0.2em] disabled:opacity-60"
          >
            {submitting ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
