# Implementation Plan: Standalone Markdown Context & Immutable Paper Forking

## Goal Description

Unify how LitSift handles Markdown documents from both a **user perspective** and a **code-maintenance perspective** while preserving strict immutability for source PDFs and their generated companion Markdown files:

1. **Auto-stage standalone Markdown files into LLM context** — viewing any standalone `.md` file (or other supported text file) automatically shows its context badge/pill, estimates its tokens, re-stages on tab switches, and hashes its full content to avoid stale cache hits.
2. **Fork-on-edit for immutable PDF-linked Markdown** — source PDFs and their derived companion `.md` files remain read-only. Choosing **Edit Copy** creates a brand-new standalone editable paper in the user area using `<original>_edit_<n>`, with:
   - decoupled identity (`id`, filename, `title`, and `doi` → `sourceDoi`),
   - optional copying of relative image/asset files into a collision-free `<original>_edit_<n>_assets/` folder with rewritten links,
   - destination set to the original PDF's folder (falling back to workspace root with a prompt if not writable or unavailable),
   - a confirmation dialog with a **Don't show again** checkbox (resettable in Settings).
3. **Fix routing & preview gaps** — prevent forked `.md` files saved under `papers/` from being misclassified as read-only paper companions, and extract a shared asset-resolution hook so standalone `.md` previews render copied local images.

> [!NOTE]
> No workspace persistence format migrations are required. Existing `litsift.json`, `markdown/`, `papers/`, and `.litsift/` layouts remain fully backward-compatible.

---

## User Review Required

> [!IMPORTANT]
> **Smart "Don't show again" behavior:** If the user checks *Don't show again*, future forks with **no decisions needed** (writable destination, no relative assets) proceed immediately with a status-bar notification. If a decision **is** required (relative assets detected to copy vs. skip, or fallback to workspace root), the modal still appears showing only that decision.

> [!IMPORTANT]
> **DOI & title decoupling:** Instead of mutating the DOI to an invalid string like `10.1234/abc_edit_1`, the fork **leaves `doi` empty** and records `sourceDoi: "10.1234/abc"` + `derivedFrom: "<original_id_or_fileBase>"`. Its canonical `id`, filename, and `title` all use the `_edit_<n>` pattern (`<original>_edit_<n>.md`, `<original_id>_edit_<n>`, and `<Title> (Edit <n>)`). This guarantees zero collisions with DOI, `fileBase`, `id`, or normalized-title matching in `contextSnapshotService.ts`, `contextAssembler.ts`, and Data Grid provenance—while keeping online metadata checks from querying a bogus DOI.

> [!WARNING]
> **Classification bug in `EditorArea.tsx`:** Today `isPaperDoc` matches `activeTab.path?.startsWith('papers/')`, which would falsely send a forked `papers/foo_edit_1.md` back into the read-only `PaperReaderContainer`. This plan refines `isPaperDoc` so only `.pdf` files, `markdown/*` companions, and manifest-linked companions (not standalone `_edit_<n>.md` forks) open as immutable paper readers.

---

## Open Questions

> [!NOTE]
> Please confirm if you'd like any adjustment to these defaults before execution:
> 1. **Initial view mode after forking:** Open the new `<original>_edit_<n>.md` tab in **`edit`** mode (default) or **`split`** mode (edit + live preview side by side)? [Ans: Edit mode]
> 2. **Fork scope for non-Markdown views:** Should the **Edit Copy** action appear on the paper toolbar/menu whenever a companion `.md` exists (even if currently viewing `pdf`), or only when viewing a Markdown format (`reading` / `source`)? *(Plan assumes: available whenever `hasMarkdown` is true.)* [Ans: PDF is not editable so puting a edit button a misleading intuition. so pdf should not have edit button]

---

## Architecture Overview

```mermaid
flowchart TD
  subgraph Context["Phase 1: Context Engine (Shared)"]
    A[useEditorTabs.ts<br/>setActiveTabSnapshot] -->|emits ACTIVE_TAB_CHANGE_EVENT| B[useContextStaging.ts]
    B --> C[collectAmbientSnapshot<br/>activeTab + activePaper]
    C --> D[computeStagedItems<br/>auto-stages kind:'file' when !activePaper]
    D --> E[assembleTurnContext<br/>full-text content hash]
  end

  subgraph Fork["Phase 2: Immutable Paper Forking"]
    F[PaperReaderContainer<br/>Edit Copy button / menu] --> G[inspectForkContext<br/>assets + writable dir + next n]
    G --> H{Prompt needed?}
    H -->|Yes| I[ForkPaperModal<br/>Don't show again / copy assets / root fallback]
    H -->|No| J[executeMarkdownFork]
    I -->|Confirm| J
    J --> K[markdownForkUtils<br/>_edit_n name, frontmatter, link rewrite]
    J --> L[fileSystemService<br/>create file + optional _assets/ copy]
    L --> M[Open new tab in WorkspaceDocumentEditor]
  end

  subgraph Preview["Phase 3: Shared Asset Preview"]
    N[useWorkspaceAssetUrls.ts] --> O[PaperReaderContainer]
    N --> P[WorkspaceDocumentEditor]
  end
```

