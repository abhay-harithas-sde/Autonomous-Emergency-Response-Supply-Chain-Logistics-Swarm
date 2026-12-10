import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['server/**/*.ts', 'shared/**/*.ts'],
      exclude: [
        'shared/supabase.types.ts',
        'server/engine/persistenceTypes.ts',
        'server/routes/context.ts',
        '**/*.d.ts',
      ],
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 85,
        statements: 85,
        functions: 85,
        branches: 75,
      },
    },
  },
});
