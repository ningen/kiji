import { defineConfig } from "void/config";

export default defineConfig({
  target: "cloudflare",
  database: {
    readReplication: false,
  },
  routing: {
    alwaysUseHttps: true,
    typedRoutes: true,
  },
  head: {
    title: "kiji",
    htmlAttrs: { lang: "ja" },
    meta: [
      { charset: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#F6F5F1" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "kiji" },
    ],
    link: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  },
  worker: {
    compatibility_date: "2026-02-24",
    compatibility_flags: ["nodejs_compat"],
  },
  cloudflare: {
    name: "kiji",
    workers_dev: false,
    preview_urls: false,
  },
});
