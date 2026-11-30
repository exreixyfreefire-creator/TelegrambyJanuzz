import "server-only";

export interface WhatsAppSendResult {
  ok: boolean;
  provider: string;
  error?: string;
}

/**
 * Normalizes Sri Lankan or international WhatsApp numbers to E.164 digits
 * without a leading '+' (e.g. "0762901453" -> "94762901453", "+94 77 123 4567" -> "94771234567").
 */
export function normalizeWhatsAppNumber(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;

  // Sri Lankan local 10-digit format: 07XXXXXXXX -> 947XXXXXXXX
  if (digits.length === 10 && digits.startsWith("0")) {
    return `94${digits.slice(1)}`;
  }

  // Sri Lankan 9-digit mobile without leading 0: 7XXXXXXXX -> 947XXXXXXXX
  if (digits.length === 9 && digits.startsWith("7")) {
    return `94${digits}`;
  }

  // Already has country code (e.g. 947XXXXXXXX or other international 10-15 digits)
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }

  return null;
}

export function formatDisplayNumber(normalizedDigits: string): string {
  return `+${normalizedDigits}`;
}

export function getAdminWhatsAppNumber(): string {
  const envNum = process.env.ADMIN_WHATSAPP_NUMBER?.trim();
  if (envNum) {
    const normalized = normalizeWhatsAppNumber(envNum);
    if (normalized) return normalized;
  }
  return "94762901453";
}

export function isWhatsAppProviderConfigured(): boolean {
  return Boolean(
    (process.env.GREEN_API_ID_INSTANCE?.trim() &&
      process.env.GREEN_API_TOKEN_INSTANCE?.trim()) ||
      (process.env.ULTRAMSG_INSTANCE_ID?.trim() &&
        process.env.ULTRAMSG_TOKEN?.trim()) ||
      (process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim() &&
        process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim()) ||
      process.env.WHATSAPP_WEBHOOK_URL?.trim()
  );
}

/**
 * Sends a WhatsApp text message using whichever provider is configured in
 * environment variables:
 * 1. Green-API (GREEN_API_ID_INSTANCE + GREEN_API_TOKEN_INSTANCE) — Free QR scan!
 * 2. UltraMsg (ULTRAMSG_INSTANCE_ID + ULTRAMSG_TOKEN)
 * 3. Meta WhatsApp Cloud API (WHATSAPP_CLOUD_PHONE_NUMBER_ID + WHATSAPP_CLOUD_ACCESS_TOKEN)
 * 4. Custom HTTP Webhook (WHATSAPP_WEBHOOK_URL)
 */
export async function sendWhatsAppMessage(
  toDigits: string,
  message: string
): Promise<WhatsAppSendResult> {
  // 1. Green-API (easiest free QR-scan setup)
  const greenId = process.env.GREEN_API_ID_INSTANCE?.trim();
  const greenToken = process.env.GREEN_API_TOKEN_INSTANCE?.trim();
  if (greenId && greenToken) {
    const apiHost =
      process.env.GREEN_API_HOST?.trim().replace(/\/$/, "") ||
      "https://api.green-api.com";
    const url = `${apiHost}/waInstance${encodeURIComponent(greenId)}/sendMessage/${encodeURIComponent(greenToken)}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: `${toDigits}@c.us`,
          message,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          provider: "green-api",
          error: `Green-API HTTP ${res.status}: ${errText.slice(0, 140)}`,
        };
      }
      return { ok: true, provider: "green-api" };
    } catch (err) {
      return {
        ok: false,
        provider: "green-api",
        error: err instanceof Error ? err.message : "Green-API request failed.",
      };
    }
  }

  // 2. UltraMsg
  const ultraInstance = process.env.ULTRAMSG_INSTANCE_ID?.trim();
  const ultraToken = process.env.ULTRAMSG_TOKEN?.trim();
  if (ultraInstance && ultraToken) {
    const url = `https://api.ultramsg.com/${encodeURIComponent(ultraInstance)}/messages/chat`;
    try {
      const body = new URLSearchParams({
        token: ultraToken,
        to: `+${toDigits}`,
        body: message,
      });
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          provider: "ultramsg",
          error: `UltraMsg HTTP ${res.status}: ${errText.slice(0, 140)}`,
        };
      }
      return { ok: true, provider: "ultramsg" };
    } catch (err) {
      return {
        ok: false,
        provider: "ultramsg",
        error: err instanceof Error ? err.message : "UltraMsg request failed.",
      };
    }
  }

  // 3. Official Meta WhatsApp Cloud API
  const cloudPhoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const cloudToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  if (cloudPhoneId && cloudToken) {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(cloudPhoneId)}/messages`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cloudToken}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: toDigits,
          type: "text",
          text: { body: message },
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          provider: "meta-cloud",
          error: `Meta Cloud API HTTP ${res.status}: ${errText.slice(0, 140)}`,
        };
      }
      return { ok: true, provider: "meta-cloud" };
    } catch (err) {
      return {
        ok: false,
        provider: "meta-cloud",
        error:
          err instanceof Error ? err.message : "Meta Cloud API request failed.",
      };
    }
  }

  // 4. Custom WhatsApp Webhook (e.g., self-hosted WAHA / Baileys bot)
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
    if (webhookSecret) {
      headers["x-webhook-secret"] = webhookSecret;
    }
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          to: toDigits,
          phone: `+${toDigits}`,
          message,
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: "webhook",
          error: `Webhook HTTP ${res.status}`,
        };
      }
      return { ok: true, provider: "webhook" };
    } catch (err) {
      return {
        ok: false,
        provider: "webhook",
        error: err instanceof Error ? err.message : "Webhook request failed.",
      };
    }
  }

  return {
    ok: false,
    provider: "none",
    error:
      "WhatsApp provider is not configured. Add Green-API, UltraMsg, Meta Cloud API, or Webhook credentials in Railway Variables.",
  };
}
