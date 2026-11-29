import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        tg: {
          // Authentic Telegram Night palette
          nightBg: "#0e1621",
          nightSidebar: "#17212b",
          nightHover: "#202b36",
          nightActive: "#2b5278",
          nightBubbleIn: "#182533",
          nightBubbleOut: "#2b5278",
          nightBorder: "#232e3c",
          // Authentic Telegram Day palette
          dayBg: "#e7ebf0",
          daySidebar: "#ffffff",
          dayHover: "#f1f4f8",
          dayActive: "#3390ec",
          dayBubbleIn: "#ffffff",
          dayBubbleOut: "#effdde",
          dayBorder: "#dfe5ec",
          accent: "#3390ec",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
