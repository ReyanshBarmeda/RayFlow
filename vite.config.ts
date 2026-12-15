import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Relative base so the built app loads from file:// inside Electron.
  base: './',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, host: true },
  build: { target: 'es2022' },
});