---

## Proposed Changes

Ordered by dependency layer: pure utilities and types first, then services, hooks, shell builders, UI components, and tests.

### 1. Context Engine: Auto-Stage Standalone Markdown & Fix Hash

#### [MODIFY] [uiTools.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/agent/tools/uiTools.ts)
- Add `export const ACTIVE_TAB_CHANGE_EVENT = 'litsift-active-tab-changed';`.
- Inside `setActiveTabSnapshot(snapshot)`:
  - Guard against duplicate dispatches if `id`, `filePath`, and `type` are unchanged.
  - Dispatch `new CustomEvent(ACTIVE_TAB_CHANGE_EVENT, { detail: snapshot })` safely when `typeof window !== 'undefined'`.

#### [MODIFY] [contextSnapshotService.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/services/context/contextSnapshotService.ts)
- Add helper `isAutoAttachableTabFile(activeTab)`: returns `true` when `activeTab?.filePath` exists and extension is in `['md', 'txt', 'csv', 'tsv']`.
- Add helper `estimateWorkspaceFileTokens(workspaceDirHandle, relPath): Promise<number>` reusing `readWorkspaceRelativeFile` + `estimateTextTokens`.
- Update `computeStagedItems(...)`:
  - Accept optional `activeFileTokenEstimate = 0`.
  - When `!snapshot.activePaper && isAutoAttachableTabFile(snapshot.activeTab)`, automatically push a `StagedContextItem`:
    ```ts
    const id = `file:${snapshot.activeTab.filePath}`;
    const ov = overrides[id];
    const mode = ov?.mode ?? (ov?.pinned ? 'full' : defaultMode);
    items.push({
      id,
      kind: 'file',
      label: snapshot.activeTab.title,
      mode,
      source: ov?.pinned ? 'pinned' : 'auto',
      excluded: Boolean(ov?.excluded),
      filePath: snapshot.activeTab.filePath,
      estimatedTokens: mode === 'full' ? activeFileTokenEstimate : 0,
    });
    ```
  - Existing `seenIds` deduplication ensures a manually pinned copy of the same file never duplicates.

#### [MODIFY] [useContextStaging.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/hooks/useContextStaging.ts)
- Subscribe to `ACTIVE_TAB_CHANGE_EVENT` alongside `GRID_STATE_CHANGE_EVENT` and `'litsift-workspace-file-changed'`.
- When `!nextSnapshot.activePaper && nextSnapshot.activeTab?.filePath` and `isFileFull`, compute `fileTokenEstimate` via `estimateWorkspaceFileTokens` (otherwise reset to `0`).
- Pass `fileTokenEstimate` to `computeStagedItems(...)` in both state derivation and `buildContextForTurn`.
- When `addManualItem` is called, treat an auto-staged active file ID identically to `activePaperId` so it promotes the existing item instead of adding a duplicate.

#### [MODIFY] [contextAssembler.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/services/context/contextAssembler.ts)
- Fix the truncated content hash for `kind: 'file'` (currently hashing only `fileText.length` + first 128 chars):
  ```ts
  const contentHash = simpleHash(`file:${item.filePath}:${fileText}`);
  ```
- Keep all existing token-budget guards, `priorAttachmentRecords` dedup, and `contextPills` generation intact.

---

### 2. Pure Fork Utilities (Zero I/O, Zero React)

#### [NEW] [markdownForkUtils.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/utils/markdownForkUtils.ts)
Clean, deterministic, unit-testable functions following repo style:
- `extractForkOriginBase(fileBase: string): string` — strips a trailing `_edit_<n>` suffix if forking an already-forked base, or preserves exact base name for first fork.
- `computeNextEditIndex(originBase: string, existingNames: Iterable<string>): number` — parses all matching `^<originBase>_edit_(\d+)(?:\.[^.]+)?$` (case-insensitive) and returns `max(n) + 1` (starting at `1`). Handles gaps safely (e.g., `_edit_1` and `_edit_3` → `4`).
- `buildForkNaming(originBase: string, index: number)`:
  - `fileBase`: `${originBase}_edit_${index}`
  - `fileName`: `${originBase}_edit_${index}.md`
  - `assetsDirName`: `${originBase}_edit_${index}_assets`
