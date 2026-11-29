import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@fleet/database', '@fleet/movements'],
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  allowedDevOrigins: ['odin-frowzier-spatteringly.ngrok-free.dev'],
};

export default nextConfig;
