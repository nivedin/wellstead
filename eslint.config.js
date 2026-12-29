// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Pages about someone's training. A trainer opens them for a client too.
const theirs =
  '/^\\u002F(workout|workout-finish|workout-body|workout-share|exercise|exercise-sessions|exercise-picker|exercise-new|history|template)(\\u002F|$)/';
const sayWhose = 'This page can be about a trainer’s client. Say whose it is: params: { …, ...ofClient(db) }, or client: its id.';

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'expo-sqlite',
              importNames: ['useSQLiteContext'],
              message: 'Use useDb from @/db/use-db, which on a client’s page is their database.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: `CallExpression:matches([callee.object.name="router"], [callee.name="glideTo"]) > Literal[value=${theirs}]`,
          message: sayWhose,
        },
        {
          selector: `ObjectExpression:has(> Property[key.name="pathname"][value.value=${theirs}]):not(:has(CallExpression[callee.name="ofClient"], Property[key.name="client"]))`,
          message: sayWhose,
        },
      ],
    },
  },
  { files: ['src/db/use-db.tsx'], rules: { 'no-restricted-imports': 'off' } },
]);
