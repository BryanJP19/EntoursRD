import { defineConfig } from 'tsup';

// Empaqueta el servidor e incluye @entours/shared (es código TypeScript del monorepo).
export default defineConfig({
  entry: ['src/server.ts', 'src/vercel.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  splitting: false,
  noExternal: ['@entours/shared'],
});
