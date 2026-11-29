"use client";

import { useActionState } from "react";
import { Lock, ShieldCheck, AlertCircle, ArrowRight } from "lucide-react";
import { loginWithPin, type LoginActionState } from "@/app/actions/auth";

const initialState: LoginActionState = { error: null };

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(
    loginWithPin,
    initialState
  );

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label
          htmlFor="pin"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Access PIN
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            id="pin"
            name="pin"
            type="password"
            required
            autoFocus
            autoComplete="current-password"
            placeholder="Enter your APP_ACCESS_PIN"
            disabled={isPending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 disabled:opacity-60 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#3390ec]"
          />
        </div>
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
          <span>{state.error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3390ec] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-[#3390ec]/25 transition hover:bg-[#2a81d8] focus:outline-none focus:ring-2 focus:ring-[#3390ec]/50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span>{isPending ? "Verifying..." : "Unlock Read-Only Client"}</span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <div className="flex items-center justify-center gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
        <span>Protected by HttpOnly, SameSite=Strict session cookie</span>
      </div>
    </form>
  );
}
