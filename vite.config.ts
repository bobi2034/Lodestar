import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolveChatCompletionsUrl } from './src/api-url'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const configuredUrl = env.VITE_OPENAI_API_URL?.trim()
  const endpoint = configuredUrl ? new URL(resolveChatCompletionsUrl(configuredUrl)) : undefined

  return {
    plugins: [react(), tailwindcss()],
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      watch: {
        ignored: ['**/src-tauri/**'],
      },
      proxy: endpoint ? {
        // 浏览器只请求同源路径，Vite 转发到固定的服务商接口。
        '/api/vision': {
          target: endpoint.origin,
          changeOrigin: true,
          rewrite: () => `${endpoint.pathname}${endpoint.search}`,
          configure(proxy) {
            proxy.on('error', () => {
              console.error('[vision proxy] 无法连接上游 API，请检查网络、接口地址和 TLS 证书。')
            })
          },
        },
      } : undefined,
    },
  }
})
