import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import uiScenarios from './scripts/eslint/ui-scenarios.mjs';
import codeQuality from './scripts/eslint/no-pass-through.mjs';
import steps from './scripts/eslint/step-contract.mjs';
import documentation from './scripts/eslint/russian-jsdoc.mjs';
import actionNames from './scripts/eslint/action-names.mjs';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'artifacts/**',
      'allure-*/**',
      'test-results/**',
      'coverage/**',
      '.codex/**',
      'android-native/**',
    ],
  },
  {
    files: ['**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { 'code-quality': codeQuality, steps, documentation, 'action-names': actionNames },
    rules: {
      'code-quality/no-pass-through': 'error',
      'action-names/action-name': 'error',
      'steps/descriptive-name': 'error',
      'documentation/russian-jsdoc': 'error',
    },
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', '*.config.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, prettier],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-constant-binary-expression': 'error',
      'no-empty': 'error',
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }],
      '@typescript-eslint/no-empty-function': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='waitForTimeout']",
          message: 'Wait for an observable element or event instead of a fixed delay.',
        },
        {
          selector: "CallExpression[callee.property.name='pause']",
          message: 'Wait for an observable element or event instead of a fixed delay.',
        },
      ],
    },
  },
  {
    files: [
      'tests/web/**/*.spec.ts',
      'tests/mobile/**/*.spec.ts',
      'tests/umbrella/**/*.spec.ts',
      'tests/auth-ci/web.spec.ts',
      'tests/auth-ci/e2e.spec.ts',
    ],
    plugins: { 'ui-scenarios': uiScenarios },
    linterOptions: { noInlineConfig: true },
    rules: {
      'ui-scenarios/declarative-ui': 'error',
      'steps/final-assertion': 'error',
    },
  },
  {
    files: ['src/pages/**/*.ts', 'src/screens/**/*.ts'],
    plugins: { 'ui-scenarios': uiScenarios },
    rules: {
      'ui-scenarios/action-method-names': 'error',
      'steps/final-assertion': 'error',
    },
  },
  // Existing API code is outside this refactor; retain its unused parameter as a named exception.
  {
    files: ['tests/auth-ci/api.spec.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { args: 'all', argsIgnorePattern: '^scenario$', varsIgnorePattern: '^scenario$' },
      ],
    },
  },
  // Keep this after eslint-config-prettier: Prettier preserves these gaps but does not add them.
  {
    files: ['**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}'],
    rules: {
      'lines-between-class-members': [
        'error',
        {
          enforce: [
            { blankLine: 'always', prev: '*', next: 'method' },
            { blankLine: 'always', prev: 'method', next: '*' },
          ],
        },
      ],
    },
  },
);
