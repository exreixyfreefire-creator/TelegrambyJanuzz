"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Clock,
  Globe,
  KeyRound,
  Laptop,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Tablet,
  Users,
} from "lucide-react";
import { ThemeSwitcher } from "@/components/ThemeProvider";

interface AnalyticsData {
  activeNow: number;
  activeLast15m: number;
  activeLast24h: number;
  totalActiveSessions: number;
  totalLoginsSinceStart: number;
  deviceBreakdown: {
    mobile: number;
    tablet: number;
    desktop: number;
    unknown: number;
  };
  osBreakdown: { name: string; count: number }[];
  locationBreakdown: { location: string; count: number }[];
  recentSessions: {
    shortId: string;
    isOnline: boolean;
    device: "mobile" | "tablet" | "desktop" | "unknown";
    os: string;
    browser: string;
    deviceLabel: string;
    location: string;
    firstLoginAt: string;
    lastSeenAt: string;
    requestsCount: number;
  }[];
  serverStartedAt: string;
  generatedAt: string;
  adminKeyConfigured: boolean;
}

const STORAGE_KEY = "januzz-admin-analytics-key";

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DeviceIcon({
  type,
}: {
  type: "mobile" | "tablet" | "desktop" | "unknown";
}) {
  if (type === "mobile") return <Smartphone className="h-4 w-4 text-sky-500" />;
  if (type === "tablet") return <Tablet className="h-4 w-4 text-violet-500" />;
  return <Laptop className="h-4 w-4 text-emerald-500" />;
}

