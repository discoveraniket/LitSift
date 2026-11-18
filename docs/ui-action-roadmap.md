# LitSift2 Actionable UI Roadmap: Interactive Controls & Workflows

> **Document Status**: Living multi-phase implementation roadmap.  
> **Scope**: Detailed functional specifications, design options, user flows, and phase breakdown for the retained interactive buttons and controls in LitSift2.

---

## Roadmap Overview

During the placeholder cleanup audit, 8 high-impact UI elements were identified to be retained and transformed into full-fledged interactive features. This roadmap breaks them into concrete, phased implementations for collaborative discussion.

```mermaid
flowchart TD
    subgraph Phase A ["Phase A: Shell & Navigation"]
        M1["1. Application Hamburger Menu"]
        M2["2. Command Center & Quick Open (Ctrl+P)"]
        M3["3. Tab & Reader Navigation History (<- ->)"]
    end

    subgraph Phase B ["Phase B: Agent & Context Co-Authoring"]
        M4["4. 'Add Context' (+) Prompt Attachment"]
        M5["5. Prompt Sampling Parameters Slider"]
        M6["6. Code Block '@ Reference' into Prompt"]
    end

    subgraph Phase C ["Phase C: Workspace & Provider Health"]
        M7["7. Provider Accounts & Quota Popover"]
        M8["8. Interactive Status Bar Quick-Switchers"]
        M9["9. Empty-State Workspace Launch Menu (...)"]
    end
```

---

## 1. Application Hamburger Menu Button

- **Location**: Top-left corner of `ActivityBar.tsx` (`<Menu />` icon).
- **Current State**: Visual button with hover state, awaiting dropdown menu wiring.

### Functional Specification & Menu Structure
Clicking the hamburger icon opens a floating, accessible VS Code-style dropdown menu:

```
[ LitSift Application Menu ]
├── File
│   ├── Open Workspace Folder...      (Ctrl+O)
│   ├── New Document / Note...        (Ctrl+N)
│   ├── New Data Grid Matrix...
│   ├── Close Workspace
│   └── Reveal in File Explorer       (Shift+Alt+R)
├── Edit
│   ├── Undo Grid Action              (Ctrl+Z)
│   ├── Redo Grid Action              (Ctrl+Y)
│   └── Clear Active Grid Matrix
├── View
│   ├── Toggle Primary Sidebar        (Ctrl+B)
│   ├── Toggle Bottom Panel           (Ctrl+J)
│   ├── Toggle AI Assistant Panel     (Ctrl+Alt+B)
│   ├── Reset Layout Dimensions
│   └── Toggle Fullscreen             (F11)
├── Tools
│   ├── Launch PyMuPDF4LLM Helper     (litsift://start-helper)
│   ├── Stop Companion Helper
│   └── Re-index Workspace DOI Cache
└── Help
    ├── Keyboard Shortcuts Reference  (Ctrl+/)
    ├── Open Documentation (docs/)
    └── About LitSift2
```

### Technical Design
- **Component**: `src/components/layout/AppMenuDropdown.tsx` rendered via React portal or absolute positioning beneath the button.
- **Dismissal**: Closes on click-outside, `Escape` key, or menu item selection.
- **Keyboard Navigation**: Up/Down arrows to traverse items, Enter to trigger, Right arrow to open submenus.

---

## 2. Command Center & Quick Open Pill (`Workspace (Ctrl+P)`)

- **Location**: Center of `TitleBar.tsx` (`{folderName} (Ctrl+P)`).
- **Current State**: Styled as an interactive center pill, awaiting Quick Open modal implementation.

### Functional Specification
Pressing `Ctrl+P` / `Cmd+P` or clicking the center pill opens an instant search modal floating at the top of the window:

1. **File Mode (Default: `Ctrl+P`)**:
   - Searches all workspace files: PDF papers, companion markdown files, CSV/TSV tables, and notes.
   - Shows file type icon, relative path, and match highlighting.
   - Pressing `Enter` opens the item in a new tab (or focuses if already open).
2. **Command Mode (Triggered with `>` prefix or `Ctrl+Shift+P`)**:
   - Palette of common workbench actions (e.g. `> Toggle Dark Theme`, `> Export BibTeX`, `> Switch Model`, `> Open Data Grid`).

### Technical Design
- **Component**: `src/components/layout/QuickOpenModal.tsx`.
- **Search Engine**: Lightweight in-memory fuzzy search (`fuzzysort` or custom scoring algorithm) against `workspaceFolder.files`.
- **State**: Global keyboard listener in `App.tsx` or `useWorkbenchLayout.ts`.

