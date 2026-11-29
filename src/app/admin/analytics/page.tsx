import { AnalyticsDashboard } from "@/components/AnalyticsDashboard";

export const dynamic = "force-dynamic";

/**
 * Accessible directly from the "View Logs" button on /login.
 * Strictly protected inside by ADMIN_ANALYTICS_KEY!
 */
export default function AdminAnalyticsPage() {
  return <AnalyticsDashboard />;
}
