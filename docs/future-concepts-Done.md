# Future Feature Concepts & Discussion Points

This document captures upcoming feature concepts for LitSift2. These points are refined at a high level and ready for detailed, one-by-one discussion and prioritization.

---

## 1. Universal / Inclusive Undo & Redo (`Ctrl+Z` / `Ctrl+Y`)
* **Core Need**: Users currently have no unified way to revert mistakes or step backward across workbench operations.
* **Refined Concept**:
  - Implement a centralized Command/History manager (`undoStack`, `redoStack`) with standard shortcuts (`Ctrl+Z` / `Cmd+Z` and `Ctrl+Y` / `Cmd+Shift+Z`).
  - **Scope for Discussion**:
    - Table mutations: Cell edits, row additions, row deletions, column renaming/reordering.
    - Workspace operations: Does undo apply to disk changes (renaming files), or strictly in-memory/database tabular edits?
    - Granularity: Single keystrokes vs. blur/commit boundaries.

---

## 2. Workspace Paper Deletion & Cascade Cleanup
* **Core Need**: Papers can be added, imported, or downloaded into the workspace, but there is currently no way to remove or delete them.
* **Refined Concept**:
  - Add contextual actions ("Delete Paper..." / "Remove from Workspace") in the Left Explorer tree and Editor tab menu.
  - **Scope for Discussion**:
    - **Soft vs. Hard Deletion**: "Remove from index/table only" vs. "Move to system trash / delete permanently from disk".
    - **Cascade Cleanup**: Automatically removing associated companion files (`markdown/{title}.md`, `.litsift/data/{id}.json`, `.litsift/llm/{id}.llm.txt`) and cleaning up related rows in the extraction grid.
    - Active tab handling: Automatically closing any open tabs associated with the deleted paper.

---

## 3. Advanced Grid Structural Operations (Selection, Row Split, Column Merge)
* **Core Need**: In literature reviews and meta-analyses, data rarely fits clean 1:1 row-to-paper structures (e.g., one paper containing multiple experiments or trial groups).
* **Refined Concept**:
  - **Granular Selection**: Multi-row selection (checkboxes, Shift+Click, range selection) and multi-column selection.
  - **Row Splitting**: Ability to split a single paper's row into child/sub-rows (e.g. Study 1A, Study 1B) while retaining shared paper metadata (DOI, title, year).
  - **Column Merging**: Ability to select 2 or more columns and merge them into a single column with user-defined separators or formatting (e.g., merging "Dosage" and "Frequency", or consolidating overlapping extraction fields).

---

## 4. Agent Mutation Highlighting & Visual Diffs
* **Core Need**: When the AI agent inserts rows, updates cells, or creates new columns via tools, the changes appear instantly without visual cues, leaving the user unsure of what was modified.
* **Refined Concept**:
  - **Transient Visual Highlights**: Subtle pulse animation, colored borders, or background glow (e.g., soft green/cyan) on newly inserted rows, added columns, or modified cells.
  - **Change Metadata**: Tooltips or badges on modified cells indicating "Updated by Agent" along with the timestamp or reasoning snippet.
  - **Review / Dismiss Flow**: A lightweight "Dismiss highlights" or "Review Changes" banner in the bottom panel header.

---

## 5. Document Provenance Highlighting & Bi-directional Navigation
* **Core Need**: Researchers need to verify extracted data against the original paper text quickly without manual search.
* **Refined Concept**:
  - **Cell-to-Document Jump**: Clicking an extraction cell (or a dedicated quote/citation icon) opens or focuses the paper reader and smoothly scrolls to the exact section/page.
  - **In-Document Highlighting**: Visually highlight the source sentence, keyword, or paragraph in the Markdown reader and the continuous PDF text layer.
  - **Provenance Model**: Storing grounding metadata (quote snippet, section heading, or page number) alongside the cell value during agent or manual extraction.

---

## 6. Human-Agent Collaborative Artifacts & In-App File/Folder Management
* **Core Need**: Researchers need to create, organize, and edit project documents (synthesis reports, screening criteria, protocols, notes) directly in the UI, and collaborate with the AI agent to co-author them without switching to OS file explorers or external editors.
* **Refined Concept**:
  - **Minimalist Explorer Context Actions**:
    - Right-click context menu on Explorer folder tree with "New File", "New Folder", "Rename", and "Delete".
    - Avoids visual clutter in the sidebar header bar.
    - Default file extension: `.txt` (unless explicitly specified, e.g. `synthesis.md`).
  - **Document Editor Canvas**:
    - Replaces static read-only code display with an authentic, dark in-app editor.
    - Single toggle button in tab action bar to switch between **Live Edit** and **Rendered Preview**.
    - **Split View** option tucked cleanly inside the right `...` (More Actions) menu to prevent header clutter.
    - Auto-save + <kbd>Ctrl+S</kbd> to disk via File System Access API with dirty indicator (`●`).
  - **Human-Agent Co-Authoring & Tooling**:
    - Dedicated agent tools: `workspace_create_file`, `workspace_write_file`, `workspace_append_file`, `workspace_create_folder`, `workspace_delete_file`.
    - Live synchronization: when the agent creates or edits a file, the editor tab and Explorer tree update immediately.
    - Fluid co-authoring loop: human writes draft $\to$ agent refines or appends literature findings $\to$ human reviews and continues editing.