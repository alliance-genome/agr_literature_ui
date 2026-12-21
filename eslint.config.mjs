// Replaces the lint that Create React App ran inside every build (SCRUM-7063). Like CRA's
// "react-app" config, the rules warn rather than fail: `npm run lint` lists them.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const asWarnings = (rules) => Object.fromEntries(
  Object.entries(rules).map(([name, setting]) => [name, Array.isArray(setting) ? ['warn', ...setting.slice(1)] : 'warn'])
);

export default [
  { ignores: ['build/', 'node_modules/', 'public/', '**/*.old'] },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.vitest },
    },
    settings: { react: { version: 'detect' } },
    plugins: { react, 'react-hooks': reactHooks },
    rules: {
      ...asWarnings(js.configs.recommended.rules),
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'react/jsx-no-undef': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-undef': 'error',
      // Not in CRA's react-app config, and common in existing reducers: off rather than 190 warnings.
      'no-case-declarations': 'off',
      'no-prototype-builtins': 'off',
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}', 'src/**/__tests__/**', 'src/setupTests.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['scripts/**/*.js', '*.config.{js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
];
