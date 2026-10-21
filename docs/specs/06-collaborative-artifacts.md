# Domain Spec: Collaborative Artifacts & In-App File Management

## 1. Overview
Researchers and AI agents co-author project documents (synthesis reports, screening criteria, experiment protocols, literature summaries) directly within the LitSift2 workbench. Users can create, organize, and edit files and folders locally without switching to an OS explorer or external editor.

## 2. Core Architecture
- `src/services/fileSystemService.ts`: File System Access API operations for creating files, creating folders, writing content, deleting items, and renaming entries.
- `src/components/layout/PrimarySideBar.tsx`: Minimalist Explorer tree with right-click context menu (`New File`, `New Folder`, `Rename`, `Delete`) to prevent header clutter.
- `src/components/editor/WorkspaceDocumentEditor.tsx`: Dedicated document editing canvas for workspace text/markdown files:
  - Single button in tab action bar to toggle between **Live Edit** and **Rendered Preview**.
  - **Split View** option tucked cleanly inside the right `...` (More Actions) popup menu.
  - Auto-save with debouncing + <kbd>Ctrl+S</kbd> / <kbd>Cmd+S</kbd> direct disk sync.
  - Dirty buffer tracking with `●` indicator on the tab header.
- `src/agent/tools/workspaceTools.ts`: Suite of programmatic tools enabling the agent to create files/folders and append/overwrite content with real-time UI synchronization.

## 3. Invariants & Rules
1. **Minimal UI Clutter**: Explorer header retains only workspace title, rename, and refresh. New File and New Folder actions live exclusively in the right-click context menu.
2. **Default Extension**: When creating a new file without an extension, human user creation defaults to `.txt`, while AI agent creation defaults to `.md` (structured markdown). If the user or agent specifies an explicit extension (e.g., `synthesis.md`, `criteria.json`, `data.csv`), honor the explicit extension.
3. **Safe File Handling**: Agent and user cannot delete root workspace directories or the hidden `.litsift/` internal directory through general file tools. Academic paper deletion continues to follow the cascade deletion modal.
4. **Non-Destructive Co-Authoring**: The agent can read existing user notes and append findings or write new synthesis files without overwriting unrelated user files.
5. **Real-time Event Synchronization**: Whenever a file or folder is created or modified by user or agent, dispatches `litsift-workspace-file-changed` to automatically refresh the Explorer tree and update any open editor tabs.

## 4. Agent Tool Catalog
1. `workspace_create_file`: Creates a new file at `path` with `initialContent` (defaults to `.md` for agent creation if no extension).
2. `workspace_write_file`: Overwrites or replaces content of an existing file.
3. `workspace_append_file`: Appends content or new sections to an existing file.
4. `workspace_create_folder`: Creates a new subfolder in the workspace.
5. `workspace_delete_file`: Removes a draft or scratch file from disk (with safeguards).
