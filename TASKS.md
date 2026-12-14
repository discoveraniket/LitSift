# LitSift2 Implementation Checklist

## Current Phase: Hybrid Empty-Grid Extraction & Bottom Panel Menu

- [x] Task 1: Extend `StatusBar.tsx` with `loading`/`success`/`error` pill states, sticky duration (`0`), and clickable panel navigation.
- [x] Task 2: Implement `src/services/quickExtractService.ts` and wire `useChat.ts` + `ChatContainer.tsx` for closed-sidebar orientation sync and `Ask Agent` handoff.
- [x] Task 3: Add icon-only floating pill (`Sparkles` + tooltip) and error handoff banner to `BottomPanelDataGrid.tsx`.
- [x] Task 4: Remove `×` and inline `Undo`/`Redo` from `BottomPanel.tsx` header; keep `Maximize` beside a portal-rendered `···` menu.
- [x] Task 5: Verify build (`npm run build`).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
