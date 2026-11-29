import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { TelegramReadOnlyClient } from "@/components/TelegramReadOnlyClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!(await verifySessionToken(token))) {
    redirect("/login");
  }

  return <TelegramReadOnlyClient />;
}
