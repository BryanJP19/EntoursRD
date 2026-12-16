import { defineConfig } from 'vitest/config';

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgresql://entours:entours@localhost:5432/entours_test?schema=public';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB,
      JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret',
      PUBLIC_SITE_URL: 'http://localhost:5173',
      UPLOAD_DIR: '/tmp/entours-test-uploads',
    },
  },
});
