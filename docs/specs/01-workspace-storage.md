# Domain Spec: Workspace & Storage Architecture

## 1. Overview
LitSift2 is a local-first application operating directly against user-selected folders on disk via the browser File System Access API.

## 2. Directory Structure & Storage Tiers
When a workspace folder is opened, LitSift2 organizes paper assets into three synchronized tiers:

```text
<workspace_root>/
├── <Paper_Title>.pdf             # Tier 1: User-facing root PDFs for external viewer access
├── markdown/
│   └── <Paper_Title>.md          # Tier 2: Human-readable markdown with YAML frontmatter & KaTeX
└── .litsift/                     # Tier 3: Internal machine representations
    ├── assets/
    │   └── <paperId>/            # Isolated extracted figures/charts per paper
    ├── data/
    │   ├── <paperId>.json        # BioC JSON structured metadata & abstract sections
    │   └── <paperId>.mineru.json # Optional MinerU structured_content.json (page_idx + bbox)
    └── llm/
        └── <paperId>.llm.txt     # Token-optimized semantic XML representation for AI agents
```

## 3. Key Behaviors & Rules
- **Canonical Paper Identity**: Papers are anchored by `paperId` (or sanitized DOI/hash) inside `.litsift/`. Moving or renaming PDFs never breaks database relationships.
- **Root PDF Auto-Registration**: Dropping a PDF into the root directory automatically registers it into `litsift.json`. Companion markdown is generated on-demand when using local text models or when explicitly requested; papers remain strictly PDF-only during direct Gemini multimodal ingestion.
- **Derived LLM Context**: Publisher/JATS ingestion keeps its existing semantic context. For locally PDF-extracted Markdown, create `.litsift/llm/{paperId}.llm.txt` on first user LLM-view or agent-context request, then reuse it until its Markdown or PDF source changes.
- **Canonical LLM Path**: Resolve the artifact through the manifest `llmPath`; support file-base naming as a legacy fallback and persist the canonical path for generated artifacts.
- **Persistent Online Availability & Bibliographic Ledger (`litsift.json` + Dexie)**: Each `ManifestPaperEntry` records `isOpenAccess`, `hasOnlineJson`, `onlineCheckStatus` (`'unchecked' | 'resolved' | 'partial' | 'not_found' | 'no_identifier'`), `onlineCheckedAt`, `checkedDoi`, and cached `bibliographicMetadata` (`correspondingAuthor`, `authorEmail`, `authorInstitution`, `authorOrcid`, `journal`, `license`, `source`). Results persist dual-tier in serialized `litsift.json` (`mutateWorkspaceManifest` under an in-process lock, never overwriting corrupt/permission-denied files) and Dexie (`paperOnlineMetadata`), so closed-access or unindexed misses survive browser/server restarts without redundant Europe PMC calls.
- **Local Persistence (Dexie.js v4)**: IndexedDB (`LitSift2Database` v3) handles workspace handles, paper triage (`paperTriage`), online check cache (`paperOnlineMetadata`), table schema, and session cache.
- **Session State**: Open tabs, active document, bottom panel height, and sidebar widths persist across page reloads in `localStorage` / IndexedDB.

## 4. Paper Deletion & Cascade Removal
- **Complete Cascade Unlink**: Deleting a paper via `deletePaperWithCascade()` removes its root PDF (`/{title}.pdf`), companion Markdown (`markdown/{title}.md`), machine metadata (`.litsift/data/{id}.json`, `.litsift/data/{id}.mineru.json`), paper assets (`.litsift/assets/{id}/`), and AI envelope (`.litsift/llm/{id}.llm.txt`), while cleanly updating `litsift.json`.
- **Active Tab Cleanup**: Automatically closes all open editor tabs associated with the deleted paper (`.md` or `.pdf`), switching focus to the previous active tab or falling back to Search/Welcome.
- **Data Grid Integration**: Users can optionally prune linked rows from the active Data Grid upon paper deletion.
- **UI Trigger**: Initiated through the `...` (More Actions) menu on the central paper reader canvas, protected by `DeletePaperModal`.