- `extractRelativeAssetLinks(markdown: string): string[]` — extracts unique Markdown image targets `![...](target)` (and HTML `<img src="...">`) that are local/relative (excludes `http://`, `https://`, `data:`, `blob:`, `#`, and query/hash fragments cleaned). Normalizes leading `./` and backslashes.
- `rewriteRelativeAssetLinks(markdown: string, linkMap: Record<string, string>): string` — replaces matched image targets in-place without touching non-image prose or external URLs.
- `transformMarkdownForFork(rawMarkdown: string, options: { forkId: string; editIndex: number; originBase: string; originId?: string; linkMap?: Record<string, string> }): string`:
  - Parses existing YAML frontmatter block if present (preserving untouched fields such as `authors`, `journal`, `year`).
  - Sets `id: <forkId>`.
  - Moves `doi` → `sourceDoi` and removes `doi` (and `pmid`/`pmcid` → `sourcePmid`/`sourcePmcid` if present) so the fork never impersonates the original paper's publisher identifiers.
  - Adds `derivedFrom: <originId || originBase>` and `isUserEditedFork: true`.
  - Updates `title` (if present) by appending ` (Edit <n>)`, avoiding duplicate `(Edit k)` suffixes.
  - Creates a minimal frontmatter block if the original Markdown had none.
  - Applies `linkMap` via `rewriteRelativeAssetLinks` when assets were copied.

---

### 3. Fork Orchestration Service & Preferences

#### [NEW] [markdownForkService.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/services/markdownForkService.ts)
Single-responsibility async orchestration over the File System Access API:
- `prepareMarkdownFork(params)` → returns `ForkPreparation`:
  - `originBase`, `originalPdfDir` (directory containing the PDF, or `''` for root),
  - `targetDir` (same dir as original PDF if writable and exists, else `''`),
  - `usedRootFallback: boolean` + `fallbackReason?: string`,
  - `suggestedFileBase`, `suggestedFileName`, `suggestedAssetsDirName`, `editIndex` (computed by scanning **both** target directory entries **and** manifest paper IDs),
  - `relativeAssets: string[]` (via `extractRelativeAssetLinks`),
  - `rawMarkdown: string`.
- `resolveDirectoryForFork(workspaceDirHandle, pdfPath)`:
  - Checks whether the original PDF's parent directory exists and passes `verifyHandlePermission(..., true, false)` / handle check.
  - Rejects hidden/app-managed directories (e.g., `.litsift/...`, `markdown/...`) so user forks never land in an internal folder; falls back to workspace root `''` with `usedRootFallback: true` and a human-readable `fallbackReason`.
- `executeMarkdownFork(params)`:
  - Re-validates next available `editIndex` just before writing (prevents race conditions if a file was created while the modal was open).
  - If `copyAssets === true` and `relativeAssets.length > 0`:
    - Reads each asset via `readWorkspaceRelativeFile` (checking exact relative path, then relative to source `.md` directory, then `.litsift/assets/<originBase>/`).
    - Copies bytes via `writeBinaryWorkspaceFile` into `<targetDir>/<forkAssetsDirName>/<sanitizedUniqueName>`.
    - Records `linkMap[originalSrc] = '<forkAssetsDirName>/<sanitizedUniqueName>'` (relative to the new `.md` file so it stays portable!).
    - Collects any missing/unreadable asset paths into `missingAssets: string[]` to surface via status bar.
  - Transforms Markdown via `transformMarkdownForFork(...)`.
  - Writes the new file via `createWorkspaceFile(workspaceDirHandle, targetRelPath, transformedMd, { createIfMissing: true, source: 'user' })`.
  - Returns `{ relativePath, fileName, handle, content, copiedAssetCount, missingAssets, usedRootFallback }`.

> [!NOTE]
> **Asset path collision safety:** Each fork gets its own `<original>_edit_<n>_assets/` folder and deduplicates basenames inside it if two source links share the same filename. Forks never overwrite each other's assets.

#### [MODIFY] [sessionManager.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/utils/sessionManager.ts)
- Add `SKIP_FORK_CONFIRM_KEY = 'litsift_skip_fork_confirm'` with:
  - `loadSkipForkConfirm(): boolean`
  - `saveSkipForkConfirm(value: boolean): void`
  - Mirroring the exact `loadShowWelcomeOnStartup` / `saveShowWelcomeOnStartup` pattern already in `sessionManager.ts`.

