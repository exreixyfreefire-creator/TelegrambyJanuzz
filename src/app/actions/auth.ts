"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_COOKIE_NAME,
  createPendingPinToken,
  createSessionToken,
  getAuthCookieOptions,
  getConfiguredPin,
  parseAndVerifySessionToken,
  PIN_PENDING_COOKIE_NAME,
  PIN_PENDING_MAX_AGE,
  verifyPendingPinToken,
  verifyPinInput,
} from "@/lib/auth";
import {
  extractClientIp,
  recordSessionLogin,
  removeSession,
} from "@/lib/analytics";

export interface LoginActionState {
  error: string | null;
}

/**
 * Step 1: Verifies APP_ACCESS_PIN and redirects to the dedicated /onboarding
 * page so the user fills in their Device Name, Address, and optional Phone.
 */
export async function loginWithPin(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  if (!getConfiguredPin()) {
    return {
      error:
        "Server misconfiguration: APP_ACCESS_PIN is not set in environment variables.",
    };
  }

  const submittedPin = String(formData.get("pin") ?? "").trim();
  if (!submittedPin) {
    return { error: "Please enter the secret access code." };
  }

  if (!verifyPinInput(submittedPin)) {
    return { error: "Incorrect access code. Please try again." };
  }

  const pendingToken = await createPendingPinToken();
  const cookieStore = await cookies();
  cookieStore.set(
    PIN_PENDING_COOKIE_NAME,
    pendingToken,
    getAuthCookieOptions(PIN_PENDING_MAX_AGE)
  );

  redirect("/onboarding");
}

/**
 * Step 2: Validates required onboarding fields (Name, Device Name, Address;
 * Phone is optional), logs to analytics + Google Sheets, and unlocks Telegram.
 */
export async function completeOnboarding(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(PIN_PENDING_COOKIE_NAME)?.value;

  if (!(await verifyPendingPinToken(pendingToken))) {
    redirect("/login");
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  const deviceName = String(formData.get("deviceName") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  if (fullName.length < 2) {
    return { error: "Please enter your name to continue." };
  }
  if (deviceName.length < 2) {
    return { error: "Please enter your device name (e.g. Samsung A54, iPhone, Laptop)." };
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
    profile: { fullName, deviceName, address, phone },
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
