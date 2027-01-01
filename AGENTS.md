# SDD

[Important rules for making changes](specs/index.md)

To deliver a feature, follow the [feature workflow](specs/contributing.md#feature-workflow). It lists the change-size rule and the [local checks](specs/contributing.md#local-checks), including the test database setup.

# Specs

Use ASD-STE100 for all specs.

# Validation rules

Do not use Zod or add it as a dependency anywhere in the repository. Use class-validator/class-transformer for server request validation. Shared contracts use typed models directly, without runtime parsers or client validation.

# Function declaration rules

Separate function declarations from preceding code with a blank line (before their JSDoc, when present). Add a short JSDoc comment describing the purpose of every module-level function declaration, including non-exported helpers.

Require a blank line before function declarations (before attached JSDoc) and before `if` and `return` statements when another statement precedes them in the same block. Require a blank line after each complete `if` statement when another statement follows in the same block. Do not insert blank lines at the start of a block or between an unbraced `if` and its body. Enforce statement spacing with ESLint Stylistic alongside Prettier in format, format:check and the staged-file hook.

# Constant declaration rules

Keep large static lookup tables, configuration objects and arrays at module scope, outside functions, when they do not depend on function arguments or local state.

Give each exported module-level constant a name that identifies its domain and what it represents. The name must be clear at the import site. For example, use `KINOPOISK_CURRENT_BUDGET_RESET_AT` instead of `CURRENT_ROW`.

Prefer module-level constant lookup maps over nested ternary operators when selecting values by a fixed key. Use explicit `if` statements for ordered conditions or predicates that do not fit a lookup map. Do not use nested ternary operators; enforce this with ESLint in formatting checks and the staged-file hook.

# Style rules

Place each React component in its own named folder, with a source file named for the component (for example, `library-browser/library-browser.tsx`). Never declare a React component in an `index.ts` or `index.tsx` file; use index files only to re-export modules. Put shared model declarations (enums, model constants, interfaces, and types used across modules) in a `models/` directory. Put a model used by only one component in that component's folder in a file prefixed with `model-` (for example, `model-library-browser.ts`).

Keep large components, such as forms and pages, focused on layout and state. Move a self-contained part of the markup into its own component when the part has its own derived data, conditional wrappers (for example a tooltip shown only for some data) or its own styles. Pass it plain data as props, and let it compute the values it shows. Do not build JSX in local variables and reassign them in `if` statements; return the variants from a small component instead. Move the part's styles to the new component's stylesheet with its own block class.

These rules apply to styles throughout the repository.

1. Keep mobile and other responsive overrides inside the corresponding selector block, alongside its base declarations. Do not collect mobile overrides in a separate media-query section at the end of the stylesheet.
2. Separate style groups with a blank line: between selector blocks, before nested selectors or media queries, and after nested blocks when another group follows.
3. Prefer class selectors over element selectors. Add descriptive classes to template elements instead of styling tags such as `h1`, `p`, or `button`. Use element selectors only when a class-based approach would be impractical, such as global resets or styling markup outside the application's control. Attribute selectors that describe component state are acceptable, for example `[aria-pressed='true']`, `[aria-current='page']`, `[aria-expanded='true']`, `[data-popup-open]` or `[data-state]`; do not add state classes that duplicate these attributes.
4. Keep component styles in separate stylesheets alongside the components that use them, and import those styles from the corresponding component. Keep shared and global styles in dedicated stylesheets. Avoid duplicating rules and remove styles and imports that are no longer used. Preserve existing styling, responsive behavior, CSS specificity, cascade order, and style precedence when moving rules.

For example:

```scss
.brand {
  display: flex;
  align-items: center;
  gap: 26px;
  margin-bottom: 40px;

  @media (max-width: 600px) {
    gap: 18px;
    margin-bottom: 30px;
  }

  &-title {
    margin: 0 0 3px;
    font-size: 36px;
    line-height: 1.2;
    letter-spacing: -1px;

    @media (max-width: 600px) {
      font-size: 30px;
    }
  }

  &-description {
    margin: 0;
    color: #818896;
    font-size: 20px;

    @media (max-width: 600px) {
      font-size: 17px;
    }
  }
}
```

### Component Style Colocation

- Keep component-specific styles colocated with their React components.
- Each component should have its own stylesheet (e.g., `ComponentName.tsx` → `ComponentName.scss`) imported directly into the component.
- Do not place component-specific styles in global stylesheets.
- Global stylesheets should contain only resets, typography, design tokens, CSS variables, and truly application-wide styles.
- When refactoring, move existing component-specific CSS rules into the corresponding component stylesheets.
- Avoid duplicating CSS rules. Extract genuinely shared styles into dedicated shared stylesheets when necessary.
- Preserve existing appearance, responsive behavior, and functionality, including CSS specificity, cascade order, and style precedence.
- Prefer locally scoped class names to avoid collisions. Importing a regular CSS or SCSS file does not automatically scope its styles.

# Testing rules

Write tests only when they verify meaningful behavior or prevent regressions. Avoid redundant tests and tests that merely mirror the implementation.

Do not write tests for API routes that exist only for testing or diagnostics, for example the route that fails on purpose to check error reporting.

Do not test the visual layout. Do not assert sizes, positions, distances, alignment, CSS property values, computed styles, scroll metrics, line counts or grid column counts, for example with `toHaveCSS`, `boundingBox` comparisons or `getComputedStyle`. Test what the user can do and see instead: visible text, roles, states, counts and the results of actions. Use element coordinates only to drive pointer gestures, such as a drag or a swipe. Check the appearance with screenshots and mockups, not with assertions.

Use primitive types (`string`, `number`, etc.) directly instead of branded types or aliases for individual IDs, timestamps, versions and cursors.

# Developing

Before starting a task:

1. Analyze all requirements and identify ambiguities.
2. If clarification is needed, ask all questions in one batch.
3. Review the answers and clarify any remaining critical uncertainties.
4. Once requirements are clear, execute the task.
5. Skip questions when requirements are already clear. Use existing project conventions for minor details.

Before you report a completed code change to the owner, run the review gate in `.claude/skills/filecab-review-gate/SKILL.md`: checks, a Claude review and an independent Codex review, then fixes. A small change skips both reviews and needs only the checks; the skill defines a small change. Codex itself only reviews; it does not run the gate.
