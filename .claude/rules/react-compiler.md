---
paths:
  - "src/**/*.tsx"
---

# React Compiler rules

Every component is compiled by React Compiler 1.0 (`vite.config.ts`). It memoises what it can
prove pure; a component it cannot lower is left as it is, silently — Biome has no compiler
rules to say so.

- Render is pure: no mutation of props, state, atoms' values or module variables while
  rendering; no reading or writing `ref.current` during render (only in effects and handlers).
- State is replaced, never mutated (`[...list, item]`, `{ ...object, key }`).
- Hooks are called unconditionally, at the top level, in the same order every render.
- Components are declared at module level, never inside another component or a test's body.
- No `useMemo`, `useCallback` or `memo` by reflex. Keep the ones there are; add one only for an
  identity an effect depends on, or where a measurement says so.
- Props destructuring defaults (`{ priority = false }`) compile on Babel 7 — the reason
  `@babel/core` stays on 7 — but broke under Babel 8; do not move `@babel/core` to 8 until the
  compiler is built on it.
- A change for performance comes with before/after numbers from React's profiling build, as
  in the harness decision `0004-the-dashboard-is-built-with-react-compiler.md`.
