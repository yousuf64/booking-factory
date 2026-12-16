import type { NextConfig } from "next";

// The console renders in the browser from its own JSON routes (polling + refresh), so it
// doesn't use Cache Components / partial prerendering.
const nextConfig: NextConfig = {
  reactCompiler: true,
  // The console lives inside the booking app's repo; keep Turbopack scoped to this folder.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
