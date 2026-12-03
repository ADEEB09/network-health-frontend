import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev proxy: the browser calls /zbx and Vite forwards it to the Zabbix JSON-RPC API.
// This avoids CORS problems, and the Zabbix address is set in one place.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/zbx': {
        target: 'http://localhost:8081',
        changeOrigin: true,
        rewrite: () => '/api_jsonrpc.php',
      },
    },
  },
})
