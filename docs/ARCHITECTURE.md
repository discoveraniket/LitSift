# Architecture

> Living outline for LitSift’s system design. Expand each section as the architecture evolves.

## Purpose

- Describe the major runtime boundaries.
- Explain how UI, agent, services, persistence, and providers interact.

## System overview

- Browser application entrypoint: `src/main.tsx`.
- Root composition: `src/App.tsx`.
- UI layer: `src/components/`.
- State and workflow hooks: `src/hooks/`.
- Agent runtime: `src/agent/`.
- Domain and integration services: `src/services/`.
- Deterministic utilities: `src/utils/`.
- Shared contracts: `src/types/`.

## Core data flows

- Paper discovery and ingestion.
- Workspace scanning and persistence.
- Agent request, tool execution, and response streaming.
- Structured extraction into the data grid.
- Provenance navigation from result to source.

## Runtime boundaries

- Browser-only APIs.
- Local workspace and IndexedDB persistence.
- External model providers.
- Deterministic document processing.

## State ownership

- Workbench layout.
- Workspace and editor tabs.
- Chat and agent sessions.
- Grid state and history.
- Triage state.
- Model configuration.

## Design decisions

- Local-first workspace handling.
- Provider abstraction.
- Registry-based agent tools.
- Human-reviewable extraction.

## Diagrams

<!-- TODO: Add a system context diagram and one primary workflow diagram. -->

## Known constraints

- Browser File System Access support.
- Provider and model availability.
- Large document and bundle sizes.
