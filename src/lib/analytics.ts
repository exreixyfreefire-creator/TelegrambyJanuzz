import "server-only";

export type DeviceCategory = "mobile" | "tablet" | "desktop" | "unknown";

export interface TrackedSession {
  sessionId: string;
  firstLoginAt: number;
  lastSeenAt: number;
  device: DeviceCategory;
  userAgent: string;
  requestsCount: number;
  lastChatId: string | null;
}

interface AnalyticsStore {
  sessions: Map<string, TrackedSession>;
  totalLogins: number;
  chatViews: Map<string, number>;
  startedAt: number;
}

const globalForAnalytics = globalThis as unknown as {
  __tgProxyAnalytics?: AnalyticsStore;
};

function getStore(): AnalyticsStore {
  if (!globalForAnalytics.__tgProxyAnalytics) {
    globalForAnalytics.__tgProxyAnalytics = {
      sessions: new Map(),
      totalLogins: 0,
      chatViews: new Map(),
      startedAt: Date.now(),
    };
  }
  return globalForAnalytics.__tgProxyAnalytics;
}

function detectDevice(userAgent: string): DeviceCategory {
  const ua = userAgent.toLowerCase();
  if (!ua) return "unknown";
  if (/ipad|tablet|playbook|silk/i.test(ua)) return "tablet";
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return "mobile";
  }
  return "desktop";
}

function pruneStaleSessions(store: AnalyticsStore) {
  // Keep up to 7 days of session records (matches cookie TTL)
  const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 7;
  for (const [id, rec] of store.sessions.entries()) {
    if (rec.lastSeenAt < cutoff) {
      store.sessions.delete(id);
    }
  }
}

export function recordSessionLogin(sessionId: string, userAgent = ""): void {
  const store = getStore();
  const now = Date.now();
  store.totalLogins += 1;

  store.sessions.set(sessionId, {
    sessionId,
    firstLoginAt: now,
    lastSeenAt: now,
    device: detectDevice(userAgent),
    userAgent: userAgent.slice(0, 180),
    requestsCount: 1,
    lastChatId: null,
  });

  if (store.sessions.size > 5000) {
    pruneStaleSessions(store);
  }
}

export function recordSessionActivity(
  sessionId: string,
  opts?: { userAgent?: string; chatId?: string }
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
    const ua = opts?.userAgent ?? "";
    store.sessions.set(sessionId, {
      sessionId,
      firstLoginAt: now,
      lastSeenAt: now,
      device: detectDevice(ua),
      userAgent: ua.slice(0, 180),
      requestsCount: 1,
      lastChatId: opts?.chatId ?? null,
    });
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

/**
 * Returns structured analytics snapshot ready for a dedicated future
 * analytics dashboard page or GET /api/analytics endpoint.
 */
export function getAnalyticsSnapshot() {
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

  for (const session of store.sessions.values()) {
    deviceBreakdown[session.device] += 1;
    if (session.lastSeenAt >= fiveMinAgo) activeNow += 1;
    if (session.lastSeenAt >= fifteenMinAgo) activeLast15m += 1;
    if (session.lastSeenAt >= twentyFourHoursAgo) activeLast24h += 1;
  }

  const topChats = Array.from(store.chatViews.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([chatId, views]) => ({ chatId, views }));

  return {
    activeNow,
    activeLast15m,
    activeLast24h,
    totalActiveSessions: store.sessions.size,
    totalLoginsSinceStart: store.totalLogins,
    deviceBreakdown,
    topChats,
    serverStartedAt: new Date(store.startedAt).toISOString(),
    generatedAt: new Date(now).toISOString(),
  };
}
