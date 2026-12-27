import type { NextConfig } from "next";

const privateHeaders = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

export default {
  async redirects() {
    return [{ source: "/palolabs", destination: "/labs", permanent: true }];
  },
  poweredByHeader: false,
  outputFileTracingIncludes: { "/api/admin/insights{,/**}": ["./public/insights/media/**/*"] },
  async headers() {
    return [
      { source: "/:path*", headers: [
        { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; script-src-attr 'none'; frame-ancestors 'none'; form-action 'self'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "X-Frame-Options", value: "DENY" },
        ...(process.env.VERCEL_ENV === "production"
          ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ] },
      { source: "/admin/:path*", headers: privateHeaders },
      { source: "/api/admin/:path*", headers: privateHeaders },
      { source: "/api/identity/:path*", headers: privateHeaders },
      { source: "/api/internal/:path*", headers: privateHeaders },
      { source: "/account/:path*", headers: privateHeaders },
      { source: "/api/account/notifications", headers: privateHeaders },
      { source: "/api/connect/:path*", headers: privateHeaders },
      { source: "/connect/:privatePage(dashboard|organization|requests)/:path*", headers: privateHeaders },
      { source: "/api/internhub/:path*", headers: privateHeaders },
      { source: "/internhub/:candidate(profile|dashboard|applications|settings|login|register)/:path*", headers: privateHeaders },
      { source: "/api/enquiries", headers: privateHeaders },
      { source: "/api/health/database", headers: privateHeaders },
      { source: "/:identityPage(account|login|register|forgot-password|reset-password|verify-email|recover-account)", headers: privateHeaders },
    ];
  },
} satisfies NextConfig;
