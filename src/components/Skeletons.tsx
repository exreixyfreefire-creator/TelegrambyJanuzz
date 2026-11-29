export function ChatListSkeleton() {
  return (
    <div className="space-y-1.5 p-2.5" aria-label="Loading chats">
      {Array.from({ length: 9 }).map((_, idx) => (
        <div
          key={idx}
          className="flex animate-pulse items-center gap-3 rounded-xl px-2.5 py-2.5"
        >
          <div className="h-11 w-11 shrink-0 rounded-full bg-slate-200 dark:bg-[#232e3c]" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-[#232e3c]" />
              <div className="h-3 w-10 rounded bg-slate-200/80 dark:bg-[#232e3c]/70" />
            </div>
            <div className="h-3 w-4/5 rounded bg-slate-200/70 dark:bg-[#202b36]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MessageListSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4 md:p-6" aria-label="Loading messages">
      {Array.from({ length: 6 }).map((_, idx) => {
        const alignRight = idx % 3 === 1;
        return (
          <div
            key={idx}
            className={`flex ${alignRight ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`w-[78%] max-w-lg animate-pulse rounded-2xl p-3.5 shadow-sm sm:w-[64%] ${
                alignRight
                  ? "rounded-br-sm bg-[#effdde]/80 dark:bg-[#2b5278]/50"
                  : "rounded-bl-sm bg-white/90 dark:bg-[#182533]/85"
              }`}
            >
              <div className="mb-2.5 h-3 w-28 rounded bg-slate-300/70 dark:bg-white/15" />
              <div className="space-y-2">
                <div className="h-3.5 w-full rounded bg-slate-300/60 dark:bg-white/10" />
                <div className="h-3.5 w-4/5 rounded bg-slate-300/50 dark:bg-white/10" />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
