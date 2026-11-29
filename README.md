# Read-Only Telegram Web Client (Next.js + GramJS Proxy)

A secure, strictly read-only Telegram web client powered by Next.js (App Router), Tailwind CSS, and GramJS (`telegram`) running exclusively on the backend.

## Security Architecture

- **Server-Side Only MTProto Session:** `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, and `TELEGRAM_SESSION` are read strictly in server-only modules (`src/lib/telegram.ts` with `import "server-only"` and `serverExternalPackages: ["telegram"]`) and are never sent to the browser.
- **Strictly `GET`-Only API Routes:**
  - `GET /api/chats` — Lists dialogs (groups, channels, chats) with title, ID, unread count, and last message preview.
  - `GET /api/messages?chatId=...&limit=50` — Returns messages with text, sender name, timestamp, and extracted URLs.
  - No routes or UI controls exist for sending messages, deleting messages, marking as read, editing profiles, or logging out Telegram devices.
- **Optional Chat Whitelist (`ALLOWED_CHAT_IDS`):** When set in `.env.local`, `/api/chats` filters dialogs and `/api/messages` blocks non-whitelisted chat IDs with `403 Forbidden` before querying Telegram.
- **Custom PIN Authentication:** All pages and API endpoints are protected by `src/middleware.ts` and defense-in-depth cookie verification using an HMAC-SHA256 signed `HttpOnly`, `SameSite=Strict` cookie derived from `APP_ACCESS_PIN`. Clicking **Lock / Sign Out** clears only the local browser cookie and never disconnects or logs out the Telegram session.

## Quickstart

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env.local` from the template:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` (from [my.telegram.org](https://my.telegram.org)), and choose a strong `APP_ACCESS_PIN`.

3. **Generate your `TELEGRAM_SESSION` string locally:**
   ```bash
   node scripts/generate-session.js
   ```
   Complete the phone number + OTP (and optional 2FA password) prompts, then paste the printed `TELEGRAM_SESSION=...` value into `.env.local`.

4. **(Optional) Restrict visible chats:**
   Set `ALLOWED_CHAT_IDS` in `.env.local` using comma-separated chat IDs (you can click any chat's `ID:` in the header to copy it).

5. **Run the app:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) and unlock with your `APP_ACCESS_PIN`.
