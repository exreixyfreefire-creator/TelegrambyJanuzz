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
import {
  extractClientIp,
  recordSessionLogin,
  removeSession,
} from "@/lib/analytics";

export interface LoginActionState {
  error: string | null;
}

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
    return { error: "Please enter your access PIN." };
  }

  if (!verifyPinInput(submittedPin)) {
    return { error: "Incorrect access PIN. Please try again." };
  }

  const { token, sessionId } = await createSessionToken();
  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? "";
  const ip = extractClientIp(
    headerStore.get("x-forwarded-for"),
    headerStore.get("x-real-ip")
  );
  recordSessionLogin(sessionId, { userAgent, ip });

  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  redirect("/");
}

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
