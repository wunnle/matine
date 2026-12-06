import type { NextConfig } from "next";

// Firebase's sign-in pages, served from this domain (src/lib/sync.ts sets authDomain to it), so
// Google shows matine.kafagoz.com and Safari doesn't block the popup as cross-site.
const FIREBASE = "https://matine-6b3c8.firebaseapp.com";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/__/auth/:path*", destination: `${FIREBASE}/__/auth/:path*` },
      { source: "/__/firebase/:path*", destination: `${FIREBASE}/__/firebase/:path*` },
    ];
  },
  async redirects() {
    // The CKM cinema is now a hall of the cultural centre (see MERGED in src/app/data.ts).
    return [
      { source: "/venue/caddebostan-ckm-sinemasi", destination: "/venue/caddebostan-kultur-merkezi", permanent: true },
    ];
  },
};

export default nextConfig;
