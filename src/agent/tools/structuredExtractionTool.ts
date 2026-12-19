/** Structured row extraction tool and rejection diagnostics. */

import type { AgentTool } from './registry';

type DirectoryHandleWithEntries = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<FileSystemFileHandle>;
};
import {
  TOOL_METRICS_SIDEBAND_KEY,
  type ExtractionOutcomeStatus,
  type RejectedRowDiagnostic,
  type RejectedSummary,
  type RejectionReasonCategory,
} from '../../types/agent';
import type { PerformanceMetrics } from '../../types/chat';
import {
  loadActiveGridState,
  saveActiveGridState,
} from '../../services/gridStateService';
import { aggregatePerformanceMetrics } from '../../utils/performanceMetrics';
import {
  resolveSchemaContract,
  describeContract,
} from '../../services/schemaContractService';
import { runExtractionSubAgent } from '../extractionSubAgent';
import {
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  updatePaperInManifest,
  writeDelimitedFileHandle,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from '../../services/fileSystemService';
import {
  parseTabularText,
  exportGridToDelimitedText,
} from '../../utils/csvGridParser';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import {
  resolvePaperDocumentSource,
  loadPaperFrontMatterSnippet,
} from '../adapters/documentIngestionAdapter';
import {
  resolvePaperMetadataWithCache,
  getUnresolvedMetadataColumns,
  cacheLlmMetadataInManifest,
} from '../../services/doiMetadataService';
import {
  batchSetPaperStatus,
  getPaperStatus,
} from '../../services/paperTriageService';
import { agentLogger } from '../telemetry/logger';
import { sleepWithSignal } from '../../utils/rateLimitUtils';
import { resolveExtractionTarget } from '../../services/modelConfigService';

export const REJECTED_DIAGNOSTICS_CAP = 15;

/**
 * Compacts quarantined row diagnostics for Main Agent consumption without bloating smaller local contexts.
 */
export function buildRejectedSummary(
  rejected: RejectedRowDiagnostic[],
  cap = REJECTED_DIAGNOSTICS_CAP,
): RejectedSummary | undefined {
  if (rejected.length === 0) return undefined;

  const byCategory: Record<RejectionReasonCategory, number> = {
    row_key_missing: 0,
    no_measurement_data: 0,
    missing_columns: 0,
    invalid_shape: 0,
  };

  for (const item of rejected) {
    byCategory[item.reasonCategory] =
      (byCategory[item.reasonCategory] || 0) + 1;
  }

  return {
    totalRejected: rejected.length,
    byCategory,
    samples: rejected.slice(0, cap),
    truncated: rejected.length > cap,
  };
}

/**
 * 12. extract_structured_rows
 * Delegates multi-row structured extraction to the Extraction Sub-Agent.
 * Infers row structure automatically from grid column order (left-to-right
 * primacy convention). No domain-specific configuration required.
 */
export const extractStructuredRowsTool: AgentTool = {
  definition: {
    name: 'extract_structured_rows',
    description:
      'PRIMARY TOOL for extracting multi-row structured data from research papers into the active grid using the Schema Contract inferred from column order. ' +
      'Supports extracting a single paper or batch-extracting multiple papers (or all pending papers via allPending: true) in a single operation. ' +
      'Handles one-to-many row relationships, noise filtering, and entity vs. interaction column scoping. ' +
      'ALWAYS invoke this tool directly whenever asked to extract paper data or populate the grid table.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. Defaults to active tab if omitted and not in batch mode.',
        },
        paperIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'List of canonical paper IDs (e.g. ["paper-xxxx", "paper-yyyy"]) from workspace_get_manifest to extract in batch.',
        },
        allPending: {
          type: 'boolean',
          description:
            'Set true to extract ALL papers in the workspace currently in "pending" triage status in a single batch operation.',
        },
        maxPapers: {
          type: 'number',
          description:
            'Optional maximum number of papers to extract in this batch (useful for testing or limiting rate limits).',
        },
        targetFilePath: {
          type: 'string',
          description:
            'Optional relative path of the target CSV/TSV file in the workspace to extract data into (e.g. "phages.csv"). Use when extracting to a specific table or designating the extraction target.',
        },
        guidance: {
          type: 'string',
          description:
            'Optional domain/layout clarification passed directly to the extraction worker (e.g. resolving a table-level host strain or schema ambiguity after a partial/blocked run).',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    try {
      // 1. Resolve workspace handle and manifest
      const handle = context?.workspaceDirHandle;
      let manifest: WorkspaceManifest | null = null;
      const tabularFiles: string[] = [];

      if (handle) {
        try {
          manifest = await readOrCreateWorkspaceManifest(handle);
          for await (const [name, entry] of (
            handle as DirectoryHandleWithEntries
          ).entries()) {
            if (
              entry.kind === 'file' &&
              (name.toLowerCase().endsWith('.csv') ||
                name.toLowerCase().endsWith('.tsv'))
            ) {
              tabularFiles.push(name);
            }
          }
        } catch (mErr) {
          agentLogger.warn(
            'gridTools',
            'Could not scan workspace entries:',
            mErr,
          );
        }
      }

      // 2. Resolve Designated Target File (Never arbitrarily guess when multiple spreadsheets exist!)
      let designatedTarget: string | undefined = undefined;

      if (args.targetFilePath && typeof args.targetFilePath === 'string') {
        designatedTarget = args.targetFilePath.trim();
        if (handle && manifest) {
          manifest.activeExtractionTarget = designatedTarget;
          await saveWorkspaceManifest(handle, manifest);
        }
      } else if (
        manifest?.activeExtractionTarget &&
        tabularFiles.includes(manifest.activeExtractionTarget)
      ) {
        designatedTarget = manifest.activeExtractionTarget;
      } else if (tabularFiles.length === 1) {
        designatedTarget = tabularFiles[0];
        if (
          handle &&
          manifest &&
          manifest.activeExtractionTarget !== designatedTarget
        ) {
          manifest.activeExtractionTarget = designatedTarget;
          await saveWorkspaceManifest(handle, manifest);
        }
      } else if (tabularFiles.length > 1) {
        // Multiple tabular files exist and user has not selected a target yet: STOP & ASK THE USER
        return {
          success: false,
          requiresUserTargetSelection: true,
          availableTabularFiles: tabularFiles,
          error: `Multiple tabular files found in workspace (${tabularFiles.join(', ')}), but no Extraction Target is designated. Please ask the user which file they would like to extract data into, or pass targetFilePath.`,
        };
      }

      // If designated target exists on disk, load its schema so we extract into the correct columns
      if (handle && designatedTarget) {
        try {
          const fileHandle = await (
            handle as DirectoryHandleWithEntries
          ).getFileHandle(designatedTarget, { create: false });
          const file = await fileHandle.getFile();
          const text = await file.text();
          const parsed = parseTabularText(text, designatedTarget);
          if (parsed.columns.length > 0) {
            const currentActive = loadActiveGridState();
            if (
              currentActive.filePath !== designatedTarget ||
              currentActive.columns.length === 0
            ) {
              saveActiveGridState({
                title: designatedTarget,
                filePath: designatedTarget,
                columns: parsed.columns,
                rows: parsed.gridRows,
              });
            }
          }
        } catch (loadErr) {
          agentLogger.warn(
            'gridTools',
            `Could not load designated target file ${designatedTarget}:`,
            loadErr,
          );
        }
      }

      // 3. Load grid schema (preserves left-to-right column order)
      const gridState = loadActiveGridState();

      if (gridState.columns.length === 0) {
        return {
          success: false,
          error:
            'The active grid has no columns defined. Please add columns or open a CSV with columns before extracting data.',
        };
      }

      // 4. Resolve grid-bound Schema Contract
      const contract = resolveSchemaContract(gridState);

      if (contract.allColumns.length === 0) {
        return {
          success: false,
          error:
            'No extractable columns found in the grid (all columns are metadata). Please add data columns first.',
        };
      }

      if (!handle) {
        return {
          success: false,
          error:
            'No active workspace directory is open. Please open a workspace folder first.',
        };
      }

      const workspaceId =
        context?.workspaceId || context?.activeTab?.id || 'default_ws';
      if (!manifest) {
        manifest = await readOrCreateWorkspaceManifest(handle);
      }
      const allPapers: ManifestPaperEntry[] = Object.values(
        manifest.papers || {},
      );

      // 4. Resolve Target Papers
      interface PaperTarget {
        id: string;
        fileBase: string;
        title: string;
        doi: string;
        resolvedEntry?: ManifestPaperEntry;
      }

      let targets: PaperTarget[] = [];

      if (args.allPending === true) {
        for (const p of allPapers) {
          const fileBase = getPaperFileBase(p.pdfPath || p.id);
          const st = getPaperStatus(workspaceId, fileBase);
          if (st === 'pending') {
            targets.push({
              id: p.id,
              fileBase,
              title: p.title || fileBase,
              doi: p.doi || '',
              resolvedEntry: p,
            });
          }
        }
      } else if (Array.isArray(args.paperIds) && args.paperIds.length > 0) {
        for (const idStr of args.paperIds) {
          if (typeof idStr !== 'string' || !idStr.trim()) continue;
          const query = idStr.trim();
          const queryLower = query.toLowerCase();
          const queryKey = normalizePaperKey(query);

          const resolved = allPapers.find(
            (p) =>
              (p.id && p.id.toLowerCase() === queryLower) ||
              (p.doi && p.doi.toLowerCase() === queryLower) ||
              (p.pdfPath && p.pdfPath.toLowerCase() === queryLower) ||
              (p.title && normalizePaperKey(p.title) === queryKey) ||
              (p.pdfPath &&
                normalizePaperKey(getPaperFileBase(p.pdfPath)) === queryKey) ||
              (p.title && normalizePaperKey(p.title).includes(queryKey)),
          );
          const fileBase = resolved
            ? resolved.pdfPath
              ? getPaperFileBase(resolved.pdfPath)
              : resolved.id
            : getPaperFileBase(idStr.trim());
          targets.push({
            id: resolved?.id || idStr.trim(),
            fileBase,
            title: resolved?.title || fileBase,
            doi: resolved?.doi || '',
            resolvedEntry: resolved,
          });
        }
      } else {
        // Single paper resolution
        const rawPaperId =
          typeof args.paperId === 'string' ? args.paperId.trim() : '';
        const activeCtx = context?.activePaperContext;
        const queryLower = rawPaperId.toLowerCase();
        const queryKey = normalizePaperKey(rawPaperId);

        let resolved = rawPaperId
          ? allPapers.find(
              (p) =>
                (p.id && p.id.toLowerCase() === queryLower) ||
                (p.doi && p.doi.toLowerCase() === queryLower) ||
                (p.pdfPath && p.pdfPath.toLowerCase() === queryLower) ||
                (p.title && normalizePaperKey(p.title) === queryKey) ||
                (p.pdfPath &&
                  normalizePaperKey(getPaperFileBase(p.pdfPath)) ===
                    queryKey) ||
                (p.title && normalizePaperKey(p.title).includes(queryKey)),
            )
          : undefined;

        if (!resolved && activeCtx) {
          resolved = allPapers.find(
            (p) =>
              (activeCtx.doi &&
                p.doi &&
                p.doi.toLowerCase() === activeCtx.doi.toLowerCase()) ||
              (activeCtx.fileBase &&
                p.pdfPath &&
                getPaperFileBase(p.pdfPath).toLowerCase() ===
                  activeCtx.fileBase.toLowerCase()) ||
              (activeCtx.fileBase &&
                normalizePaperKey(p.id) ===
                  normalizePaperKey(activeCtx.fileBase)),
          );
        }

        if (resolved) {
          const fileBase = resolved.pdfPath
            ? getPaperFileBase(resolved.pdfPath)
            : resolved.id;
          targets.push({
            id: resolved.id,
            fileBase,
            title: resolved.title || resolved.id,
            doi: resolved.doi || '',
            resolvedEntry: resolved,
          });
        } else if (!rawPaperId && activeCtx?.fileBase) {
          targets.push({
            id: activeCtx.fileBase,
            fileBase: activeCtx.fileBase,
            title: activeCtx.title || activeCtx.fileBase,
            doi: activeCtx.doi || '',
          });
        } else {
          const candidates = allPapers.map((p) => p.title || p.id).slice(0, 5);
          return {
            success: false,
            error: `Paper "${rawPaperId || '(active)'}" was not found in the workspace.${candidates.length > 0 ? ` Available: [${candidates.join(', ')}]` : ''}`,
          };
        }
      }

      if (typeof args.maxPapers === 'number' && args.maxPapers > 0) {
        targets = targets.slice(0, args.maxPapers);
      }

      if (targets.length === 0) {
        if (args.allPending) {
          return {
            success: true,
            batchMode: true,
            message:
              'No pending papers found in workspace. All registered papers are already marked done, review, or deleted.',
            totalTargets: 0,
            processedCount: 0,
            totalRowsInserted: 0,
          };
        }
        return {
          success: false,
          error: 'No target papers found to extract.',
        };
      }

      // 5. Execute Extraction Loop over Targets
      const { target: extractionTarget, isDedicated } = resolveExtractionTarget(
        context?.modelTarget,
      );

      if (isDedicated) {
        agentLogger.info(
          'gridTools',
          'Routing extraction to dedicated sub-agent model',
          {
            presetId: extractionTarget.presetId,
            model: extractionTarget.modelId,
            provider: extractionTarget.provider,
            dialect: extractionTarget.dialect,
            endpointUrl: extractionTarget.endpointUrl,
          },
        );
      }

      const provider = extractionTarget.provider;
      const isLocalModel = extractionTarget.tier === 'local';
      const abortSignal = context?.signal as AbortSignal | undefined;
      const guidance =
        typeof args.guidance === 'string' && args.guidance.trim()
          ? args.guidance.trim()
          : undefined;

      interface BatchPaperResult {
        paper: string;
        fileBase: string;
        status: ExtractionOutcomeStatus;
        insertedCount: number;
        skippedCount: number;
        insertedRowKeys: Array<Record<string, string>>;
        rejectedCount: number;
        rejectedSummary?: RejectedSummary;
        triageStatus: 'done' | 'review';
        error?: string;
      }

      const batchResults: BatchPaperResult[] = [];
      const collectedMetrics: Array<PerformanceMetrics | undefined> = [];

      let totalInserted = 0;
      let totalSkipped = 0;

      for (let idx = 0; idx < targets.length; idx++) {
        if (abortSignal?.aborted) {
          break;
        }

        const target = targets[idx];

        try {
          const resolvedDoc = await resolvePaperDocumentSource({
            handle,
            paperBase: target.fileBase,
            resolvedPaper: target.resolvedEntry,
            provider,
            isLocalModel,
          });

          if (!resolvedDoc.success || !resolvedDoc.source) {
            batchResults.push({
              paper: target.title,
              fileBase: target.fileBase,
              status: 'failed',
              insertedCount: 0,
              skippedCount: 0,
              insertedRowKeys: [],
              rejectedCount: 0,
              triageStatus: 'review',
              error: resolvedDoc.error || 'Could not resolve document source',
            });
            await batchSetPaperStatus(
              workspaceId,
              [target.fileBase],
              'review',
              handle,
            );
            context?.onRefreshWorkspace?.();
            continue;
          }

          // Stage 1: Programmatic Check-Once Metadata Resolution (at most 1 lifetime API call per identifier)
          let frontMatterSnippet = '';
          if (resolvedDoc.source.kind === 'text') {
            if (
              resolvedDoc.source.sourceDescription
                .toLowerCase()
                .endsWith('.llm.txt')
            ) {
              frontMatterSnippet = await loadPaperFrontMatterSnippet({
                handle,
                paperBase: target.fileBase,
                resolvedPaper: target.resolvedEntry,
              });
            } else {
              frontMatterSnippet = resolvedDoc.source.text.slice(0, 3500);
            }
          }

          const metaResolution = await resolvePaperMetadataWithCache({
            workspaceDirHandle: handle,
            manifest,
            paperEntry: target.resolvedEntry,
            doi: target.doi,
            title: target.title,
            fileBase: target.fileBase,
            frontMatterText: frontMatterSnippet,
          });

          if (metaResolution.metadata?.doi && !target.doi) {
            target.doi = metaResolution.metadata.doi;
          }
          if (
            metaResolution.metadata?.title &&
            target.title === target.fileBase
          ) {
            target.title = metaResolution.metadata.title;
          }

          // Stage 2: Identify any grid metadata columns still unresolved for dynamic _paperMeta extraction
          const currentGridState = loadActiveGridState();
          const unresolvedMetadataColumns = getUnresolvedMetadataColumns(
            currentGridState.columns,
            metaResolution.metadata,
          ).map((c) => c.name);

          const frontMatterHint =
            unresolvedMetadataColumns.length > 0 &&
            resolvedDoc.source.kind === 'text' &&
            resolvedDoc.source.sourceDescription
              .toLowerCase()
              .endsWith('.llm.txt') &&
            frontMatterSnippet
              ? frontMatterSnippet
              : undefined;

          // Deliberate pacing delay between main agent LLM tool dispatch and sub-agent LLM call
          // to separate the main agent turn from the sub-agent's heavy extraction payload and avoid TPM quota burst spikes.
          if (!abortSignal?.aborted) {
            agentLogger.info(
              'gridTools',
              'Pacing delay (2000ms) before sub-agent extraction LLM call...',
            );
            await sleepWithSignal(2000, abortSignal);
          }

          const result = await runExtractionSubAgent({
            documentSource: resolvedDoc.source,
            paperDoi: target.doi,
            paperTitle: target.title,
            paperFileBase: target.fileBase,
            contract,
            resolvedMetadata: metaResolution.metadata,
            unresolvedMetadataColumns,
            frontMatterHint,
            guidance,
            target: extractionTarget,
            signal: abortSignal,
            onThinking: context?.onThinking,
          });

          if (result.metrics) {
            collectedMetrics.push(result.metrics);
          }

          if (
            result.extractedPaperMeta &&
            Object.keys(result.extractedPaperMeta).length > 0
          ) {
            await cacheLlmMetadataInManifest({
              workspaceDirHandle: handle,
              paperId: target.resolvedEntry?.id || target.id,
              paperFileBase: target.fileBase,
              doi: result.extractedDoi || target.doi,
              paperMeta: result.extractedPaperMeta,
              columns: currentGridState.columns,
            });
          }

          // Propagate newly discovered DOI even on partial/blocked outcomes
          if (result.extractedDoi) {
            target.doi = result.extractedDoi;
            if (target.resolvedEntry && !target.resolvedEntry.doi) {
              try {
                await updatePaperInManifest(handle, target.resolvedEntry.id, {
                  doi: result.extractedDoi,
                });
              } catch (manifestErr) {
                agentLogger.warn(
                  'gridTools',
                  'Failed to update DOI in manifest:',
                  manifestErr,
                );
              }
            }
            if (
              context?.activePaperContext &&
              context.activePaperContext.fileBase === target.fileBase
            ) {
              context.activePaperContext.doi = result.extractedDoi;
            }
          }

          totalInserted += result.insertedCount;
          totalSkipped += result.skippedCount;

          // Strictly advance triage to 'done' ONLY when status === 'clean' (0 quarantined rows)
          const triageStatus: 'done' | 'review' =
            result.status === 'clean' ? 'done' : 'review';
          const rejectedSummary = buildRejectedSummary(
            result.rejectedCandidates,
          );

          batchResults.push({
            paper: target.title,
            fileBase: target.fileBase,
            status: result.status,
            insertedCount: result.insertedCount,
            skippedCount: result.skippedCount,
            insertedRowKeys: result.insertedRowKeys,
            rejectedCount: result.rejectedCandidates.length,
            ...(rejectedSummary ? { rejectedSummary } : {}),
            triageStatus,
            ...(result.errorSummary ? { error: result.errorSummary } : {}),
          });
          await batchSetPaperStatus(
            workspaceId,
            [target.fileBase],
            triageStatus,
            handle,
          );
          context?.onRefreshWorkspace?.();
        } catch (err: unknown) {
          const errText = err instanceof Error ? err.message : String(err);
          batchResults.push({
            paper: target.title,
            fileBase: target.fileBase,
            status: 'failed',
            insertedCount: 0,
            skippedCount: 0,
            insertedRowKeys: [],
            rejectedCount: 0,
            triageStatus: 'review',
            error: errText,
          });
          await batchSetPaperStatus(
            workspaceId,
            [target.fileBase],
            'review',
            handle,
          );
          context?.onRefreshWorkspace?.();
        }

        // Pacing delay between sequential extractions to respect rate limits
        if (idx < targets.length - 1 && !abortSignal?.aborted) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }

      // Auto-persist updated grid back to disk file if new rows were inserted
      if (handle && totalInserted > 0) {
        try {
          const finalState = loadActiveGridState();
          const targetFilename =
            designatedTarget ||
            manifest?.activeExtractionTarget ||
            finalState.filePath ||
            finalState.title;
          if (targetFilename) {
            const cleanName =
              targetFilename.split(/[/\\]/).pop() || targetFilename;
            const fileHandle = await (
              handle as DirectoryHandleWithEntries
            ).getFileHandle(cleanName, { create: true });
            const isTsv = cleanName.toLowerCase().endsWith('.tsv');
            const delimitedText = exportGridToDelimitedText(
              finalState.columns,
              finalState.rows,
              isTsv ? '\t' : ',',
            );
            await writeDelimitedFileHandle(fileHandle, delimitedText);
            agentLogger.info(
              'gridTools',
              `Auto-persisted ${finalState.rows.length} rows to disk file: ${cleanName}`,
            );
          }
        } catch (persistErr) {
          agentLogger.warn(
            'gridTools',
            'Failed to auto-persist grid to disk:',
            persistErr,
          );
        }
      }

      const aggregatedMetrics = aggregatePerformanceMetrics(collectedMetrics);
      const doneCount = batchResults.filter(
        (r) => r.triageStatus === 'done',
      ).length;
      const reviewCount = batchResults.filter(
        (r) => r.triageStatus === 'review',
      ).length;
      const isBatch =
        targets.length > 1 ||
        Boolean(args.allPending) ||
        (Array.isArray(args.paperIds) && args.paperIds.length > 0);

      if (!isBatch && batchResults.length === 1) {
        const single = batchResults[0];
        return {
          success: single.status !== 'failed',
          status: single.status,
          paper: {
            doi: targets[0].doi,
            title: targets[0].title,
            fileBase: targets[0].fileBase,
          },
          insertedCount: single.insertedCount,
          skippedCount: single.skippedCount,
          insertedRowKeys: single.insertedRowKeys,
          rejectedCount: single.rejectedCount,
          ...(single.rejectedSummary
            ? { rejectedSummary: single.rejectedSummary }
            : {}),
          triageStatus: single.triageStatus,
          contractInferred: describeContract(contract),
          entityLevelColumns: contract.entityLevelColumns,
          interactionLevelColumns: contract.interactionLevelColumns,
          ...(single.error ? { errorSummary: single.error } : {}),
          ...(aggregatedMetrics
            ? { [TOOL_METRICS_SIDEBAND_KEY]: aggregatedMetrics }
            : {}),
        };
      }

      const cleanCount = batchResults.filter(
        (r) => r.status === 'clean',
      ).length;
      const partialCount = batchResults.filter(
        (r) => r.status === 'partial',
      ).length;
      const blockedCount = batchResults.filter(
        (r) => r.status === 'blocked_by_schema',
      ).length;
      const emptyCount = batchResults.filter(
        (r) => r.status === 'empty',
      ).length;
      const failedCount = batchResults.filter(
        (r) => r.status === 'failed',
      ).length;

      return {
        success: batchResults.length > 0 && failedCount < batchResults.length,
        batchMode: true,
        totalTargets: targets.length,
        processedCount: batchResults.length,
        cleanCount,
        partialCount,
        blockedCount,
        emptyCount,
        failedCount,
        doneCount,
        reviewCount,
        totalRowsInserted: totalInserted,
        totalSkippedDuplicates: totalSkipped,
        abortedEarly: Boolean(abortSignal?.aborted),
        contractInferred: describeContract(contract),
        details: batchResults,
        ...(aggregatedMetrics
          ? { [TOOL_METRICS_SIDEBAND_KEY]: aggregatedMetrics }
          : {}),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Extraction failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
