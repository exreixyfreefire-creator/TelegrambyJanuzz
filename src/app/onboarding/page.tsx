import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Send, UserCheck } from "lucide-react";
import {
  AUTH_COOKIE_NAME,
  parsePendingOnboardingToken,
  PIN_PENDING_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";
import { formatDisplayNumber } from "@/lib/whatsapp";
import { OnboardingForm } from "@/components/OnboardingForm";
import { ThemeSwitcher } from "@/components/ThemeProvider";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const cookieStore = await cookies();

  const sessionToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (await verifySessionToken(sessionToken)) {
    redirect("/");
  }

  const pendingToken = cookieStore.get(PIN_PENDING_COOKIE_NAME)?.value;
  const pending = await parsePendingOnboardingToken(pendingToken);
  if (!pending) {
    redirect("/login");
  }

  const verifiedPhone = formatDisplayNumber(pending.verifiedPhone);

  return (
    <main className="tg-chat-canvas relative flex min-h-screen items-center justify-center p-4">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-7 shadow-xl backdrop-blur-md dark:border-[#232e3c] dark:bg-[#17212b]/95 dark:shadow-black/50 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#3390ec] text-white shadow-md shadow-[#3390ec]/25">
            <Send className="h-5 w-5 -translate-x-0.5 translate-y-0.5" />
          </div>

          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#3390ec]/25 bg-[#3390ec]/10 px-3 py-0.5 text-xs font-medium text-[#2481cc] dark:text-sky-300">
            <UserCheck className="h-3.5 w-3.5" />
            Final Step
          </span>

          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Quick Details Before Entering
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Please fill in the required fields below to continue to Telegram By
            JaNuzz.
          </p>
        </div>

        <OnboardingForm verifiedPhone={verifiedPhone} />
      </div>
    </main>
  );
}
