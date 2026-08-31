// API サーバのオリジンは NEXT_PUBLIC_API_URL から導出する（api-client.ts と同じ既定値）
const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8100').origin

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  
  agentRules: false,

  turbopack: {},

  // PWA対応のためのヘッダー設定
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              `connect-src 'self' ${apiOrigin}`,
              "worker-src 'self' blob:",
              "media-src 'self' blob:"
            ].join('; ')
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          }
        ]
      }
    ]
  },
}

module.exports = nextConfig

