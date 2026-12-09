import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The UI lives in web/. In development (npm run web:dev) Vite serves it on port 5173
// and forwards /chat to the Nest server on port 3000. In production Nest serves web/dist itself.
const serverAddress = process.env.SERVER_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/chat': serverAddress,
    },
  },
});
