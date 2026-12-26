# Upstream Issues & Enhancements for `@discoveraniket/workbench-ui`

Tracking bugs, missing tokens, and theme definitions currently worked around in LitSift that should be moved upstream into `@discoveraniket/workbench-ui`.

---

## 1. Bug: `TabBar` `useLayoutEffect` infinite update loop (`Maximum update depth exceeded`)

- **Location:** `node_modules/@discoveraniket/workbench-ui/dist/index.mjs` (lines ~4248–4251, inside `TabBar`)
- **Symptom:** Clicking an `.md` file in the Explorer crashes the UI with a blank screen and:
  ```text
  Uncaught Error: Maximum update depth exceeded.
      at index.mjs:4248:5
      at index.mjs:4251:5
      at commitHookLayoutEffects
  ```
- **Root Cause:** `TabBar` runs a `useLayoutEffect` depending on `[measure, items]` that calls `setVisibleCount(...)` whenever the `items` array reference changes, without guarding whether the computed count actually changed. When a parent re-renders with a new `items` array reference (for example, while loading paper metadata for an `.md` tab), React hits its nested update limit.
- **Recommended Upstream Fix:**
  - Guard `setVisibleCount` updates so they bail out when unchanged (e.g., `setVisibleCount((prev) => (prev === next ? prev : next))`).
  - Avoid depending on the raw `items` array identity in `useLayoutEffect` when only `items.length` (or measured widths) changed.
- **Current Local Workaround:**
  - `src/components/layout/EditorTabBar.tsx` — memoizes `workbenchItems` with `useMemo`.
  - `src/components/layout/EditorArea.tsx` — compares `availableFormats` and `metadata` fields (`doi`, `title`, `journal`, `year`) by value instead of object reference, and keys `handleActivePaperInfoLoaded` on `activeTab?.id`.

---

## 2. Missing Theme Tokens in `theme.css`

Currently defined in `src/index.css` under `:root` with `TODO(upstream)`:

```css
/* TODO(upstream): move these tokens into @discoveraniket/workbench-ui/theme.css */
--vs-bg-backdrop: #000000;
--vs-fg-reasoning: #a78bfa;
--vs-fg-on-accent: #ffffff;
```

- **`--vs-bg-backdrop`:** Base color for translucent modal/menu scrim backdrops (used with opacity modifiers such as `/40`, `/60`, `/70`).
- **`--vs-fg-reasoning`:** Purple accent for reasoning/search/tag semantic indicators (avoids colliding with `--vs-fg-info` blue).
- **`--vs-fg-on-accent`:** Foreground text color for solid colored buttons (`--vs-accent`, `--vs-bg-danger-hover`, `--vs-fg-success`). Unlike `--vs-fg-active`, this must stay light (`#ffffff`) in both Dark and Light themes.

---

## 3. Light Theme Token Overrides

Currently defined in `src/index.css` under `:root[data-theme="light"]` with `TODO(upstream)`:

```css
/* Light theme overrides (TODO(upstream): move into @discoveraniket/workbench-ui/theme.css) */
:root[data-theme="light"] {
  color-scheme: light;

  /* Core surfaces */
  --vs-bg-workbench: #f3f3f3;
  --vs-bg-surface: #f8f8f8;
  --vs-bg-editor: #ffffff;
  --vs-bg-tabbar: #ececec;

  /* Borders & framing */
  --vs-border-subtle: #e5e5e5;
  --vs-border-menu: #cecece;
  --vs-border-separator: #d4d4d4;

  /* Interactive states & overlays */
  --vs-bg-hover: rgba(0, 0, 0, 0.06);
  --vs-bg-active: rgba(0, 0, 0, 0.12);
  --vs-bg-menu: #f3f3f3;
  --vs-shadow-menu: 0 4px 12px rgba(0, 0, 0, 0.16);
  --vs-shadow-popover: 0 8px 24px rgba(0, 0, 0, 0.2);
  --vs-accent: #005fb8;
  --vs-bg-backdrop: #000000;

  /* Semantic feedback tokens */
  --vs-fg-danger: #c72e2e;
  --vs-bg-danger-hover: #a61e1e;
  --vs-fg-success: #0f766e;
  --vs-fg-warning: #b45309;
  --vs-fg-info: #005fb8;
  --vs-fg-reasoning: #6d28d9;

  /* Typography */
  --vs-fg-primary: #3b3b3b;
  --vs-fg-active: #1f1f1f;
  --vs-fg-muted: #6e6e6e;
}
```
