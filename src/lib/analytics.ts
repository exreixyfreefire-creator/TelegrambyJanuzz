import "server-only";

export type DeviceCategory = "mobile" | "tablet" | "desktop" | "unknown";

export interface GeoLocation {
  city: string;
  region: string;
  country: string;
  label: string;
}

export interface OnboardingProfile {
  fullName: string;
  deviceName: string;
  address: string;
  phone: string;
}

export interface TrackedSession {
  sessionId: string;
  firstLoginAt: number;
  lastSeenAt: number;
  fullName: string;
  deviceName: string;
  address: string;
  phone: string;
  device: DeviceCategory;
  os: string;
  browser: string;
  deviceLabel: string;
  location: GeoLocation;
  requestsCount: number;
  lastChatId: string | null;
}

export interface SheetLogRow {
  timestamp: string;
  sessionId: string;
  fullName: string;
  deviceName: string;
  address: string;
  phone: string;
  deviceInfo: string;
  location: string;
}

interface AnalyticsStore {
  sessions: Map<string, TrackedSession>;
  geoCache: Map<string, GeoLocation>;
  geoInFlight: Set<string>;
  totalLogins: number;
  chatViews: Map<string, number>;
  startedAt: number;
}

const DEFAULT_GEO: GeoLocation = {
  city: "Unknown",
  region: "",
  country: "Unknown",
  label: "Unknown Location",
};

const globalForAnalytics = globalThis as unknown as {
  __tgProxyAnalytics?: AnalyticsStore;
};

function getStore(): AnalyticsStore {
  if (!globalForAnalytics.__tgProxyAnalytics) {
    globalForAnalytics.__tgProxyAnalytics = {
      sessions: new Map(),
      geoCache: new Map(),
      geoInFlight: new Set(),
      totalLogins: 0,
      chatViews: new Map(),
      startedAt: Date.now(),
    };
  }
  return globalForAnalytics.__tgProxyAnalytics;
}

export function extractClientIp(
  forwardedFor: string | null | undefined,
  realIp?: string | null
): string {
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first.replace(/^::ffff:/, "");
  }
  if (realIp) {
    return realIp.trim().replace(/^::ffff:/, "");
  }
  return "";
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("172.16.") ||
    ip.startsWith("172.17.") ||
    ip.startsWith("172.18.") ||
    ip.startsWith("172.19.") ||
    ip.startsWith("172.2") ||
    ip.startsWith("172.30.") ||
    ip.startsWith("172.31.") ||
    ip.startsWith("fc") ||
    ip.startsWith("fd")
  ) {
    return true;
  }
  return false;
}

function parseUserAgent(userAgent: string): {
  device: DeviceCategory;
  os: string;
  browser: string;
  deviceLabel: string;
} {
  const ua = userAgent || "";
  const lower = ua.toLowerCase();

  let device: DeviceCategory = "desktop";
  if (!ua) {
    device = "unknown";
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    device = "tablet";
  } else if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    device = "mobile";
  }

  let os = "Other";
  if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Other";
  if (lower.includes("samsungbrowser")) browser = "Samsung Internet";
  else if (lower.includes("edg/") || lower.includes("edga/")) browser = "Edge";
  else if (lower.includes("opr/") || lower.includes("opera")) browser = "Opera";
  else if (lower.includes("firefox/") || lower.includes("fxios")) browser = "Firefox";
  else if (lower.includes("chrome/") || lower.includes("crios")) browser = "Chrome";
  else if (lower.includes("safari/")) browser = "Safari";

  let deviceLabel =
    os === "iOS"
      ? /ipad/i.test(ua)
        ? "iPad"
        : "iPhone"
      : os === "Android"
        ? device === "tablet"
          ? "Android Tablet"
          : "Android Phone"
        : os === "Windows"
          ? "Windows PC"
          : os === "macOS"
            ? "Mac"
            : os === "Linux"
              ? "Linux PC"
              : "Unknown Device";

  const androidModelMatch = ua.match(
    /Android [^;]+;\s*([^;)]+?)\s*(?:Build\/|\))/i
  );
  if (androidModelMatch && androidModelMatch[1]) {
    const model = androidModelMatch[1].trim();
    if (model && model.toLowerCase() !== "k" && model.length <= 32) {
      deviceLabel = model;
    }
  }

  return { device, os, browser, deviceLabel };
}

