import reactHooks from 'eslint-plugin-react-hooks';
import { defineRepoLintConfig } from '@rexezuge/tooling/eslint';

export default [
  ...defineRepoLintConfig({ scope: '@durable-dav' }),
  // --- Unicorn v78: three preset rules this repo declines, each with the reason ---
  //
  // A unicorn major brings rules into `recommended` that the tree has never
  // been checked against; v78 added `prefer-combined-guards` and
  // `no-unnecessary-parameters`, and its autofix for
  // `no-asterisk-prefix-in-documentation-comments` (a v77 addition the kit's
  // block does not turn off) rewrites every JSDoc block in the tree. None is a
  // defect in this code, so they are declined here rather than "fixed" by
  // rewriting the code they object to — the same resolution v77's new rules got.
  {
    rules: {
      // The house documentation style is a JSDoc block whose continuation lines
      // are asterisk-prefixed. The autofix strips the `* `, producing prose no
      // editor renders as JSDoc — a deliberate, uniform style becomes an
      // unreadable one to satisfy a formatting preference.
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // This codebase writes one guard per line, each carrying its own comment
      // (`prefer-simple-condition-first` is off for the same reason). Combining
      // guards with `||` merges conditions whose comments explain different
      // rejections — an empty range is not an unparseable header, and an
      // unreadable credential registry is not another owner's handle — so the
      // combined guard has nowhere to put the distinction.
      'unicorn/prefer-combined-guards': 'off',
    },
  },
  {
    files: ['test/**/*.{ts,tsx,mts,cts}', '**/*.test.{ts,tsx,mts,cts}', '**/*.spec.{ts,tsx,mts,cts}'],
    rules: {
      // Fixture factories keep parameters the current suite never varies —
      // `volumeRow(overrides)`, `basic(username, password)`,
      // `pullOnlyFixture(options)`. Dropping them hardcodes the exact values the
      // factory exists to swap, and a positional `basic('not-the-password')`
      // reads as a username. The parameter list is the fixture's API, not dead
      // weight.
      'unicorn/no-unnecessary-parameters': 'off',
    },
  },
  // --- React Hooks: rules of hooks for the SPA ---
  // The kit's factory is a zero-dependency package, so a consumer's extra plugin
  // is the consumer's line to append — the kit README's prescribed shape.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs['recommended-latest'].rules,
  },
];
