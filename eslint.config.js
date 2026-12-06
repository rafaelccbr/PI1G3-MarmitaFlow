import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'artifacts/', '.wrangler/', 'node_modules/']),
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] }
  },
  { files: ['src/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['server/**/*.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['tests/**/*.js', 'scripts/**/*.mjs', '*.config.js'], languageOptions: { globals: globals.node } }
]);
