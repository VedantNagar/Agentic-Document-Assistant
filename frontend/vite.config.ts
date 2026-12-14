import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the page runs on :5173 and the API on :8000. Browsers block
    // calls between different ports (CORS) unless the server allows them, so the
    // dev server forwards every /api request to the backend instead. The browser
    // only ever talks to :5173 and never sees a cross-origin request.
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
