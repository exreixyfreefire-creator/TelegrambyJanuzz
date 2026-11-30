"use client";

import { useActionState, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import {
  requestWhatsAppOtp,
  verifyWhatsAppOtp,
  type OtpActionState,
} from "@/app/actions/auth";

const initialState: OtpActionState = {
  step: "phone",
  phoneDigits: "",
  displayPhone: "",
  error: null,
  info: null,
};

export function LoginForm() {
  const [phoneInput, setPhoneInput] = useState("");
  const [manualBack, setManualBack] = useState(false);

  const [reqState, reqAction, isSending] = useActionState(
    async (prev: OtpActionState, fd: FormData) => {
      setManualBack(false);
      return requestWhatsAppOtp(prev, fd);
    },
    initialState
  );

  const [verifyState, verifyAction, isVerifying] = useActionState(
    verifyWhatsAppOtp,
    initialState
  );

  const activeStep: "phone" | "otp" = manualBack
    ? "phone"
    : reqState.step === "otp"
      ? "otp"
      : "phone";

  const activePhoneDigits = reqState.phoneDigits;
  const activeDisplayPhone = reqState.displayPhone;
  const errorMessage =
    activeStep === "otp"
      ? verifyState.error || reqState.error
      : reqState.error;

  if (activeStep === "otp" && activePhoneDigits) {
    return (
      <div className="space-y-4">
        {reqState.info && !errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            <span>{reqState.info}</span>
          </div>
        )}

        <form action={verifyAction} className="space-y-4">
          <input type="hidden" name="phoneDigits" value={activePhoneDigits} />

          <div>
            <label
              htmlFor="otp-code"
              className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              6-Digit WhatsApp Code
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="otp-code"
                name="code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                autoComplete="one-time-code"
                placeholder="Enter 6-digit code"
                disabled={isVerifying}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-center font-mono text-lg font-semibold tracking-[0.35em] text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 disabled:opacity-60 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100"
              />
            </div>
            <p className="mt-1.5 text-center text-xs text-slate-500 dark:text-slate-400">
              Sent to <span className="font-semibold">{activeDisplayPhone}</span>
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3390ec] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-[#3390ec]/25 transition hover:bg-[#2a81d8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{isVerifying ? "Verifying..." : "Verify & Continue"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="flex items-center justify-between pt-1 text-xs">
          <button
            type="button"
            onClick={() => setManualBack(true)}
            className="inline-flex items-center gap-1 font-medium text-slate-500 transition hover:text-[#3390ec] dark:text-slate-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Change number</span>
          </button>

          <form action={reqAction}>
            <input type="hidden" name="phone" value={activePhoneDigits} />
            <button
              type="submit"
              disabled={isSending}
              className="font-semibold text-[#3390ec] transition hover:underline disabled:opacity-50"
            >
              {isSending ? "Sending..." : "Resend code"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <form action={reqAction} className="space-y-5">
      <div>
        <label
          htmlFor="whatsapp-phone"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Your WhatsApp Number
        </label>
        <div className="relative">
          <MessageCircle
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500"
            aria-hidden="true"
          />
          <input
            id="whatsapp-phone"
            name="phone"
            type="tel"
            required
            autoFocus
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            autoComplete="tel"
            placeholder="e.g. 077 123 4567"
            disabled={isSending}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white focus:ring-2 focus:ring-[#3390ec]/20 disabled:opacity-60 dark:border-[#232e3c] dark:bg-[#0e1621] dark:text-slate-100 dark:placeholder-slate-500"
          />
        </div>
        <p className="mt-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
          We will send a 6-digit verification code to your WhatsApp.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <span>{errorMessage}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={isSending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-500/25 transition hover:bg-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span>
          {isSending ? "Sending WhatsApp Code..." : "Send Verification Code"}
        </span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <div className="flex items-center justify-center gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
        <span>Verified via WhatsApp • HttpOnly Secure Session</span>
      </div>
    </form>
  );
}
