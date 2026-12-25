import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Changing pages in place asks the server every time, so its answer can
  // name a newer build (lib/page-change.ts). Back and Forward still reuse
  // the page they return to.
  experimental: { staleTimes: { static: 0, dynamic: 0 } },
};

export default nextConfig;
