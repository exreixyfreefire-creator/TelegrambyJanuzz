"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_COOKIE_NAME,
  createPendingOnboardingToken,
  createSessionToken,
  getAuthCookieOptions,
  parseAndVerifySessionToken,
  parsePendingOnboardingToken,
  PIN_PENDING_COOKIE_NAME,
  PIN_PENDING_MAX_AGE,
} from "@/lib/auth";
import {
  extractClientIp,
  recordSessionLogin,
  removeSession,
} from "@/lib/analytics";
import { issueOtpForPhone, verifyOtpForPhone } from "@/lib/otp";
import {
  formatDisplayNumber,
  getAdminWhatsAppNumber,
  isWhatsAppProviderConfigured,
  normalizeWhatsAppNumber,
  sendWhatsAppMessage,
} from "@/lib/whatsapp";

export interface OtpActionState {
  step: "phone" | "otp";
  phoneDigits: string;
  displayPhone: string;
  error: string | null;
  info: string | null;
}

export interface LoginActionState {
  error: string | null;
}

/**
 * Step 1A: User submits their WhatsApp number.
 * Generates a 6-digit OTP, sends it to the user's WhatsApp, AND sends a
 * WhatsApp notification containing the user's number to admin (0762901453).
 */
export async function requestWhatsAppOtp(
  _prevState: OtpActionState,
  formData: FormData
): Promise<OtpActionState> {
  const rawPhone = String(formData.get("phone") ?? "").trim();
  const normalized = normalizeWhatsAppNumber(rawPhone);

  if (!normalized) {
    return {
      step: "phone",
      phoneDigits: "",
      displayPhone: "",
      error:
        "Please enter a valid WhatsApp number (e.g. 0771234567 or +94771234567).",
      info: null,
    };
  }

  if (!isWhatsAppProviderConfigured()) {
    return {
      step: "phone",
      phoneDigits: "",
      displayPhone: "",
      error:
        "WhatsApp OTP service is not configured on the server yet. Please set Green-API, UltraMsg, or Meta Cloud API variables in Railway.",
      info: null,
    };
  }

  const issued = issueOtpForPhone(normalized);
  if (!issued.ok || !issued.code) {
    return {
      step: "otp",
      phoneDigits: normalized,
      displayPhone: formatDisplayNumber(normalized),
      error: `Please wait ${issued.retryAfterSeconds ?? 45} seconds before requesting a new code.`,
      info: null,
    };
  }

  const displayPhone = formatDisplayNumber(normalized);
  const userMsg = [
    "*Telegram By JaNuzz*",
    "",
    `Your login verification code is: *${issued.code}*`,
    "",
    "This code expires in 5 minutes. Do not share it with anyone.",
  ].join("\n");

  const sendUserRes = await sendWhatsAppMessage(normalized, userMsg);
  if (!sendUserRes.ok) {
    console.error("[WhatsApp OTP] Failed to send to user:", sendUserRes.error);
    return {
      step: "phone",
      phoneDigits: "",
      displayPhone: "",
      error:
        "Could not send the WhatsApp code to that number. Please check your WhatsApp number and try again.",
      info: null,
    };
  }

  // Notify admin's WhatsApp (0762901453 / ADMIN_WHATSAPP_NUMBER) with the user's number
  const adminDigits = getAdminWhatsAppNumber();
  if (adminDigits && adminDigits !== normalized) {
    const timestamp = new Date().toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
    });
    const adminMsg = [
      "🔔 *New Login Request — Telegram By JaNuzz*",
      "",
      `User WhatsApp: ${displayPhone}`,
      `Time (LK): ${timestamp}`,
    ].join("\n");
    void sendWhatsAppMessage(adminDigits, adminMsg).catch((err) => {
      console.error("[WhatsApp OTP] Admin notification failed:", err);
    });
  }

  return {
    step: "otp",
    phoneDigits: normalized,
    displayPhone,
    error: null,
    info: `A 6-digit verification code has been sent to ${displayPhone} on WhatsApp.`,
  };
}

/**
 * Step 1B: Verifies the 6-digit WhatsApp OTP code.
 * Only allows proceeding to /onboarding if the exact code matches!
 */
export async function verifyWhatsAppOtp(
  prevState: OtpActionState,
  formData: FormData
): Promise<OtpActionState> {
  const phoneDigits =
    String(formData.get("phoneDigits") ?? "").trim() || prevState.phoneDigits;
  const code = String(formData.get("code") ?? "").trim();

  if (!phoneDigits) {
    return {
      step: "phone",
      phoneDigits: "",
      displayPhone: "",
      error: "Session expired. Please enter your WhatsApp number again.",
      info: null,
    };
  }

  const check = verifyOtpForPhone(phoneDigits, code);
  if (!check.ok) {
    return {
      step: "otp",
      phoneDigits,
      displayPhone: formatDisplayNumber(phoneDigits),
      error: check.error || "Invalid verification code.",
      info: null,
    };
  }

  const pendingToken = await createPendingOnboardingToken(phoneDigits);
  const cookieStore = await cookies();
  cookieStore.set(
    PIN_PENDING_COOKIE_NAME,
    pendingToken,
    getAuthCookieOptions(PIN_PENDING_MAX_AGE)
  );

  redirect("/onboarding");
}

/**
 * Step 2: Validates required onboarding fields (Name, Device Name, Address),
 * logs verified WhatsApp number + details to analytics & Google Sheets,
 * and unlocks Telegram By JaNuzz.
 */
export async function completeOnboarding(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(PIN_PENDING_COOKIE_NAME)?.value;
  const pending = await parsePendingOnboardingToken(pendingToken);

  if (!pending) {
    redirect("/login");
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  const deviceName = String(formData.get("deviceName") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const verifiedPhone = formatDisplayNumber(pending.verifiedPhone);

  if (fullName.length < 2) {
    return { error: "Please enter your name to continue." };
  }
  if (deviceName.length < 2) {
    return {
      error:
        "Please enter your device name (e.g. Samsung A54, iPhone 13, Laptop).",
    };
  }
  if (address.length < 2) {
    return { error: "Please enter your address or city to continue." };
  }

  const { token, sessionId } = await createSessionToken();
  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? "";
  const ip = extractClientIp(
    headerStore.get("x-forwarded-for"),
    headerStore.get("x-real-ip")
  );

  await recordSessionLogin(sessionId, {
    userAgent,
    ip,
    profile: {
      fullName,
      deviceName,
      address,
      phone: verifiedPhone,
    },
  });

  cookieStore.delete(PIN_PENDING_COOKIE_NAME);
  cookieStore.set(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  redirect("/");
}

/**
 * Locks the web app by clearing ONLY the local HttpOnly app cookie.
 * NEVER logs out or terminates the server-side Telegram MTProto session.
 */
export async function lockSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const verified = await parseAndVerifySessionToken(token);
  if (verified) {
    removeSession(verified.sessionId);
  }
  cookieStore.delete(AUTH_COOKIE_NAME);
  cookieStore.delete(PIN_PENDING_COOKIE_NAME);
  redirect("/login");
}