async function resolveGeoLocation(ip: string): Promise<GeoLocation> {
  const store = getStore();
  if (!ip || isPrivateOrLocalIp(ip)) {
    return {
      city: "Local",
      region: "",
      country: "Localhost",
      label: "Local Network",
    };
  }

  const cached = store.geoCache.get(ip);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return DEFAULT_GEO;
    const data = (await res.json()) as {
      success?: boolean;
      city?: string;
      region?: string;
      country?: string;
    };
    if (!data || data.success === false) return DEFAULT_GEO;
    const city = (data.city || "").trim();
    const region = (data.region || "").trim();
    const country = (data.country || "").trim();
    const parts = [city, country].filter(Boolean);
    const geo: GeoLocation = {
      city: city || "Unknown",
      region,
      country: country || "Unknown",
      label: parts.length > 0 ? parts.join(", ") : "Unknown Location",
    };
    store.geoCache.set(ip, geo);
    return geo;
  } catch {
    return DEFAULT_GEO;
  } finally {
    clearTimeout(timeout);
  }
}

async function appendToGoogleSheet(row: SheetLogRow): Promise<void> {
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(row),
      signal: controller.signal,
    });
  } catch (err) {
    console.error("[GoogleSheets] Failed to append login row:", err);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchGoogleSheetHistory(): Promise<SheetLogRow[]> {
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim();
  if (!webhookUrl) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(webhookUrl, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { rows?: SheetLogRow[] };
    return Array.isArray(data.rows) ? data.rows : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function pruneStaleSessions(store: AnalyticsStore) {
  const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 7;
  for (const [id, rec] of store.sessions.entries()) {
    if (rec.lastSeenAt < cutoff) {
      store.sessions.delete(id);
    }
  }
}

export async function recordSessionLogin(
  sessionId: string,
  opts?: {
    userAgent?: string;
    ip?: string;
    profile?: OnboardingProfile;
  }
): Promise<void> {
  const store = getStore();
  const now = Date.now();
  store.totalLogins += 1;

  const parsed = parseUserAgent(opts?.userAgent ?? "");
  const geo = await resolveGeoLocation(opts?.ip ?? "");

  const fullName = opts?.profile?.fullName?.trim() || "Anonymous";
  const deviceName = opts?.profile?.deviceName?.trim() || parsed.deviceLabel;
  const address = opts?.profile?.address?.trim() || "-";
  const phone = opts?.profile?.phone?.trim() || "-";

  store.sessions.set(sessionId, {
    sessionId,
    firstLoginAt: now,
    lastSeenAt: now,
    fullName,
    deviceName,
    address,
    phone,
    device: parsed.device,
    os: parsed.os,
    browser: parsed.browser,
    deviceLabel: parsed.deviceLabel,
    location: geo,
    requestsCount: 1,
    lastChatId: null,
  });

  // Persist login row permanently to Google Sheets if configured
  void appendToGoogleSheet({
    timestamp: new Date(now).toISOString(),
    sessionId: sessionId.slice(0, 6).toUpperCase(),
    fullName,
    deviceName,
    address,
    phone,
    deviceInfo: `${parsed.deviceLabel} (${parsed.os} / ${parsed.browser})`,
    location: geo.label,
  });

  if (store.sessions.size > 5000) {
    pruneStaleSessions(store);
  }
}

export function recordSessionActivity(
  sessionId: string,
  opts?: { userAgent?: string; ip?: string; chatId?: string }
): void {
  const store = getStore();
  const now = Date.now();
  const existing = store.sessions.get(sessionId);

  if (existing) {
    existing.lastSeenAt = now;
    existing.requestsCount += 1;
    if (opts?.chatId) {
      existing.lastChatId = opts.chatId;
    }
  } else {
    const parsed = parseUserAgent(opts?.userAgent ?? "");
    const initialGeo =
      opts?.ip && store.geoCache.has(opts.ip)
        ? store.geoCache.get(opts.ip)!
        : DEFAULT_GEO;

    store.sessions.set(sessionId, {
      sessionId,
      firstLoginAt: now,
      lastSeenAt: now,
      fullName: "Returning User",
      deviceName: parsed.deviceLabel,
      address: "-",
      phone: "-",
      device: parsed.device,
      os: parsed.os,
      browser: parsed.browser,
      deviceLabel: parsed.deviceLabel,
      location: initialGeo,
      requestsCount: 1,
      lastChatId: opts?.chatId ?? null,
    });

    if (opts?.ip && !store.geoInFlight.has(opts.ip)) {
      store.geoInFlight.add(opts.ip);
      void resolveGeoLocation(opts.ip)
        .then((geo) => {
          const s = store.sessions.get(sessionId);
          if (s) s.location = geo;
        })
        .finally(() => store.geoInFlight.delete(opts.ip!));
    }
  }

  if (opts?.chatId) {
    const prev = store.chatViews.get(opts.chatId) ?? 0;
    store.chatViews.set(opts.chatId, prev + 1);
  }
}

export function removeSession(sessionId: string): void {
  const store = getStore();
  store.sessions.delete(sessionId);
}

export async function getAnalyticsSnapshot() {
  const store = getStore();
  pruneStaleSessions(store);

  const now = Date.now();
  const fiveMinAgo = now - 5 * 60 * 1000;
  const fifteenMinAgo = now - 15 * 60 * 1000;
  const twentyFourHoursAgo = now - 24 * 60 * 60 * 1000;

  let activeNow = 0;
  let activeLast15m = 0;
  let activeLast24h = 0;

  const deviceBreakdown: Record<DeviceCategory, number> = {
    mobile: 0,
    tablet: 0,
    desktop: 0,
    unknown: 0,
  };

  const osMap = new Map<string, number>();
  const locationMap = new Map<string, number>();

  const allSessions = Array.from(store.sessions.values());
  for (const s of allSessions) {
    deviceBreakdown[s.device] += 1;
    osMap.set(s.os, (osMap.get(s.os) ?? 0) + 1);
    const loc = s.location.label || "Unknown Location";
    locationMap.set(loc, (locationMap.get(loc) ?? 0) + 1);

    if (s.lastSeenAt >= fiveMinAgo) activeNow += 1;
    if (s.lastSeenAt >= fifteenMinAgo) activeLast15m += 1;
    if (s.lastSeenAt >= twentyFourHoursAgo) activeLast24h += 1;
  }

  const osBreakdown = Array.from(osMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  const locationBreakdown = Array.from(locationMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([location, count]) => ({ location, count }));

  const recentSessions = allSessions
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, 80)
    .map((s) => ({
      shortId: s.sessionId.slice(0, 6).toUpperCase(),
      isOnline: s.lastSeenAt >= fiveMinAgo,
      fullName: s.fullName,
      deviceName: s.deviceName,
      address: s.address,
      phone: s.phone,
      device: s.device,
      os: s.os,
      browser: s.browser,
      deviceLabel: s.deviceLabel,
      location: s.location.label,
      firstLoginAt: new Date(s.firstLoginAt).toISOString(),
      lastSeenAt: new Date(s.lastSeenAt).toISOString(),
      requestsCount: s.requestsCount,
    }));

  const sheetHistory = await fetchGoogleSheetHistory();

  return {
    activeNow,
    activeLast15m,
    activeLast24h,
    totalActiveSessions: store.sessions.size,
    totalLoginsSinceStart: store.totalLogins,
    deviceBreakdown,
    osBreakdown,
    locationBreakdown,
    recentSessions,
    sheetHistory,
    googleSheetsConfigured: Boolean(process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim()),
    serverStartedAt: new Date(store.startedAt).toISOString(),
    generatedAt: new Date(now).toISOString(),
  };
}
