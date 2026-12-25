---
name: filecab-code-rules
description: Compact checklist of the Filecab code, style, model placement and test rules from AGENTS.md and specs/contributing.md. Use before you write or review any TypeScript, React or SCSS code in this repository.
---

# Filecab code rules

`AGENTS.md` and `specs/contributing.md#code-rules` own these rules. This is the checklist.

## TypeScript

- A blank line before each function declaration (before its JSDoc), and before `if` and `return` when another statement precedes them in the block. A blank line after a complete `if` when a statement follows. No blank line at the start of a block.
- A short JSDoc on every module-level function, also non-exported helpers. Document interfaces.
- Blank lines between top-level `const`, `enum`, `type` and `interface` declarations.
- No nested ternaries. Use a module-level lookup map for a fixed key, or `if` statements.
- Large static tables, configuration objects and arrays live at module scope.
- Prefer string enums to `as const` value sets. Use `Object.values(EnumName)`.
- IDs, timestamps, versions and cursors are primitives. No branded types.
- No Zod. Server validation uses class-validator and class-transformer. Shared contracts are typed models with no runtime parsers.
- Remove unused imports, locals and components.

## Models

- Shared enums, constants, interfaces and types go in a `models/` directory.
- A model of one component goes in its folder as `model-<component>.ts`.

## React and styles

- One component in each named folder: `library-card/library-card.tsx` with `library-card.scss` next to it. No components in `index.ts(x)`.
- Large components keep layout and state. Move a self-contained part with its own data, wrappers or styles into its own component. No JSX in reassigned local variables.
- SCSS: BEM block classes, responsive overrides inside the selector block, blank lines between groups, class selectors rather than element selectors, state attributes such as `[aria-pressed='true']` instead of state classes.
- English and Russian strings together.

## Tests

- Test meaningful behavior and regressions only. No tests that mirror the implementation.
- Never test the visual layout: no sizes, positions, CSS values, computed styles or `toHaveCSS`. Test visible text, roles, states, counts and the results of actions.

## Checks

`pnpm format` runs ESLint Stylistic and Prettier. The `test-runner` agent runs the full checks.