#### [MODIFY] [SettingsPage.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/settings/SettingsPage.tsx)
- Reset `saveSkipForkConfirm(false)` inside `handleResetDefaults` so users can restore the fork confirmation dialog with **Reset Defaults**.

---

### 4. Shared Asset URL Resolver Hook (Eliminates Duplication)

#### [NEW] [useWorkspaceAssetUrls.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/hooks/useWorkspaceAssetUrls.ts)
- Extract the Blob Object URL loader currently inline in [PaperReaderContainer.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/reader/PaperReaderContainer.tsx#L258-L311).
- Accepts `{ workspaceDirHandle, markdown, baseDir?: string }`:
  - Extracts all relative image links (`extractRelativeAssetLinks`).
  - Resolves each path directly (e.g., `.litsift/assets/...`) or relative to `baseDir` (e.g., `papers/<fork>_edit_1_assets/fig1.png`).
  - Properly revokes all created Blob URLs on unmount/change.
  - Exposes `resolveImageUrl(src: string): string | undefined` (handling `./` normalization).

#### [MODIFY] [PaperReaderContainer.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/reader/PaperReaderContainer.tsx)
- Replace inline `assetUrlMap` `useEffect` with `useWorkspaceAssetUrls`.
- Wire `Edit Copy` action (listening to `'litsift-fork-paper-md'` or direct callback prop).
- Run `prepareMarkdownFork`:
  - If `!loadSkipForkConfirm() || prep.relativeAssets.length > 0 || prep.usedRootFallback`, open `<ForkPaperModal />`.
  - Otherwise execute immediately and call `onOpenForkedFile`.

#### [MODIFY] [WorkspaceDocumentEditor.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/editor/WorkspaceDocumentEditor.tsx)
- Use `useWorkspaceAssetUrls` with `baseDir` derived from `filePath`.
- Pass `resolveImageUrl` to `<MarkdownAndLatexRenderer content={content} resolveImageUrl={resolveImageUrl} />` so forked standalone `.md` files with copied `<original>_edit_<n>_assets/` render images properly in Preview and Split modes.

---

### 5. Shell Builders, Modal UI, and Routing Fixes

#### [NEW] [ForkPaperModal.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/reader/ForkPaperModal.tsx)
Styled with `--vs-*` theme tokens, matching [DeletePaperModal.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/reader/DeletePaperModal.tsx) structure:
- Shows target filename (`<original>_edit_<n>.md`) and destination folder.
- Clearly explains that the original PDF and its linked companion remain read-only, and the new file is a standalone editable paper (including in Data Grid).
- If `usedRootFallback`: displays an inline warning banner explaining why it will save to workspace root instead of the original folder.
- If `relativeAssets.length > 0`: radio choice between:
  - **Copy related files (`N`)** into `<original>_edit_<n>_assets/` and update links *(default)*,
  - **Copy Markdown file only** (relative image links may not render in the copy).
- **Don't show this notice again** checkbox (shown when the notice hasn't already been dismissed).
- Accessible keyboard handling (`Escape` to cancel, loading spinner while copying, error display on failure).

#### [MODIFY] [badges.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/shell/badges.ts)
- Add pure builder `buildForkPaperAction({ disabled, onFork }): ShellHeaderAction` with `id: 'paper-fork-edit'`, label `'Edit Copy'`, tooltip `'Create an editable standalone Markdown copy in your workspace'`, icon `'pencil'`.

#### [MODIFY] [menus.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/shell/menus.ts)
- Add optional `onForkPaper?: () => void` to `BuildEditorMenuOptions`.
- In `isPaperDoc` menu section, add an `'Edit Copy (Standalone)…'` menu item wired to `onForkPaper`.

#### [MODIFY] [EditorArea.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/components/layout/EditorArea.tsx)
- Add optional `onOpenForkedFile?: (result: { path: string; name: string; content: string; handle: FileSystemFileHandle }) => void` prop.
- **Fix `isPaperDoc` heuristic** so forked standalone `.md` files saved in `papers/` open in `WorkspaceDocumentEditor` instead of `PaperReaderContainer`:
  ```ts
  const isForkedMarkdown = Boolean(
    activeTab &&
      activeTab.title.toLowerCase().endsWith('.md') &&
      /_edit_\d+\.md$/i.test(activeTab.title),
  );
  const isPaperDoc = Boolean(
    activeTab &&
      !isForkedMarkdown &&
      (activeTab.title.toLowerCase().endsWith('.pdf') ||
        activeTab.path?.startsWith('markdown/') ||
        (activeTab.path?.startsWith('papers/') &&
          activeTab.title.toLowerCase().endsWith('.pdf')) ||
        Boolean(paperInfoMap[activeTab.id]?.availableFormats.hasPdf)),
  );
  ```
