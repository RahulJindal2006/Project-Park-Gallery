import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['dist', 'public'] },
  js.configs.recommended,
  { files: ['src/**/*.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser, __PARK__: 'readonly' } }, rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
  { files: ['tests/**/*.js', 'tools/**/*.mjs', '*.config.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node } },
]
