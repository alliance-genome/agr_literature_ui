import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Vite replaced Create React App (SCRUM-7063).
// - envPrefix keeps the REACT_APP_ names, so the .env* files and the Docker build are unchanged;
//   code reads them as import.meta.env.REACT_APP_*.
// - outDir stays build/, which the Dockerfile copies into nginx.
export default defineConfig({
  plugins: [react()],
  envPrefix: 'REACT_APP_',
  server: { port: 3001, open: false },
  preview: { port: 3001 },
  build: { outDir: 'build', sourcemap: true },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.js',
    css: false,
    // CRA ran Jest with resetMocks: the tests were written for mocks being reset before each test.
    mockReset: true,
    include: ['src/**/*.test.{js,jsx}'],
  },
});