---

## 3. Navigation History (`ArrowLeft` & `ArrowRight` Back / Forward)

- **Location**: Adjacent to the search box in `TitleBar.tsx`.
- **Current State**: Rendered as disabled buttons with tooltips `Alt+LeftArrow` and `Alt+RightArrow`.

### Functional Specification
Enables browser-like / IDE-like navigation across workspace documents:
- Every time the user switches tabs, opens a paper from search, or navigates via a provenance link, the event is pushed onto an in-memory history stack.
- **Back Button (`←`)**: Jumps to the previously active tab / paper. Enabled only when history stack has entries before current pointer.
- **Forward Button (`→`)**: Steps forward through the history stack after navigating backward.
- **Keyboard Shortcuts**: `Alt+LeftArrow` (Back), `Alt+RightArrow` (Forward).

### Technical Design
- **Hook**: `src/hooks/useNavigationHistory.ts`.
- **State**: `history: string[]` (tab IDs or file paths), `currentIndex: number`.
- **Integration**: Wired into `useEditorTabs.ts` whenever `setActiveTabId` is called by user action.

---

## 4. Chat Assistant: "Add Context" (`+`) Prompt Attachment

- **Location**: Bottom-left of `ChatPromptInput.tsx` (adjacent to model selector).
- **Current State**: `<button title="Add Context">` awaiting attachment popover.

### Functional Specification
Clicking `+` opens an attachment popover allowing researchers to explicitly ground the LLM's next turn with selected context:

```
[ Attach Context to Agent ]
├── 📄 Active Paper (Full Text / Abstract)
│    └── "Smith et al. 2024 - Machine Learning in Oncology"
├── 📊 Data Grid Matrix
│    ├── Entire Active Table (all columns & rows)
│    └── Selected Rows only (e.g. 3 highlighted rows)
├── 📝 Workspace File...
│    └── Browse and pick notes.md, protocol.txt, etc.
└── 💬 Verbatim Selection / Quote
     └── Text currently selected in Reader
```

### Visual Output
Selected items appear as compact dismissible pills directly above or inside the textarea:
`[@paper: smith2024.pdf ✕]` `[@selection: 3 rows ✕]`

### Technical Design
- **Component**: `src/components/chat/ContextPickerPopover.tsx`.
- **Payload**: Extended `ChatPromptInputProps` to pass `contextPills: ContextPill[]` and `onAddContextPill`.
- **Agent Integration**: Agent prompt composer (`agentLoop.ts`) formats attached pills into the system turn.

---

## 5. Chat Assistant: "Configure Parameters" (`SlidersHorizontal`)

- **Location**: Bottom-left toolbar in `ChatPromptInput.tsx` (next to Thinking Effort popover).
- **Current State**: `<button title="Configure Parameters">` awaiting sampling popover.

### Functional Specification
A lightweight popover to adjust LLM hyperparameters per conversational turn:

1. **Temperature Slider**:
   - `0.0 – 0.2` (Strict & Deterministic: Recommended for extraction & tabular synthesis).
   - `0.5` (Balanced: Default).
   - `0.8 – 1.0` (Exploratory: Brainstorming hypotheses & literature gaps).
2. **System Persona Selector**:
   - `Literature Screener`: Evaluates against inclusion/exclusion criteria.
   - `Data Extraction Specialist`: Focuses on precise parameters, cohorts, and values.
   - `Methodology Critic`: Evaluates risk of bias, sample size, and statistical power.
   - `General Assistant`: Standard research partner.
3. **Max Output Tokens**: Selectable caps (`2k`, `4k`, `8k`, `16k`).

### Technical Design
- **Component**: `src/components/chat/PromptParametersPopover.tsx`.
- **Persistence**: Saved per session in IndexedDB (`db.ts`) or session storage.
- **Provider Passthrough**: Injected into `geminiService.ts` and `openAiCompatibleService.ts` request bodies.

---

## 6. Code Block Action: "Reference in Context" (`@`)

- **Location**: Top-right utility bar of generated code blocks in `CodeBlockView.tsx`.
- **Current State**: Clearly styled with high-contrast badge (`text-[#38bdf8] bg-[#222222]`), awaiting click action.

### Functional Specification
Clicking `@ Reference` on any code block or structured output from the agent:
1. Formats the code snippet into a quoted context block:
   ```markdown
   > Regarding the following snippet:
   > ```python
   > model = LitSiftExtractor()
   > ```
   ```
