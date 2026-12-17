import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

if (
  process.env.NODE_ENV === 'development' &&
  !process.versions?.webcontainer
) {
  initOpenNextCloudflareForDev();
}

const nextConfig: NextConfig = {
  transpilePackages: ['@fleet/database', '@fleet/movements'],
  experimental: {
    agentFeedback: false,
  },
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
