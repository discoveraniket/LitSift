# User Guide

Task-oriented reference for using LitSift.

## Core Workflow

1. **Open a workspace:** Click **Open Workspace** (or **Open Folder**) in a Chromium-based browser to mount a local folder via the File System Access API.
2. **Discover & import papers:** Use **Paper Search (Open Access)** (Europe PMC search, DOI/PMID/PMCID lookup) or import local PDF/Markdown/MinerU `.zip` files.
3. **Triage papers:** Move papers individually or in batches across `pending`, `done`, `review`, and `deleted` statuses. Use `Ctrl+Z` / `Ctrl+Y` to undo/redo (up to `50` steps).
4. **Read & fork Markdown:** View papers in PDF, Markdown, or **Split View (PDF & MD)**. Editing PDF-linked companion Markdown creates an immutable-safe standalone fork (`<originBase>_edit_<n>.md` with optional `_assets/` copy) so extracted originals stay untouched.
5. **Extract & verify evidence:** Configure grid columns and optional row-key columns, run extraction into the data grid, inspect provenance anchors back to the source passage, and edit cells directly. Grid history supports up to `50` undo/redo transactions.
6. **Chat & agent tools:** Attach workspace context, choose a model preset, inspect live thinking segments and tool call/result badges in the timeline, and cancel anytime with the stop control.
7. **Settings & providers:** Configure hosted keys (Gemini, OpenRouter, NVIDIA NIM) or local servers (Ollama, LM Studio), **Thinking Effort**, **Dedicated Extraction**, **Meta-Tooling**, and **Dark / Light / System** theme.

## Verified Keyboard Shortcuts

Derived from `src/hooks/useWorkbenchLayout.ts`, `src/utils/workspaceShortcuts.ts`, `src/shell/navigation.ts`, and `src/shell/menus.ts`:

| Shortcut | Action |
| --- | --- |
| `Ctrl+B` / `Cmd+B` | Toggle Primary Side Bar |
| `Ctrl+J` / `Cmd+J` | Toggle Bottom Panel |
| `Ctrl+Alt+B` | Toggle Secondary Side Bar |
| `Ctrl+Alt+M` | Maximize / Restore Secondary Side Bar |
| `Ctrl+R` (`⌃R` on macOS) | Open Recent Workspace |
| `Ctrl+Shift+E` | Explorer (Activity Bar label) |
| `Alt+LeftArrow` / `Alt+RightArrow` | Go Back / Go Forward |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo (Triage & Grid contexts) |
| `F2` / `Del` | Rename / Delete (Explorer & Grid contexts) |
| `Ctrl+X` / `Ctrl+C` / `Ctrl+V` | Cut / Copy / Paste (context menus) |
| `D` / `R` / `P` | Triage status shortcuts (context menu labels: `done` / `review` / `pending`) |

## Platform Constraints

- Local workspace folders require a Chromium-based browser supporting `showDirectoryPicker`.
- **Reveal in Explorer** works only under local Vite `dev`/`preview` servers, not on static hosted builds.
- NVIDIA NIM requires Vite's `/api/nvidia` proxy during local dev/preview (static hosting needs an external proxy).