2. Injects this text into the active chat prompt textarea (`ChatPromptInput`).
3. Focuses the textarea and places the cursor at the end, allowing the researcher to immediately ask questions about the code/output (e.g., *"How do I adapt this for multi-class classification?"*).

### Technical Design
- **Event**: Dispatch `litsift-inject-prompt-context` with `{ text, label }`.
- **Handler**: `ChatContainer.tsx` listens and appends snippet to `inputPrompt`.

---

## 7. Accounts & Inference Provider Health Button (`User` icon)

- **Location**: Bottom-left of `ActivityBar.tsx` (above Settings).
- **Current State**: `<button title="Accounts">` awaiting provider connections popover.

### Functional Specification
Clicking the Accounts icon displays a compact connection status card:

1. **Google Gemini**:
   - API Key: Configured (from `.env` or custom).
   - Model Tier: Frontier Cloud.
   - Quota Check / Ping status.
2. **NVIDIA NIM / Nemotron**:
   - API Key & Endpoint status.
3. **Local Ollama / LM Studio**:
   - Host: `http://localhost:11434/v1`.
   - Status: Connected / Offline (with auto-ping).
   - Installed local models count.
4. **Quick Action**: "Open API Key & Model Settings" button (directly navigates to Settings tab).

### Technical Design
- **Component**: `src/components/settings/ProviderAccountsPopover.tsx`.
- **Reusability**: Uses existing `modelConfigService.ts` health checks.

---

## 8. Status Bar Interactive Quick-Switchers

- **Location**: Bottom 22px bar (`StatusBar.tsx`).
- **Current State**: Displays live workspace, target matrix, helper status, and model.
- **Enhancement**: Make each segment a 1-click switcher popover:

1. **Extraction Target (`🎯 target.csv`)**:
   - Clicking opens a popover listing all workspace `.csv`/`.tsv` tables.
   - 1-click to switch active target matrix without opening the Data Grid sidebar.
2. **Helper Status (`⚡ Helper Online / Standby`)**:
   - Clicking opens companion helper diagnostics drawer:
     - Endpoint: `http://127.0.0.1:8765`.
     - PyMuPDF4LLM version, active worker threads, memory usage.
     - 1-click Restart / Launch button (`litsift://start-helper`).
3. **Active Model Badge (`gemini-3.1-flash-lite`)**:
   - Clicking directly opens `ModelSelectorPopover` from the bottom right.

---

## 9. Primary Sidebar Empty State More Button (`···`)

- **Location**: Header of `PrimarySideBar.tsx` when no workspace folder is loaded.
- **Current State**: Visual `<MoreHorizontal />` icon button.

### Functional Specification
Clicking `···` opens a quick-start workspace menu:
- `Open Existing Workspace Folder...`
- `Create New Workspace Project...`
- `Open Recent Workspace` (flyout submenu listing last 5 loaded workspaces).
- `Load Sample Research Corpus` (demo workspace with 3 sample OA papers and matrix).

---

## Proposed Multi-Phase Execution Schedule

| Phase | Focus Area | Items Addressed | Deliverables |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Shell Navigation & Command Center** | **Item 2** (Quick Open `Ctrl+P`) & **Item 3** (Back/Forward History) | `QuickOpenModal.tsx`, `useNavigationHistory.ts`, TitleBar wiring. |
| **Phase 2** | **Application Menu & Workspace Initiation** | **Item 1** (Hamburger Menu) & **Item 9** (Empty-State Menu) | `AppMenuDropdown.tsx`, Recent Workspaces storage, keyboard shortcuts. |
| **Phase 3** | **Interactive Agent Context Grounding** | **Item 4** (`+` Context Attach), **Item 5** (Sliders Parameters), **Item 6** (`@` Code Reference) | `ContextPickerPopover.tsx`, `PromptParametersPopover.tsx`, `@` code injection. |
| **Phase 4** | **Provider Health & Status Bar Quick-Switchers** | **Item 7** (Accounts/Provider Health) & **Item 8** (Status Bar Switchers) | `ProviderAccountsPopover.tsx`, Target CSV switcher popover, Helper diagnostics. |

---

## Discussion & Decision Points for You

1. **Priority Ordering**: Which phase would you like to tackle first? (e.g. Phase 1 Quick Open `Ctrl+P` and navigation history, or Phase 3 Chat Context grounding `+` and `@`)?
2. **Command Palette (`Ctrl+P`) Scope**: Should `Ctrl+P` search papers and files only, or also include `>` action commands?
3. **Context Attach (`+`)**: What contexts are most valuable to attach first (active paper text, selected grid rows, or workspace notes)?
