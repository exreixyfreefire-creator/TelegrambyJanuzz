export type ChatType = "channel" | "group" | "user" | "system";

export interface ChatDialog {
  id: string;
  title: string;
  type: ChatType;
  unreadCount: number;
  lastMessage: string;
  lastMessageDate: string | null;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  isBot: boolean;
  isContact: boolean;
  isSystemAnnouncement?: boolean;
}

export interface ChatFolder {
  id: number;
  title: string;
  chatIds: string[];
  unreadCount: number;
}

export interface EmbeddedUrl {
  url: string;
  label?: string;
}

export interface MessageEntitySpan {
  type: "text_url" | "url" | "bold" | "code" | "pre";
  offset: number;
  length: number;
  url?: string;
}

export interface InlineUrlButton {
  text: string;
  url: string;
}

export type MediaKind =
  | "photo"
  | "document"
  | "video"
  | "audio"
  | "voice"
  | "sticker"
  | "other"
  | null;

export interface ChatMessage {
  id: number;
  text: string;
  senderName: string;
  senderId: string | null;
  timestamp: string;
  urls: EmbeddedUrl[];
  entities: MessageEntitySpan[];
  buttons?: InlineUrlButton[];
  hasMedia: boolean;
  mediaLabel: string | null;
  mediaKind: MediaKind;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  isOutgoing: boolean;
}

export interface ChatDetailsInfo {
  id: string;
  title: string;
  type: ChatType;
  username: string | null;
  about: string | null;
  membersCount: number | null;
  onlineCount: number | null;
  isVerified: boolean;
}

export interface ChatsApiResponse {
  chats: ChatDialog[];
  folders: ChatFolder[];
  whitelistActive: boolean;
  fetchedAt: string;
}

export interface MessagesApiResponse {
  chatId: string;
  chatTitle: string;
  messages: ChatMessage[];
  totalMatches: number;
  isSearchMode: boolean;
  fetchedAt: string;
}
