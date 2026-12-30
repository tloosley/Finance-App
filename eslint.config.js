import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist', 'private', 'node_modules', 'test-results', 'test-results-site', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['src/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser }, ...hooks.configs.flat['recommended-latest'] },
  {
    // The engine must stay pure: no React, no UI, no storage.
    files: ['src/engine/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['react*', '../ui/*', '../data/*'] }], 'no-restricted-globals': ['error', 'window', 'document', 'localStorage'] },
  },
  { files: ['scripts/**', '*.config.*', 'e2e/**'], languageOptions: { globals: globals.node } },
);
