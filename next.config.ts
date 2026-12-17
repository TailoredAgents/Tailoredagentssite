import { resolve } from "node:path";
import type { NextConfig } from "next";
import { browserScriptSources, browserUpgradeDirective, voiceBrowserFixture, voiceDashboardHeaders } from "./lib/security/voice-browser";

const voiceFixture = voiceBrowserFixture();
const fixtureWebpack: NextConfig["webpack"] = (config, { isServer }) => {
  if (!isServer) config.resolve.alias["@twilio/voice-sdk"] = resolve("scripts/voice-browser-sdk-fixture.ts");
  return config;
};
const metaPixel = process.env.NEXT_PUBLIC_META_PIXEL_ENABLED === "true" && /^\d{5,30}$/.test(process.env.NEXT_PUBLIC_META_PIXEL_ID || "");
const metaScript = metaPixel ? " https://connect.facebook.net" : "";
const metaEvents = metaPixel ? " https://www.facebook.com https://connect.facebook.net" : "";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: `default-src 'self'; script-src ${browserScriptSources()}${metaScript}; style-src 'self' 'unsafe-inline'; img-src 'self' data:${metaEvents}; font-src 'self'; connect-src 'self'${metaEvents}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'${browserUpgradeDirective()}` },
];

const nextConfig: NextConfig = {
  // Keep assistant browser verification independent of another active dev server.
  distDir: process.env.AGREEMENT_BROWSER_TEST === 'true' ? '.next-agreement-test' : process.env.ASSISTANT_BROWSER_TEST === 'true' ? '.next-assistant-test' : '.next',
  // Keep server-only native dependencies out of the JavaScript bundle.
  serverExternalPackages: ["twilio", "@napi-rs/canvas"],
  outputFileTracingIncludes: {"/api/agreements": ["./assets/assistant/NotoSans-Regular.ttf"], "/api/revenue-share/admin": ["./assets/assistant/NotoSans-Regular.ttf"], "/api/assistant/**/*": ["./scripts/assistant/document-*.mjs", "./assets/assistant/*", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/**/*", "./node_modules/{yauzl,saxes,xmlchars,fflate,pdf-lib,pako,tslib,sharp}/**/*", "./node_modules/@pdf-lib/**/*", "./node_modules/@img/**/*"], "/api/cron/search-console": ["./scripts/assistant/document-*.mjs", "./assets/assistant/*", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/**/*", "./node_modules/{yauzl,saxes,xmlchars,fflate,pdf-lib,pako,tslib,sharp}/**/*", "./node_modules/@pdf-lib/**/*", "./node_modules/@img/**/*"]},
  ...(voiceFixture ? { webpack: fixtureWebpack, turbopack: { resolveAlias: { "@twilio/voice-sdk": { browser: "./scripts/voice-browser-sdk-fixture.ts" } } } } : {}),
  // The development badge covers the mobile attachment control in browser tests.
  ...(process.env.ASSISTANT_BROWSER_TEST === "true" ? { devIndicators: false as const } : {}),
  poweredByHeader: false,
  compress: true,
  async redirects() {
    return [{ source: "/:path*", has: [{ type: "host" as const, value: "tailoredagents.com" }], destination: "https://www.tailoredagents.com/:path*", permanent: true }];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      ...["/sign/:path*", "/partner-portal/:path*", "/api/agreements/:path*", "/api/revenue-share/:path*"].map(source => ({source,headers:[{key:"Cache-Control",value:"private, no-store"},{key:"Referrer-Policy",value:"no-referrer"},{key:"X-Robots-Tag",value:"noindex, nofollow"}]})),
      { source: "/oauth/:path*", headers: [
        { key: "Cache-Control", value: "private, no-store" },
        // Keep the Origin on same-site form posts; reveal no referrer to the OAuth callback.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Content-Security-Policy", value: `default-src 'self'; script-src ${browserScriptSources()}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'${browserUpgradeDirective()}` },
      ] },
      { source: "/dashboard/:path*", headers: voiceDashboardHeaders(voiceFixture) },
      { source: "/sign-in", headers: [{ key: "Content-Security-Policy", value: `default-src 'self'; script-src ${browserScriptSources()}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'${browserUpgradeDirective()}` }] },
    ];
  },
};

export default nextConfig;
