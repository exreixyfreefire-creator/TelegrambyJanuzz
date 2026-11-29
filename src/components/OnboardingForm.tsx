"use client";

import { useActionState } from "react";
import {
  AlertCircle,
  ArrowRight,
  MapPin,
  Phone,
  Smartphone,
  User,
} from "lucide-react";
import { completeOnboarding, type LoginActionState } from "@/app/actions/auth";

const initialState: LoginActionState = { error: null };

export function OnboardingForm() {
  const [state, formAction, isPending] = useActionState(
    completeOnboarding,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label
          htmlFor="fullName"
          className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          Your Name <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="fullName"
            name="fullName"
            type="text"
            required
            minLength={2}
            autoFocus
            placeholder="e.g. Kasun Perera"
            disabled={isPending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="deviceName"
          className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          Device Name <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <Smartphone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="deviceName"
            name="deviceName"
            type="text"
            required
            minLength={2}
            placeholder="e.g. Samsung A54 / iPhone 13 / Laptop"
            disabled={isPending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="address"
          className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          Address / City <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="address"
            name="address"
            type="text"
            required
            minLength={2}
            placeholder="e.g. Kandy / Colombo / Galle"
            disabled={isPending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="phone"
          className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
        >
          Phone Number{" "}
          <span className="font-normal text-slate-400">(Optional)</span>
        </label>
        <div className="relative">
          <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="phone"
            name="phone"
            type="tel"
            placeholder="e.g. 07X XXX XXXX (Optional)"
            disabled={isPending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100"
          />
        </div>
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <span>{state.error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3390ec] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-[#3390ec]/25 transition hover:bg-[#2481cc] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span>{isPending ? "Opening Telegram..." : "Continue to Telegram"}</span>
        <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}
