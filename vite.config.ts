import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { duel3DevApiPlugin } from './vite.duel3'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), duel3DevApiPlugin()],
  server: {
    port: 5173,
    strictPort: true,
  },
})