export function AnalyticsDashboard() {
  const [adminKey, setAdminKey] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = useCallback(async (keyOverride?: string) => {
    const keyToUse =
      keyOverride !== undefined
        ? keyOverride
        : typeof window !== "undefined"
          ? window.sessionStorage.getItem(STORAGE_KEY) || ""
          : "";

    setKeyError(null);
    try {
      const headers: Record<string, string> = {};
      if (keyToUse) headers["x-analytics-key"] = keyToUse;

      const res = await fetch("/api/analytics", {
        method: "GET",
        cache: "no-store",
        headers,
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (res.status === 403) {
        setNeedsKey(true);
        if (keyToUse) {
          setKeyError("Incorrect Admin Analytics Key.");
        }
        setData(null);
        return;
      }

      const json = (await res.json()) as AnalyticsData;
      setData(json);
      setNeedsKey(false);
      if (keyToUse && typeof window !== "undefined") {
        window.sessionStorage.setItem(STORAGE_KEY, keyToUse);
      }
    } catch {
      setKeyError("Failed to connect to analytics endpoint.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  // Auto-refresh every 15 seconds while unlocked
  useEffect(() => {
    if (needsKey || !data) return;
    const timer = setInterval(() => {
      void loadAnalytics();
    }, 15_000);
    return () => clearInterval(timer);
  }, [needsKey, data, loadAnalytics]);

  const handleUnlockAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    void loadAnalytics(adminKey.trim());
  };

  const handleManualRefresh = () => {
    setRefreshing(true);
    void loadAnalytics();
  };

  return (
    <div className="min-h-screen bg-[#f1f4f8] text-slate-900 dark:bg-[#0e1621] dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-[#232e3c] dark:bg-[#17212b] md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202b36]"
            title="Back to Telegram By JaNuzz"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
              JaNuzz Live Analytics
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          {!needsKey && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:border-white/10 dark:bg-[#202b36] dark:text-slate-200 dark:hover:bg-[#2a3846]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-[#3390ec]" : ""}`}
              />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 md:p-6">
        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Loading live analytics...
          </div>
        ) : needsKey ? (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3390ec]/15 text-[#3390ec]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Admin Access Only</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter your ADMIN_ANALYTICS_KEY to view live users.
                </p>
              </div>
            </div>

            <form onSubmit={handleUnlockAdmin} className="space-y-4">
              <input
                type="password"
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="Enter ADMIN_ANALYTICS_KEY"
                required
                autoFocus
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#3390ec] dark:border-[#232e3c] dark:bg-[#0e1621]"
              />
              {keyError && (
                <p className="text-xs font-medium text-rose-500">{keyError}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#3390ec] py-2.5 text-sm font-semibold text-white transition hover:bg-[#2481cc]"
              >
                Unlock Analytics
              </button>
            </form>
          </div>
        ) : data ? (
          <div className="space-y-6">
            {!data.adminKeyConfigured && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  Tip: Set <code className="font-mono font-semibold">ADMIN_ANALYTICS_KEY</code>{" "}
                  in Railway Variables so only you (not students with 030882) can open this page.
                </span>
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Online Now (5m)</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {data.activeNow}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {data.activeLast15m} active in last 15m
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Active (24 Hours)</span>
                  <Activity className="h-4 w-4 text-[#3390ec]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {data.activeLast24h}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Unique active browsers
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Logged-In Sessions</span>
                  <Users className="h-4 w-4 text-violet-500" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {data.totalActiveSessions}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Current 7-day sessions
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Total Logins</span>
                  <Clock className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {data.totalLoginsSinceStart}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Since last server restart
                </p>
              </div>
            </div>

            {/* Devices + Locations Grid */}
            <div className="grid gap-4 md:grid-cols-2">
              {/* Devices & OS */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
                  <Smartphone className="h-4 w-4 text-[#3390ec]" />
                  <span>Devices &amp; Platforms</span>
                </h2>

                <div className="mb-4 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <Smartphone className="mx-auto mb-1 h-4 w-4 text-sky-500" />
                    <p className="text-lg font-bold">
                      {data.deviceBreakdown.mobile}
                    </p>
                    <p className="text-[11px] text-slate-500">Mobile</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <Laptop className="mx-auto mb-1 h-4 w-4 text-emerald-500" />
                    <p className="text-lg font-bold">
                      {data.deviceBreakdown.desktop}
                    </p>
                    <p className="text-[11px] text-slate-500">Desktop</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <Tablet className="mx-auto mb-1 h-4 w-4 text-violet-500" />
                    <p className="text-lg font-bold">
                      {data.deviceBreakdown.tablet}
                    </p>
                    <p className="text-[11px] text-slate-500">Tablet</p>
                  </div>
                </div>

                <div className="space-y-2">
                  {data.osBreakdown.map((item) => {
                    const pct =
                      data.totalActiveSessions > 0
                        ? Math.round(
                            (item.count / data.totalActiveSessions) * 100
                          )
                        : 0;
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{item.name}</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#0e1621]">
                          <div
                            className="h-full rounded-full bg-[#3390ec]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Locations */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
                <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
                  <Globe className="h-4 w-4 text-emerald-500" />
                  <span>User Locations</span>
                </h2>

                {data.locationBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No location data yet.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {data.locationBreakdown.map((item) => (
                      <li
                        key={item.location}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#0e1621]/70"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <MapPin className="h-3.5 w-3.5 text-rose-500" />
                          <span>{item.location}</span>
                        </span>
                        <span className="rounded-full bg-[#3390ec]/15 px-2.5 py-0.5 font-semibold text-[#3390ec]">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Live Logged-In Sessions Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#232e3c] dark:bg-[#17212b]">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#232e3c]">
                <h2 className="text-sm font-semibold">
                  Logged-In Users ({data.recentSessions.length})
                </h2>
                <span className="text-[11px] text-slate-400">
                  Auto-refreshes every 15s
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-[#232e3c] dark:bg-[#0e1621]/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Device &amp; Browser</th>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Last Active</th>
                      <th className="px-4 py-3 text-right">Requests</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#232e3c]">
                    {data.recentSessions.map((s) => (
                      <tr
                        key={s.shortId}
                        className="hover:bg-slate-50/80 dark:hover:bg-[#202b36]/40"
                      >
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                s.isOnline ? "bg-emerald-500" : "bg-slate-400"
                              }`}
                            />
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              #{s.shortId}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <DeviceIcon type={s.device} />
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {s.deviceLabel}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {s.os} • {s.browser}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium">
                          {s.location}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                          {formatRelativeTime(s.lastSeenAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold">
                          {s.requestsCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
