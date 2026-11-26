import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 1818,
    proxy: {
      "/api": {
        target: `http://localhost:${process.env.API_PORT ?? 1819}`,
        changeOrigin: true,
      },
    },
  },
});
