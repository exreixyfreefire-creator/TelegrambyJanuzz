"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getAuthCookieOptions,
  getConfiguredPin,
  parseAndVerifySessionToken,
  verifyPinInput,
} from "@/lib/auth";
import { recordSessionLogin, removeSession } from "@/lib/analytics";

export interface LoginActionState {
  error: string | null;
}

/**
 * Verifies the user's access PIN against APP_ACCESS_PIN, sets an HttpOnly
 * SameSite=Strict cookie with a unique session ID, and records login analytics.
 */
export async function loginWithPin(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  if (!getConfiguredPin()) {
    return {
      error:
        "Server misconfiguration: APP_ACCESS_PIN is not set in .env.local.",
    };
  }

  const submittedPin = String(formData.get("pin") ?? "").trim();
  if (!submittedPin) {
    return { error: "Please enter your access PIN." };
  }

  if (!verifyPinInput(submittedPin)) {
    return { error: "Incorrect access PIN. Please try again." };
  }

  const { token, sessionId } = await createSessionToken();
  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? "";
  recordSessionLogin(sessionId, userAgent);

  const cookieStore = await cookies();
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
  redirect("/login");
}
