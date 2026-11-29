"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  Folder,
  Info,
  Lock,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Pin,
  RefreshCw,
  Search,
  Send,
  Shield,
  Users,
  X,
} from "lucide-react";
import { lockSession } from "@/app/actions/auth";
import {
  LinkifiedText,
  parseTelegramInternalLink,
  type TelegramLinkTarget,
} from "@/components/LinkifiedText";
import { MessageAttachment } from "@/components/MessageAttachment";
import { ChatListSkeleton, MessageListSkeleton } from "@/components/Skeletons";
import { TelegramAvatar } from "@/components/TelegramAvatar";
import { ThemeSwitcher } from "@/components/ThemeProvider";
import type {
  ChatDetailsInfo,
  ChatDialog,
  ChatFolder,
  ChatMessage,
  ChatsApiResponse,
  ChatType,
  MessagesApiResponse,
} from "@/types/telegram";

const JANUZZ_CHAT_ID = "januzz-official-info";

const JANUZZ_ANNOUNCEMENT_TEXT = `This Software is made by JaNuzz. This software contains free education groups channel & chats only. Tell your friends to join with us. Give your secret code 030882 to others. So they also can log into this account & learn for free... Have a good day. Contact me on whatsapp - 0762901453 

I'm Thejan Karunarathne. Idea & Software designed by me 🔥❤️.`;

const JANUZZ_CHAT_DIALOG: ChatDialog = {
  id: JANUZZ_CHAT_ID,
  title: "JaNuzz Official",
  type: "system",
  unreadCount: 0,
  lastMessage:
    "This Software is made by JaNuzz. Free education groups, channels & chats...",
  lastMessageDate: null,
  isPinned: true,
  isArchived: false,
  isMuted: false,
  isBot: false,
  isContact: false,
  isSystemAnnouncement: true,
};

const JANUZZ_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 1,
    text: JANUZZ_ANNOUNCEMENT_TEXT,
    senderName: "Thejan Karunarathne (JaNuzz)",
    senderId: null,
    timestamp: new Date().toISOString(),
    urls: [],
    entities: [],
    hasMedia: false,
    mediaLabel: null,
    mediaKind: null,
    fileName: null,
    mimeType: null,
    fileSize: null,
    isOutgoing: false,
  },
];

function formatShortTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatBubbleTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round(
    (today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString([], {
    month: "long",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function getDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function ChatTypeBadgeIcon({ type }: { type: ChatType }) {
  if (type === "system") {
    return <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#3390ec]" />;
  }
  if (type === "channel") {
    return <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#3390ec]" />;
  }
  if (type === "group") {
    return <Users className="h-3.5 w-3.5 shrink-0 text-emerald-500" />;
  }
  return null;
}

export function TelegramReadOnlyClient() {
  const [chats, setChats] = useState<ChatDialog[]>([]);
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<number | "all">("all");
  const [whitelistActive, setWhitelistActive] = useState(false);

  const [selectedChatId, setSelectedChatId] = useState<string | null>(
    JANUZZ_CHAT_ID
  );
  const [messages, setMessages] = useState<ChatMessage[]>(JANUZZ_CHAT_MESSAGES);
  const [activeChatTitle, setActiveChatTitle] =
    useState<string>("JaNuzz Official");

  const [chatsLoading, setChatsLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [chatsError, setChatsError] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  // Sidebar search
  const [sidebarSearch, setSidebarSearch] = useState("");

  // In-chat search (Sinhala/English text + Date + accurate result navigation)
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchInput, setChatSearchInput] = useState("");
  const [chatDateInput, setChatDateInput] = useState("");
  const [activeSearchQuery, setActiveSearchQuery] = useState("");
  const [activeSearchDate, setActiveSearchDate] = useState("");
  const [isSearchResultsMode, setIsSearchResultsMode] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  // In-app Telegram deep-link jump state (e.g. t.me/c/3418838028/399)
  const [jumpedMessageId, setJumpedMessageId] = useState<number | null>(null);
  const [pendingJumpRequest, setPendingJumpRequest] = useState<{
    chatId?: string;
    username?: string;
    messageId?: number;
    nonce: number;
  } | null>(null);

  // Chat info drawer
  const [infoOpen, setInfoOpen] = useState(false);
  const [chatInfo, setChatInfo] = useState<ChatDetailsInfo | null>(null);
  const [chatInfoLoading, setChatInfoLoading] = useState(false);

  // Lightbox for full-screen photo preview + Save to Gallery
  const [lightbox, setLightbox] = useState<{
    url: string;
    downloadUrl: string;
    fileName: string;
  } | null>(null);

  // Mobile navigation
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Refs
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const folderBarRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateFolderScrollButtons = useCallback(() => {
    const el = folderBarRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateFolderScrollButtons();
    window.addEventListener("resize", updateFolderScrollButtons);
    return () =>
      window.removeEventListener("resize", updateFolderScrollButtons);
  }, [folders, chatsLoading, updateFolderScrollButtons]);

  const scrollFolderBar = (direction: "left" | "right") => {
    const el = folderBarRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -180 : 180,
      behavior: "smooth",
    });
  };

  const fetchChats = useCallback(async (forceRefresh = false) => {
    setChatsError(null);
    try {
      const url = forceRefresh ? "/api/chats?refresh=1" : "/api/chats";
      const res = await fetch(url, {
        method: "GET",
        cache: "no-store",
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      const data = (await res.json()) as ChatsApiResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to load chats.");
      }

      setChats(data.chats);
      setFolders(Array.isArray(data.folders) ? data.folders : []);
      setWhitelistActive(data.whitelistActive);
    } catch (err) {
      setChatsError(
        err instanceof Error ? err.message : "Failed to load chats."
      );
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const fetchMessages = useCallback(
    async (
      chatId: string | null,
      opts?: {
        username?: string;
        q?: string;
        date?: string;
        aroundMessageId?: number;
        forceRefresh?: boolean;
      }
    ) => {
      if (chatId === JANUZZ_CHAT_ID) {
        const q = opts?.q?.trim().toLowerCase() || "";
        const matched = q
          ? JANUZZ_CHAT_MESSAGES.filter((m) =>
              m.text.toLowerCase().includes(q)
            )
          : JANUZZ_CHAT_MESSAGES;
        setMessages(matched);
        setActiveChatTitle(JANUZZ_CHAT_DIALOG.title);
        setIsSearchResultsMode(Boolean(q || opts?.date));
        setActiveMatchIndex(0);
        setMessagesError(null);
        setMessagesLoading(false);
        return;
      }

      setMessagesLoading(true);
      setMessagesError(null);
      try {
        const params = new URLSearchParams({ limit: "50" });
        if (chatId) params.set("chatId", chatId);
        if (opts?.username) params.set("username", opts.username);
        if (opts?.q?.trim()) params.set("q", opts.q.trim());
        if (opts?.date?.trim()) params.set("date", opts.date.trim());
        if (opts?.aroundMessageId && opts.aroundMessageId > 0) {
          params.set("aroundMessageId", String(opts.aroundMessageId));
        }
        if (opts?.forceRefresh) params.set("refresh", "1");

        const res = await fetch(`/api/messages?${params.toString()}`, {
          method: "GET",
          cache: "no-store",
        });

        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }

        const data = (await res.json()) as MessagesApiResponse & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Failed to load messages.");
        }

        if (data.chatId && data.chatId !== selectedChatId) {
          setSelectedChatId(data.chatId);
        }

        setMessages(data.messages);
        setActiveChatTitle(data.chatTitle);
        setIsSearchResultsMode(Boolean(data.isSearchMode));
        setActiveMatchIndex(
          data.messages.length > 0 ? data.messages.length - 1 : 0
        );
      } catch (err) {
        setMessages([]);
        setMessagesError(
          err instanceof Error ? err.message : "Failed to load messages."
        );
      } finally {
        setMessagesLoading(false);
      }
    },
    [selectedChatId]
  );

  const fetchChatInfo = useCallback(async (chatId: string) => {
    if (chatId === JANUZZ_CHAT_ID) {
      setChatInfo({
        id: JANUZZ_CHAT_ID,
        title: "JaNuzz Official",
        type: "system",
        username: "JaNuzzEdu",
        about: JANUZZ_ANNOUNCEMENT_TEXT,
        membersCount: null,
        onlineCount: null,
        isVerified: true,
      });
      setChatInfoLoading(false);
      return;
    }

    setChatInfoLoading(true);
    try {
      const res = await fetch(
        `/api/chat-info?chatId=${encodeURIComponent(chatId)}`,
        { method: "GET", cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as ChatDetailsInfo;
        setChatInfo(data);
      }
    } finally {
      setChatInfoLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchChats(false);
  }, [fetchChats]);

  // Normal chat load / search load (skipped while an explicit jump request is driving fetch)
  useEffect(() => {
    if (pendingJumpRequest) return;
    if (!selectedChatId) return;
    void fetchMessages(selectedChatId, {
      q: activeSearchQuery,
      date: activeSearchDate,
    });
  }, [
    selectedChatId,
    activeSearchQuery,
    activeSearchDate,
    pendingJumpRequest,
    fetchMessages,
  ]);

  // Handle in-app Telegram deep-link jump (t.me/c/... or t.me/<username>/...)
  useEffect(() => {
    if (!pendingJumpRequest) return;
    const req = pendingJumpRequest;

    const runJump = async () => {
      await fetchMessages(req.chatId ?? null, {
        username: req.username,
        aroundMessageId: req.messageId,
      });
      setJumpedMessageId(req.messageId ?? null);
      setPendingJumpRequest(null);
    };

    void runJump();
  }, [pendingJumpRequest, fetchMessages]);

  useEffect(() => {
    if (!infoOpen || !selectedChatId) return;
    void fetchChatInfo(selectedChatId);
  }, [infoOpen, selectedChatId, fetchChatInfo]);

  // Scroll behavior: jumped message -> search match -> latest bottom
  useEffect(() => {
    if (messagesLoading || messages.length === 0) return;

    if (jumpedMessageId) {
      const node = messageRefs.current.get(jumpedMessageId);
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    if (isSearchResultsMode) {
      const targetMsg = messages[activeMatchIndex];
      if (targetMsg) {
        const node = messageRefs.current.get(targetMsg.id);
        node?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [
    messagesLoading,
    messages,
    isSearchResultsMode,
    activeMatchIndex,
    jumpedMessageId,
  ]);

  const handleTelegramLinkClick = useCallback((target: TelegramLinkTarget) => {
    setMobileChatOpen(true);
    setInfoOpen(false);
    setChatSearchOpen(false);
    setChatSearchInput("");
    setChatDateInput("");
    setActiveSearchQuery("");
    setActiveSearchDate("");
    setIsSearchResultsMode(false);
    setChatInfo(null);

    if (target.chatId) {
      setSelectedChatId(target.chatId);
    }

    setPendingJumpRequest({
      chatId: target.chatId,
      username: target.username,
      messageId: target.messageId,
      nonce: Date.now(),
    });
  }, []);

  const handleBackToLatest = () => {
    setJumpedMessageId(null);
    setPendingJumpRequest(null);
    if (selectedChatId) {
      void fetchMessages(selectedChatId, { forceRefresh: false });
    }
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchChats(true);
      if (selectedChatId) {
        await fetchMessages(selectedChatId, {
          q: activeSearchQuery,
          date: activeSearchDate,
          aroundMessageId: jumpedMessageId ?? undefined,
          forceRefresh: true,
        });
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectChat = (chatId: string) => {
    setJumpedMessageId(null);
    setPendingJumpRequest(null);
    setSelectedChatId(chatId);
    setMobileChatOpen(true);
    setChatSearchOpen(false);
    setChatSearchInput("");
    setChatDateInput("");
    setActiveSearchQuery("");
    setActiveSearchDate("");
    setIsSearchResultsMode(false);
    setChatInfo(null);
  };

  const handleRunChatSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setJumpedMessageId(null);
    setPendingJumpRequest(null);
    setActiveSearchQuery(chatSearchInput.trim());
    setActiveSearchDate(chatDateInput.trim());
  };

  const handleClearChatSearch = () => {
    setChatSearchInput("");
    setChatDateInput("");
    setActiveSearchQuery("");
    setActiveSearchDate("");
    setIsSearchResultsMode(false);
    setChatSearchOpen(false);
  };

  const handlePrevMatch = () => {
    if (messages.length === 0) return;
    setActiveMatchIndex((prev) => (prev > 0 ? prev - 1 : messages.length - 1));
  };

  const handleNextMatch = () => {
    if (messages.length === 0) return;
    setActiveMatchIndex((prev) => (prev < messages.length - 1 ? prev + 1 : 0));
  };

  const handleCopyChatId = async (chatId: string) => {
    try {
      await navigator.clipboard.writeText(chatId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const allChatsWithPinnedAnnouncement = useMemo(
    () => [JANUZZ_CHAT_DIALOG, ...chats],
    [chats]
  );

  const totalUnreadAll = useMemo(
    () => chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [chats]
  );

  const folderChats = useMemo(() => {
    if (activeFolderId === "all") return allChatsWithPinnedAnnouncement;
    const folder = folders.find((f) => f.id === activeFolderId);
    if (!folder) return allChatsWithPinnedAnnouncement;
    const idSet = new Set(folder.chatIds);
    return chats.filter((c) => idSet.has(c.id));
  }, [allChatsWithPinnedAnnouncement, chats, folders, activeFolderId]);

  const filteredChats = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return folderChats;
    return folderChats.filter(
      (chat) =>
        chat.title.toLowerCase().includes(q) ||
        chat.id.includes(q) ||
        chat.lastMessage.toLowerCase().includes(q)
    );
  }, [folderChats, sidebarSearch]);

  const selectedChat = useMemo(() => {
    const found = allChatsWithPinnedAnnouncement.find(
      (c) => c.id === selectedChatId
    );
    if (found) return found;
    // If jumped via t.me link to a chat outside the initial 120 dialogs list
    if (selectedChatId && activeChatTitle) {
      return {
        id: selectedChatId,
        title: activeChatTitle,
        type: selectedChatId.startsWith("-100")
          ? ("channel" as ChatType)
          : ("group" as ChatType),
        unreadCount: 0,
        lastMessage: "",
        lastMessageDate: null,
        isPinned: false,
        isArchived: false,
        isMuted: false,
        isBot: false,
        isContact: false,
      };
    }
    return null;
  }, [allChatsWithPinnedAnnouncement, selectedChatId, activeChatTitle]);

  const isGroupOrChannel =
    selectedChat?.type === "group" || selectedChat?.type === "channel";

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white text-slate-900 dark:bg-[#0e1621] dark:text-slate-100">
      {/* Top Bar */}
      <header className="z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 dark:border-[#232e3c] dark:bg-[#17212b] md:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3390ec] text-white shadow-sm">
            <Send className="h-4 w-4 -translate-x-[1px] translate-y-[1px]" />
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[15px]">
              Telegram By JaNuzz
            </h1>
            <span className="hidden items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 sm:inline-flex">
              <Eye className="h-3 w-3" />
              Read-Only Mode
            </span>
            {whitelistActive && (
              <span className="hidden items-center gap-1 rounded-full border border-[#3390ec]/30 bg-[#3390ec]/10 px-2 py-0.5 text-[11px] font-medium text-[#2481cc] dark:text-sky-300 xl:inline-flex">
                <Shield className="h-3 w-3" />
                Whitelist
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeSwitcher compact />

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing || chatsLoading}
            title="Refresh chats & messages"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100/90 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200/80 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-[#202b36] dark:text-slate-200 dark:hover:bg-[#2a3846]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-[#3390ec]" : ""}`}
            />
            <span className="hidden md:inline">Refresh</span>
          </button>

          <form action={lockSession}>
            <button
              type="submit"
              title="Lock app (clears only local browser cookie; keeps Telegram logged in)"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 text-xs font-medium text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Lock / Sign Out</span>
            </button>
          </form>
        </div>
      </header>

      {/* Main Split Telegram Layout */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <aside
          className={`flex w-full flex-col border-r border-slate-200 bg-white dark:border-[#232e3c] dark:bg-[#17212b] md:w-[340px] md:shrink-0 lg:w-[380px] ${
            mobileChatOpen ? "hidden md:flex" : "flex"
          }`}
        >
          {/* Sidebar Search */}
          <div className="px-3 pb-2 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full rounded-full border border-transparent bg-slate-100 py-2 pl-10 pr-8 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-[#3390ec] focus:bg-white dark:bg-[#242f3d] dark:text-slate-100 dark:placeholder-slate-400 dark:focus:bg-[#1e2a38]"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch("")}
                  aria-label="Clear chat search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {sidebarSearch.trim() && (
              <p className="mt-1.5 px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {filteredChats.length}{" "}
                {filteredChats.length === 1 ? "chat found" : "chats found"}
              </p>
            )}
          </div>

          {/* Official Telegram Folder Tabs */}
          {!chatsLoading && folders.length > 0 && (
            <div className="relative flex items-center border-b border-slate-200 dark:border-[#232e3c]">
              {canScrollLeft && (
                <button
                  type="button"
                  onClick={() => scrollFolderBar("left")}
                  aria-label="Scroll folders left"
                  className="z-10 flex h-9 w-7 shrink-0 items-center justify-center bg-gradient-to-r from-white via-white to-transparent text-slate-500 hover:text-[#3390ec] dark:from-[#17212b] dark:via-[#17212b] dark:text-slate-300"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}

              <div
                ref={folderBarRef}
                onScroll={updateFolderScrollButtons}
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
                className="no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto px-2"
              >
                <button
                  type="button"
                  onClick={() => setActiveFolderId("all")}
                  className={`relative flex shrink-0 items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold transition ${
                    activeFolderId === "all"
                      ? "text-[#3390ec]"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <span>All Chats</span>
                  {totalUnreadAll > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        activeFolderId === "all"
                          ? "bg-[#3390ec] text-white"
                          : "bg-slate-200 text-slate-600 dark:bg-[#2b3746] dark:text-slate-300"
                      }`}
                    >
                      {totalUnreadAll > 99 ? "99+" : totalUnreadAll}
                    </span>
                  )}
                  {activeFolderId === "all" && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#3390ec]" />
                  )}
                </button>

                {folders.map((folder) => {
                  const isActive = activeFolderId === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => setActiveFolderId(folder.id)}
                      className={`relative flex shrink-0 items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold transition ${
                        isActive
                          ? "text-[#3390ec]"
                          : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      <span>{folder.title}</span>
                      {folder.unreadCount > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            isActive
                              ? "bg-[#3390ec] text-white"
                              : "bg-slate-200 text-slate-600 dark:bg-[#2b3746] dark:text-slate-300"
                          }`}
                        >
                          {folder.unreadCount > 99 ? "99+" : folder.unreadCount}
                        </span>
                      )}
                      {isActive && (
                        <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#3390ec]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {canScrollRight && (
                <button
                  type="button"
                  onClick={() => scrollFolderBar("right")}
                  aria-label="Scroll folders right"
                  className="z-10 flex h-9 w-7 shrink-0 items-center justify-center bg-gradient-to-l from-white via-white to-transparent text-slate-500 hover:text-[#3390ec] dark:from-[#17212b] dark:via-[#17212b] dark:text-slate-300"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {/* Dialog List */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {chatsLoading ? (
              <ChatListSkeleton />
            ) : chatsError ? (
              <div className="m-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
                <div className="flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Could not load chats</span>
                </div>
                <p className="mt-1.5">{chatsError}</p>
              </div>
            ) : filteredChats.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                <Folder className="mb-2 h-7 w-7 opacity-40" />
                <p>No matching chats found.</p>
              </div>
            ) : (
              <ul className="space-y-0.5 p-1.5">
                {filteredChats.map((chat) => {
                  const isActive = chat.id === selectedChatId;
                  return (
                    <li key={chat.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectChat(chat.id)}
                        className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
                          isActive
                            ? "bg-[#3390ec] text-white dark:bg-[#2b5278]"
                            : chat.isSystemAnnouncement
                              ? "border border-[#3390ec]/20 bg-[#3390ec]/[0.06] text-slate-900 hover:bg-[#3390ec]/[0.12] dark:border-[#3390ec]/25 dark:bg-[#3390ec]/10 dark:text-slate-100 dark:hover:bg-[#3390ec]/20"
                              : "text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-[#202b36]"
                        }`}
                      >
                        <TelegramAvatar
                          entityId={chat.isSystemAnnouncement ? null : chat.id}
                          title={chat.title}
                          size="md"
                          isSystem={Boolean(chat.isSystemAnnouncement)}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {!isActive && (
                                <ChatTypeBadgeIcon type={chat.type} />
                              )}
                              <span className="truncate text-[14px] font-semibold">
                                {chat.title}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {chat.isPinned && (
                                <Pin
                                  className={`h-3 w-3 ${
                                    isActive
                                      ? "text-white/85"
                                      : "text-slate-400 dark:text-slate-500"
                                  }`}
                                />
                              )}
                              {chat.lastMessageDate && (
                                <span
                                  className={`text-[11px] ${
                                    isActive
                                      ? "text-white/85"
                                      : "text-slate-400 dark:text-slate-500"
                                  }`}
                                >
                                  {formatShortTime(chat.lastMessageDate)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className={`truncate text-[13px] ${
                                isActive
                                  ? "text-white/90"
                                  : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {chat.lastMessage}
                            </p>

                            {chat.unreadCount > 0 && (
                              <span
                                className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                                  isActive
                                    ? "bg-white text-[#3390ec] dark:bg-white/90 dark:text-[#17212b]"
                                    : chat.isMuted
                                      ? "bg-slate-300 text-slate-700 dark:bg-[#3e5063] dark:text-slate-200"
                                      : "bg-[#3390ec] text-white"
                                }`}
                              >
                                {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Center Pane: Chat View */}
        <section
          className={`relative flex min-w-0 flex-1 flex-col ${
            mobileChatOpen ? "flex" : "hidden md:flex"
          }`}
        >
          {/* Active Chat Header */}
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 dark:border-[#232e3c] dark:bg-[#17212b] md:px-5">
            {selectedChat ? (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileChatOpen(false);
                      setInfoOpen(false);
                    }}
                    aria-label="Back to chat list"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202b36] md:hidden"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setInfoOpen((prev) => !prev)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 pr-2 text-left transition hover:bg-slate-100/70 dark:hover:bg-[#202b36]/70"
                    title="Click to view channel / group details"
                  >
                    <TelegramAvatar
                      entityId={
                        selectedChat.isSystemAnnouncement
                          ? null
                          : selectedChat.id
                      }
                      title={selectedChat.title}
                      size="sm"
                      isSystem={Boolean(selectedChat.isSystemAnnouncement)}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="truncate text-[14.5px] font-semibold text-slate-900 dark:text-white">
                          {activeChatTitle || selectedChat.title}
                        </h2>
                        {selectedChat.isSystemAnnouncement && (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-[#3390ec]" />
                        )}
                      </div>
                      <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                        {selectedChat.isSystemAnnouncement
                          ? "Official Software Information"
                          : `Tap for ${selectedChat.type} info`}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setChatSearchOpen((open) => !open)}
                    title="Search messages (Sinhala / English / Date)"
                    aria-label="Search messages"
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                      chatSearchOpen || isSearchResultsMode
                        ? "bg-[#3390ec]/15 text-[#3390ec]"
                        : "text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202b36]"
                    }`}
                  >
                    <Search className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setInfoOpen((open) => !open)}
                    title="View channel / group details"
                    aria-label="View details"
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                      infoOpen
                        ? "bg-[#3390ec]/15 text-[#3390ec]"
                        : "text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202b36]"
                    }`}
                  >
                    <Info className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-500 dark:text-slate-400">
                Select a chat to start reading
              </div>
            )}
          </div>

          {/* In-Chat Search Bar */}
          {chatSearchOpen && selectedChat && (
            <form
              onSubmit={handleRunChatSearch}
              className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-[#232e3c] dark:bg-[#1b2735] md:px-5"
            >
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={chatSearchInput}
                  onChange={(e) => setChatSearchInput(e.target.value)}
                  placeholder="Search Sinhala or English..."
                  autoFocus
                  className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#3390ec] dark:border-[#2a3846] dark:bg-[#0e1621] dark:text-slate-100"
                />
              </div>

              {!selectedChat.isSystemAnnouncement && (
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="date"
                    value={chatDateInput}
                    onChange={(e) => setChatDateInput(e.target.value)}
                    aria-label="Filter by date"
                    className="rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-2 text-xs text-slate-900 outline-none focus:border-[#3390ec] dark:border-[#2a3846] dark:bg-[#0e1621] dark:text-slate-100"
                  />
                </div>
              )}

              <button
                type="submit"
                className="rounded-xl bg-[#3390ec] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2481cc]"
              >
                Search
              </button>

              {isSearchResultsMode && (
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs dark:border-[#2a3846] dark:bg-[#0e1621]">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {messages.length === 0
                      ? "0 results"
                      : `${activeMatchIndex + 1} / ${messages.length}`}
                  </span>
                  <button
                    type="button"
                    onClick={handlePrevMatch}
                    disabled={messages.length <= 1}
                    title="Previous match"
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-[#3390ec] disabled:opacity-40 dark:text-slate-300 dark:hover:bg-[#202b36]"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMatch}
                    disabled={messages.length <= 1}
                    title="Next match"
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-[#3390ec] disabled:opacity-40 dark:text-slate-300 dark:hover:bg-[#202b36]"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleClearChatSearch}
                title="Close search"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#202b36] dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* Chat Timeline */}
          <div className="tg-chat-canvas min-h-0 flex-1 overflow-y-auto">
            {!selectedChatId ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="rounded-2xl bg-white/90 px-6 py-5 shadow-sm backdrop-blur-sm dark:bg-[#17212b]/90">
                  <MessageSquare className="mx-auto mb-2.5 h-8 w-8 text-[#3390ec]" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Select a chat to view messages
                  </p>
                </div>
              </div>
            ) : messagesLoading ? (
              <MessageListSkeleton />
            ) : messagesError ? (
              <div className="mx-auto my-6 max-w-lg rounded-2xl border border-rose-500/30 bg-white/95 p-5 text-sm text-rose-700 shadow-sm dark:bg-[#17212b] dark:text-rose-200">
                <div className="flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Unable to load messages</span>
                </div>
                <p className="mt-1.5 text-xs">{messagesError}</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                <span className="rounded-full bg-white/90 px-4 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:bg-[#17212b]/90 dark:text-slate-200">
                  {isSearchResultsMode
                    ? "No matching messages found for your search."
                    : "No messages found in this chat."}
                </span>
                {isSearchResultsMode && (
                  <button
                    type="button"
                    onClick={handleClearChatSearch}
                    className="rounded-full bg-[#3390ec] px-3.5 py-1 text-xs font-semibold text-white shadow-sm"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-2 px-3 py-4 sm:px-5">
                {isSearchResultsMode && (
                  <div className="mb-3 flex items-center justify-between rounded-xl bg-white/90 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-sm dark:bg-[#17212b]/95 dark:text-slate-200">
                    <span>
                      Showing {messages.length} accurate{" "}
                      {messages.length === 1 ? "result" : "results"}
                      {activeSearchQuery ? ` for "${activeSearchQuery}"` : ""}
                      {activeSearchDate ? ` on ${activeSearchDate}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearChatSearch}
                      className="font-semibold text-[#3390ec] hover:underline"
                    >
                      Show All
                    </button>
                  </div>
                )}

                {messages.map((msg, index) => {
                  const prevMsg = index > 0 ? messages[index - 1] : null;
                  const showDateDivider =
                    !selectedChat?.isSystemAnnouncement &&
                    (!prevMsg ||
                      getDateKey(prevMsg.timestamp) !==
                        getDateKey(msg.timestamp));
                  const showSender =
                    !msg.isOutgoing &&
                    (!prevMsg ||
                      showDateDivider ||
                      prevMsg.senderName !== msg.senderName ||
                      prevMsg.isOutgoing);
                  const isFocused =
                    (isSearchResultsMode && index === activeMatchIndex) ||
                    jumpedMessageId === msg.id;

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        if (el) messageRefs.current.set(msg.id, el);
                        else messageRefs.current.delete(msg.id);
                      }}
                    >
                      {showDateDivider && (
                        <div className="my-3 flex justify-center">
                          <span className="rounded-full bg-slate-900/20 px-3 py-1 text-[11px] font-semibold text-white shadow-sm backdrop-blur-sm dark:bg-[#182533]/90 dark:text-slate-200">
                            {formatDateDivider(msg.timestamp)}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex items-end gap-2 ${
                          msg.isOutgoing ? "justify-end" : "justify-start"
                        }`}
                      >
                        {!msg.isOutgoing && isGroupOrChannel && (
                          <div className="w-8 shrink-0">
                            {showSender && (
                              <TelegramAvatar
                                entityId={
                                  msg.senderId || selectedChat?.id || null
                                }
                                title={msg.senderName}
                                size="sm"
                              />
                            )}
                          </div>
                        )}

                        <article
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2 shadow-sm transition sm:max-w-[76%] ${
                            msg.isOutgoing
                              ? "rounded-br-sm bg-[#effdde] text-slate-900 dark:bg-[#2b5278] dark:text-white"
                              : "rounded-bl-sm bg-white text-slate-900 dark:bg-[#182533] dark:text-[#f5f5f5]"
                          } ${
                            isFocused
                              ? "ring-2 ring-[#3390ec] ring-offset-2 ring-offset-transparent"
                              : ""
                          }`}
                        >
                          {showSender && (
                            <div className="mb-1 text-xs font-semibold text-[#2481cc] dark:text-[#6ab3f3]">
                              {msg.senderName}
                            </div>
                          )}

                          {selectedChat &&
                            !selectedChat.isSystemAnnouncement &&
                            msg.hasMedia && (
                              <MessageAttachment
                                chatId={selectedChat.id}
                                message={msg}
                                onOpenPhoto={(url, downloadUrl, fileName) =>
                                  setLightbox({ url, downloadUrl, fileName })
                                }
                              />
                            )}

                          <LinkifiedText
                            text={msg.text}
                            entities={msg.entities}
                            isOutgoing={msg.isOutgoing}
                            highlightQuery={activeSearchQuery}
                            onTelegramLinkClick={handleTelegramLinkClick}
                          />

                          {msg.buttons && msg.buttons.length > 0 && (
                            <div className="mt-2.5 flex flex-col gap-1.5">
                              {msg.buttons.map((btn, bIdx) => {
                                const tgTarget = parseTelegramInternalLink(btn.url);
                                if (tgTarget) {
                                  return (
                                    <button
                                      key={`${btn.url}-${bIdx}`}
                                      type="button"
                                      onClick={() => handleTelegramLinkClick(tgTarget)}
                                      className="flex w-full items-center justify-center rounded-xl border border-[#3390ec]/30 bg-[#3390ec]/10 px-3 py-2 text-xs font-semibold text-[#2481cc] transition hover:bg-[#3390ec]/20 dark:text-[#7cc4ff]"
                                    >
                                      {btn.text}
                                    </button>
                                  );
                                }
                                return (
                                  <a
                                    key={`${btn.url}-${bIdx}`}
                                    href={btn.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex w-full items-center justify-center rounded-xl border border-[#3390ec]/30 bg-[#3390ec]/10 px-3 py-2 text-xs font-semibold text-[#2481cc] transition hover:bg-[#3390ec]/20 dark:text-[#7cc4ff]"
                                  >
                                    {btn.text}
                                  </a>
                                );
                              })}
                            </div>
                          )}

                          {selectedChat?.isSystemAnnouncement && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/70 pt-2.5 dark:border-white/10">
                              <a
                                href="https://wa.me/94762901453"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-600"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>WhatsApp: 0762901453</span>
                              </a>
                            </div>
                          )}

                          {!selectedChat?.isSystemAnnouncement && (
                            <div className="mt-1 flex justify-end">
                              <time
                                dateTime={msg.timestamp}
                                className={`text-[10.5px] leading-none ${
                                  msg.isOutgoing
                                    ? "text-emerald-700/75 dark:text-sky-200/75"
                                    : "text-slate-400 dark:text-slate-400/80"
                                }`}
                              >
                                {formatBubbleTime(msg.timestamp)}
                              </time>
                            </div>
                          )}
                        </article>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Floating "Back to Latest Messages" pill when viewing a deep-linked older message */}
          {jumpedMessageId && !messagesLoading && (
            <div className="pointer-events-none absolute bottom-14 right-4 z-20">
              <button
                type="button"
                onClick={handleBackToLatest}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#3390ec] px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-[#2481cc]"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                <span>Latest Messages</span>
              </button>
            </div>
          )}

          {/* Slim Read-Only Footer */}
          <footer className="flex h-11 shrink-0 items-center justify-center gap-2 border-t border-slate-200 bg-white px-4 text-center text-xs font-medium text-slate-500 dark:border-[#232e3c] dark:bg-[#17212b] dark:text-slate-400">
            <Eye className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>
              Read-Only View: Messaging and account actions are disabled.
            </span>
          </footer>
        </section>

        {/* Right Drawer: Chat Info */}
        {infoOpen && selectedChat && (
          <aside className="fixed inset-0 top-14 z-30 flex flex-col border-l border-slate-200 bg-white dark:border-[#232e3c] dark:bg-[#17212b] lg:static lg:w-[320px] lg:shrink-0">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-[#232e3c]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {selectedChat.type === "channel"
                  ? "Channel Info"
                  : selectedChat.type === "group"
                    ? "Group Info"
                    : "Chat Info"}
              </h3>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                aria-label="Close info panel"
                className="rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202b36]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="flex flex-col items-center text-center">
                <TelegramAvatar
                  entityId={
                    selectedChat.isSystemAnnouncement ? null : selectedChat.id
                  }
                  title={chatInfo?.title || selectedChat.title}
                  size="xl"
                  isSystem={Boolean(selectedChat.isSystemAnnouncement)}
                />

                <div className="mt-3 flex items-center gap-1.5">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    {chatInfo?.title || selectedChat.title}
                  </h4>
                  {(chatInfo?.isVerified ||
                    selectedChat.isSystemAnnouncement) && (
                    <BadgeCheck className="h-4 w-4 text-[#3390ec]" />
                  )}
                </div>

                {chatInfoLoading ? (
                  <p className="mt-1 text-xs text-slate-400">
                    Loading details...
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {chatInfo?.membersCount !== null &&
                    chatInfo?.membersCount !== undefined
                      ? `${chatInfo.membersCount.toLocaleString()} ${
                          selectedChat.type === "channel"
                            ? "subscribers"
                            : "members"
                        }`
                      : selectedChat.type === "system"
                        ? "Official Announcement"
                        : selectedChat.type}
                    {chatInfo?.onlineCount
                      ? ` • ${chatInfo.onlineCount.toLocaleString()} online`
                      : ""}
                  </p>
                )}
              </div>

              <div className="mt-6 space-y-4">
                {chatInfo?.username && (
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Username
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#3390ec]">
                      @{chatInfo.username}
                    </p>
                  </div>
                )}

                {chatInfo?.about && (
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Description
                    </p>
                    <LinkifiedText
                      text={chatInfo.about}
                      onTelegramLinkClick={handleTelegramLinkClick}
                    />
                  </div>
                )}

                {!selectedChat.isSystemAnnouncement && (
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0e1621]/70">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Chat ID
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyChatId(selectedChat.id)}
                      className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 hover:text-[#3390ec] dark:text-slate-300"
                    >
                      <span>{selectedChat.id}</span>
                      {copiedId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Full-Screen Photo Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="flex h-14 shrink-0 items-center justify-between px-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate text-sm font-medium text-slate-200">
              {lightbox.fileName}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={lightbox.downloadUrl}
                download={lightbox.fileName}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3390ec] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2481cc]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save Photo</span>
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close photo preview"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.url}
              alt={lightbox.fileName}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
