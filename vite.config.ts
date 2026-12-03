import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// Dev proxy: the browser calls /zbx and Vite forwards it to the Zabbix JSON-RPC API.
// This avoids CORS problems, and the Zabbix address is set in one place.
// Point it elsewhere with ZABBIX_URL in .env.local, e.g. ZABBIX_URL=http://10.0.0.5:8080
// (production uses nginx instead; see deploy/).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.ZABBIX_URL || 'http://localhost:8081'
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/zbx': {
          target,
          changeOrigin: true,
          rewrite: () => '/api_jsonrpc.php',
        },
      },
    },
  }
})
