import { Eye, Send } from "lucide-react";
import { LoginForm } from "@/components/LoginForm";
import { ThemeSwitcher } from "@/components/ThemeProvider";

export default function LoginPage() {
  return (
    <main className="tg-chat-canvas relative flex min-h-screen items-center justify-center p-4">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-8 shadow-xl backdrop-blur-md dark:border-[#232e3c] dark:bg-[#17212b]/95 dark:shadow-black/50">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#3390ec] text-white shadow-lg shadow-[#3390ec]/30">
            <Send className="h-6 w-6 -translate-x-0.5 translate-y-0.5" />
          </div>

          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Eye className="h-3.5 w-3.5" />
            Read-Only Mode
          </span>

          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Telegram By JaNuzz
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Enter the secret access code to open free education groups, channels,
            and chats in read-only mode.
          </p>
        </div>

        <LoginForm />
      </div>
    </main>
  );
}
