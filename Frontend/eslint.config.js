// Модуль eslint.config.js — операции раздела Frontend.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier/flat';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = fileURLToPath(new URL('./apps/web/src/', import.meta.url));
const layers = ['shared', 'entities', 'pages', 'app'];

// Проверяем также реэкспорты и динамические импорты со строковым путём.
const webImports = {
  // create — создаёт новую запись.
  // Вход: context — контекст выполнения операции.
  // Результат: объект с полями ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration.
  create(context) {
    const file = context.filename;
    const [layer, slice] = relative(webRoot, file).split(sep);
    // check — проверяет допустимость операции.
    // Вход: source.
    // Результат: без возвращаемого значения.
    function check({ source }) {
      if (typeof source?.value !== 'string' || !source.value.startsWith('.')) {
        return;
      }
      const target = resolve(dirname(file), source.value);
      const [to, name, ...path] = relative(webRoot, target).split(sep);
      if (layers.indexOf(to) > layers.indexOf(layer)) {
        context.report({
          node: source,
          message: 'Импорт из вышестоящего слоя FSD.',
        });
      } else if (to === 'entities' || to === 'pages') {
        if (to === layer && name !== slice) {
          context.report({
            node: source,
            message: 'Импорт между слайсами одного слоя FSD.',
          });
        } else if (to !== layer && path.join('/') !== 'index.js') {
          context.report({
            node: source,
            message: 'Используйте публичный index.js слайса.',
          });
        }
      }
    }
    return {
      ImportDeclaration: check,
      ImportExpression: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
    };
  },
};

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['apps/web/src/{app,pages,entities,shared}/**/*.{js,jsx}'],
    plugins: { zarya: { rules: { 'web-imports': webImports } } },
    rules: { 'zarya/web-imports': 'error' },
  },
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-unused-vars': [
        'error',
        { varsIgnorePattern: '^[A-Z]', argsIgnorePattern: '^_' },
      ],
      'no-nested-ternary': 'error',
    },
  },
  {
    files: ['apps/*/src/**/*.{js,jsx}', 'packages/**/src/**/*.{js,jsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  prettier,
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    // Prettier отключает curly; вариант all совместим с форматтером.
    rules: {
      curly: ['error', 'all'],
    },
  },
];
