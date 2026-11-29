#!/usr/bin/env node
/**
 * Standalone GramJS StringSession Generator
 *
 * Usage:
 *   node scripts/generate-session.js
 *
 * Logs into Telegram once from your local terminal using your phone number,
 * OTP code, and optional 2FA password, then prints a TELEGRAM_SESSION string
 * to paste into your .env.local file.
 */

const fs = require("fs");
const path = require("path");
const { TelegramClient } = require("telegram");
const { StringSession } = require("telegram/sessions");
const input = require("input");

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  const values = {};
  if (!fs.existsSync(envPath)) return values;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    values[key] = val;
  }
  return values;
}

async function main() {
  console.log("\n=== Telegram GramJS StringSession Generator ===\n");
  console.log(
    "This script runs locally to generate a reusable TELEGRAM_SESSION string."
  );
  console.log("Get your API ID and API Hash at https://my.telegram.org\n");

  const envLocal = loadEnvLocal();

  let apiIdRaw = process.env.TELEGRAM_API_ID || envLocal.TELEGRAM_API_ID || "";
  if (!apiIdRaw || apiIdRaw === "12345678") {
    apiIdRaw = await input.text("Enter your TELEGRAM_API_ID: ");
  } else {
    console.log(`Using TELEGRAM_API_ID from environment/.env.local: ${apiIdRaw}`);
  }

  const apiId = Number.parseInt(apiIdRaw.trim(), 10);
  if (!Number.isFinite(apiId) || apiId <= 0) {
    console.error("Error: TELEGRAM_API_ID must be a positive integer.");
    process.exit(1);
  }

  let apiHash =
    process.env.TELEGRAM_API_HASH || envLocal.TELEGRAM_API_HASH || "";
  if (!apiHash || apiHash === "0123456789abcdef0123456789abcdef") {
    apiHash = await input.text("Enter your TELEGRAM_API_HASH: ");
  } else {
    console.log("Using TELEGRAM_API_HASH from environment/.env.local.");
  }

  apiHash = apiHash.trim();
  if (!apiHash) {
    console.error("Error: TELEGRAM_API_HASH cannot be empty.");
    process.exit(1);
  }

  const stringSession = new StringSession("");
  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  try {
    await client.start({
      phoneNumber: async () =>
        (
          await input.text(
            "Enter your phone number (with country code, e.g. +6591234567): "
          )
        ).trim(),
      password: async () =>
        await input.password(
          "Enter your 2FA cloud password (press Enter if not enabled): "
        ),
      phoneCode: async () =>
        (await input.text("Enter the OTP code sent by Telegram: ")).trim(),
      onError: (err) => {
        console.error("Telegram login error:", err.message || err);
      },
    });

    const sessionString = client.session.save();

    console.log("\nSuccessfully authenticated with Telegram.");
    console.log("Add the following line to your .env.local file:\n");
    console.log(`TELEGRAM_SESSION=${sessionString}\n`);
    console.log(
      "SECURITY WARNING: Treat TELEGRAM_SESSION like a password. Never commit it or expose it to the browser."
    );
  } finally {
    await client.disconnect();
  }
}

main().catch((err) => {
  console.error("Fatal error generating session:", err);
  process.exit(1);
});
