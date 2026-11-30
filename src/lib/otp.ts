import "server-only";
import crypto from "crypto";
import { constantTimeEqual } from "@/lib/auth";

interface OtpRecord {
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds between resends
const MAX_VERIFY_ATTEMPTS = 5;

const globalForOtp = globalThis as unknown as {
  __tgProxyOtpStore?: Map<string, OtpRecord>;
};

function getOtpStore(): Map<string, OtpRecord> {
  if (!globalForOtp.__tgProxyOtpStore) {
    globalForOtp.__tgProxyOtpStore = new Map();
  }
  return globalForOtp.__tgProxyOtpStore;
}

function hashOtp(phoneDigits: string, code: string): string {
  const secret =
    process.env.APP_ACCESS_PIN?.trim() ||
    process.env.TELEGRAM_API_HASH?.trim() ||
    "januzz-otp-secret";
  return crypto
    .createHmac("sha256", secret)
    .update(`${phoneDigits}:${code}`)
    .digest("hex");
}

function pruneExpired(store: Map<string, OtpRecord>) {
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (v.expiresAt <= now) {
      store.delete(k);
    }
  }
}

/**
 * Generates a cryptographically secure 6-digit OTP for the normalized phone number.
 * Enforces a 45-second resend cooldown to prevent spam.
 */
export function issueOtpForPhone(phoneDigits: string): {
  ok: boolean;
  code?: string;
  retryAfterSeconds?: number;
} {
  const store = getOtpStore();
  pruneExpired(store);

  const now = Date.now();
  const existing = store.get(phoneDigits);
  if (existing && now - existing.createdAt < RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil(
      (RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000
    );
    return { ok: false, retryAfterSeconds };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  store.set(phoneDigits, {
    codeHash: hashOtp(phoneDigits, code),
    createdAt: now,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
  });

  return { ok: true, code };
}

/**
 * Verifies the 6-digit OTP in constant time. Deletes the OTP immediately on success
 * or after 5 failed attempts.
 */
export function verifyOtpForPhone(
  phoneDigits: string,
  submittedCode: string
): { ok: boolean; error?: string } {
  const store = getOtpStore();
  const record = store.get(phoneDigits);

  if (!record) {
    return {
      ok: false,
      error: "Verification code expired or not requested. Please request a new code.",
    };
  }

  if (Date.now() > record.expiresAt) {
    store.delete(phoneDigits);
    return {
      ok: false,
      error: "This verification code has expired. Please request a new code.",
    };
  }

  record.attempts += 1;
  if (record.attempts > MAX_VERIFY_ATTEMPTS) {
    store.delete(phoneDigits);
    return {
      ok: false,
      error: "Too many incorrect attempts. Please request a new code.",
    };
  }

  const cleanCode = submittedCode.replace(/[^\d]/g, "");
  if (cleanCode.length !== 6) {
    return { ok: false, error: "Please enter the 6-digit code sent to your WhatsApp." };
  }

  const expectedHash = hashOtp(phoneDigits, cleanCode);
  if (!constantTimeEqual(record.codeHash, expectedHash)) {
    const remaining = MAX_VERIFY_ATTEMPTS - record.attempts;
    return {
      ok: false,
      error:
        remaining > 0
          ? `Incorrect code. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`
          : "Too many incorrect attempts. Please request a new code.",
    };
  }

  // One-time use: remove immediately upon successful verification
  store.delete(phoneDigits);
  return { ok: true };
}
