export const AUTH_COOKIE_NAME = "tg_ro_session";
export const PIN_PENDING_COOKIE_NAME = "tg_ro_pin_pending";
export const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
export const PIN_PENDING_MAX_AGE = 60 * 10; // 10 minutes to finish onboarding

const SESSION_CONTEXT = "tg-readonly-proxy-v2";
const PENDING_CONTEXT = "tg-readonly-pending-v2";

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function generateSessionId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return toHex(bytes.buffer);
}

export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);

  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;

  for (let i = 0; i < maxLen; i += 1) {
    const aByte = i < aBytes.length ? aBytes[i] : 0;
    const bByte = i < bBytes.length ? bBytes[i] : 0;
    diff |= aByte ^ bByte;
  }

  return diff === 0;
}

function getSigningSecret(): string | null {
  const secret =
    process.env.APP_ACCESS_PIN?.trim() ||
    process.env.TELEGRAM_API_HASH?.trim() ||
    "";
  return secret.length > 0 ? secret : null;
}

async function computeHmac(
  payload: string,
  secret: string,
  context: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`${context}:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return toHex(signature);
}

export function getConfiguredPin(): string | null {
  const pin = process.env.APP_ACCESS_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

export function verifyPinInput(submittedPin: string): boolean {
  const configuredPin = getConfiguredPin();
  if (!configuredPin) return false;
  return constantTimeEqual(submittedPin, configuredPin);
}

/**
 * Signed short-lived cookie proving the user verified their WhatsApp OTP
 * and carrying their verified phone number into the /onboarding page.
 */
export async function createPendingOnboardingToken(
  verifiedPhoneDigits: string
): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("Signing secret (APP_ACCESS_PIN) is not configured.");
  }
  const expiresAt = Math.floor(Date.now() / 1000) + PIN_PENDING_MAX_AGE;
  const payload = `p2.${verifiedPhoneDigits}.${expiresAt}`;
  const sig = await computeHmac(payload, secret, PENDING_CONTEXT);
  return `${payload}.${sig}`;
}

export async function parsePendingOnboardingToken(
  token: string | undefined | null
): Promise<{ verifiedPhone: string; expiresAt: number } | null> {
  if (!token) return null;
  const secret = getSigningSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 4) return null;

  const [version, verifiedPhone, expiresAtRaw, providedSig] = parts;
  if (version !== "p2" || !verifiedPhone || !expiresAtRaw || !providedSig) {
    return null;
  }

  const expiresAt = Number.parseInt(expiresAtRaw, 10);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
    return null;
  }

  const expectedSig = await computeHmac(
    `${version}.${verifiedPhone}.${expiresAtRaw}`,
    secret,
    PENDING_CONTEXT
  );
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return null;
  }

  return { verifiedPhone, expiresAt };
}

export interface VerifiedSession {
  sessionId: string;
  expiresAt: number;
}

export async function createSessionToken(): Promise<{
  token: string;
  sessionId: string;
}> {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("Signing secret (APP_ACCESS_PIN) is not configured.");
  }

  const sessionId = generateSessionId();
  const expiresAt = Math.floor(Date.now() / 1000) + AUTH_COOKIE_MAX_AGE;
  const payload = `v2.${sessionId}.${expiresAt}`;
  const signature = await computeHmac(payload, secret, SESSION_CONTEXT);
  return {
    token: `${payload}.${signature}`,
    sessionId,
  };
}

export async function parseAndVerifySessionToken(
  token: string | undefined | null
): Promise<VerifiedSession | null> {
  if (!token) return null;

  const secret = getSigningSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 4) return null;

  const [version, sessionId, expiresAtRaw, providedSig] = parts;
  if (version !== "v2" || !sessionId || !expiresAtRaw || !providedSig) {
    return null;
  }

  const expiresAt = Number.parseInt(expiresAtRaw, 10);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
    return null;
  }

  const payload = `${version}.${sessionId}.${expiresAtRaw}`;
  const expectedSig = await computeHmac(payload, secret, SESSION_CONTEXT);
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return null;
  }

  return { sessionId, expiresAt };
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<boolean> {
  const parsed = await parseAndVerifySessionToken(token);
  return parsed !== null;
}

export function getAuthCookieOptions(maxAge = AUTH_COOKIE_MAX_AGE) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
