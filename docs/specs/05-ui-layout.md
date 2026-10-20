# Domain Spec: UI Shell, Theme & Typography

## 1. Overview
The LitSift2 workbench provides a VS Code-inspired dark UI optimized for density, visual cohesion, and long-session reading comfort.

## 2. Shell Geometry & Panels
- **Full-Width Bottom Panel**: Spans edge-to-edge across the screen underneath the top three panels (Left Sidebar, Editor Area, Right Sidebar) and above the Status Bar.
- **Rounded Container Box**: Enclosed in `rounded-lg border border-[#2b2b2b]` with a centered `···` horizontal resize sash.
- **Color Architecture**:
  - `#181818`: Chrome background across Activity Bar, Sidebars, Bottom Panel, and Status Bar.
  - `#1f1f1f`: Document canvas background for active editor tabs, Markdown reader, PDF canvas background, and Settings.
  - `#2b2b2b`: Subtle borders and dividers.

## 3. Global Typography & Non-Destructive Scaling
Managed via `src/utils/typographyManager.ts`:
- **Font Families**: System Native (`system`, default macOS/Windows system stack) and Inter UI (`inter`, loaded webfont).
- **Non-Destructive Scaling**: Scaling uses root font-size (`document.documentElement.style.fontSize`):
  - Compact: `14px`
  - Default: `16px`
  - Comfortable: `18px`
  - Expanded: `20px`
- **Rule**: CSS `zoom` is strictly prohibited to avoid viewport coordinate distortion and sash drag misalignments. All components use `rem`-based font classes.

## 4. Workbench Modular Architecture
To keep source files under the 250-line clean architecture guardrail, the workbench shell is decomposed into focused hooks and presentation containers:
- `useWorkbenchLayout.ts`: Encapsulates panel visibility, mouse drag resizing math, layout keyboard shortcuts (`Ctrl+B`, `Ctrl+J`), and debounced local persistence.
- `useWorkspaceManager.ts`: Encapsulates File System Access API handles, folder scanning, manifest I/O, Dexie database registration, and paper cascade renaming.
- `useEditorTabs.ts`: Encapsulates tab lifecycle, paper deduplication format switching (`MD` vs `PDF`), and workspace session rehydration.
- `WorkbenchTiles.tsx`: Presentation component housing the 3-tile floating layout and resizer sashes.
- `App.tsx`: High-level orchestrator (<120 lines) coordinating the hooks and rendering top-level shell panels.