- Render `buildForkPaperAction` button in `editorTabActions` when `isPaperDoc && availableFormats?.hasMarkdown`.
- Pass `onForkPaper` to `buildEditorMenuEntries`.

#### [MODIFY] [App.tsx](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/App.tsx) & [useEditorTabs.ts](file:///home/aniket/Code/Github/asma-workspace/LitSift_v2/src/hooks/useEditorTabs.ts)
- Add `handleOpenCreatedFile({ path, name, content, handle })` on `useEditorTabs` to add & activate the new tab without running `findExistingPaperTab` dedup (or relying on the unique `_edit_<n>` base).
- Pass `onOpenForkedFile={tabs.handleOpenCreatedFile}` from `App.tsx` into `EditorArea.tsx`.
- In `EditorArea.tsx`, set the initial `docViewModeMap[path] = 'edit'` (or `'split'`, pending Open Question #1) when opening a forked file.

---

## Verification Plan

### Automated Tests

1. **New unit tests: `tests/markdownForkUtils.test.ts`**
   - `computeNextEditIndex`: starts at `1`, skips gaps (`_edit_1`, `_edit_3` → `4`), case-insensitive, ignores unrelated filenames.
   - `extractForkOriginBase`: preserves base name and strips existing `_edit_<n>` cleanly when re-forking.
   - `transformMarkdownForFork`:
     - Moves `doi` → `sourceDoi`, removes `doi`, `pmid`, `pmcid`.
     - Sets `id` to `<id>_edit_<n>`, `derivedFrom`, `isUserEditedFork: true`, appends `(Edit <n>)` to `title`.
     - Handles Markdown with no frontmatter.
     - Preserves unrelated YAML fields (`authors`, `journal`, `year`).
   - `extractRelativeAssetLinks` & `rewriteRelativeAssetLinks`: ignores `http(s)://`, `data:`, `blob:`, `#`, normalizes `./`, rewrites local paths accurately without touching non-image text.

2. **Extend unit tests: `tests/contextAndProviders.test.ts`**
   - `computeStagedItems` auto-stages `snapshot.activeTab` as `kind: 'file'` when `activePaper` is `null` and tab is `.md`/`.txt`.
   - Does **not** auto-stage non-file tabs (`welcome`, `settings`, `data-grid`).
   - Does **not** double-stage when `activePaper` is present or when the same file is manually pinned.
   - Verifies full-content hashing detects mid-file edits of identical length in `assembleTurnContext`.

3. **Run full project checks (per `AGENTS.md`):**
   ```bash
   npm test -- tests/markdownForkUtils.test.ts
   npm test -- tests/contextAndProviders.test.ts
   npm run format:check
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

### Manual Verification

1. **Standalone Markdown LLM context & badge:**
   - Open a standalone `.md` file (e.g., `notes.md` in workspace root) and verify its context badge/pill appears in the chat bar with token estimate.
   - Switch between two standalone `.md` files (`notes1.md` → `notes2.md`) and confirm the badge updates immediately.
   - Edit the middle of `notes1.md` without changing length, save, and ask chat about the edited line — verify it sends fresh content instead of hitting `cached`.
   - Open a PDF-linked paper `.md` and confirm only the `paper` badge shows (no duplicate `file` badge).
2. **Forking an immutable PDF-linked `.md` file:**
   - Open a paper that has both PDF and companion `.md` (with relative images under `.litsift/assets/`).
   - Click **Edit Copy** → verify the modal appears showing `<original>_edit_1.md`, destination folder (same as PDF), **Copy related files** option, and **Don't show again** checkbox.
   - Fork with **Copy related files** → verify `<original>_edit_1.md` and `<original>_edit_1_assets/` are created in the PDF's folder, original PDF/companion are untouched, the fork opens in `WorkspaceDocumentEditor`, images render in Preview/Split, and frontmatter has `sourceDoi` (no `doi`).
   - Fork the same paper a second time → verify `<original>_edit_2.md` and `<original>_edit_2_assets/` are created without overwriting `_edit_1`.
   - Check the Data Grid and chat context when viewing `<original>_edit_1.md` → verify it does **not** inherit the original PDF's grid rows or DOI link, and appears as its own `file` badge in chat.
   - Delete the original PDF's folder or test a non-writable path (e.g., `.litsift/` / `markdown/`) → verify root-fallback prompt appears and saves to workspace root on confirm.
   - Check **Don't show again**, fork a paper with no assets → verify it forks directly without modal. Click **Reset Defaults** in Settings → verify modal returns.
