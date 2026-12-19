import {
  gridHistoryManager,
  type GridHistoryTransaction,
} from './gridHistoryManager';
import type { ActiveGridState } from './gridStateService';

export interface CellDiffInfo {
  oldValue: string;
  newValue: string;
}

export interface AgentDiffState {
  hasChanges: boolean;
  transactionId: string;
  description: string;
  timestamp: number;
  /**
   * Map of modified cells keyed by `${rowId}:${colId}`
   */
  updatedCells: Map<string, CellDiffInfo>;
  insertedRowIds: Set<string>;
  insertedColIds: Set<string>;
}

export const AGENT_DIFF_EVENT = 'litsift-agent-diff-changed';

class AgentDiffService {
  private activeDiff: AgentDiffState | null = null;
  private lastProcessedTxId: string | null = null;
  private isInitialized = false;

  constructor() {
    this.ensureInitialized();
  }

  public ensureInitialized(): void {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    // Listen to history state transitions
    gridHistoryManager.subscribe((historyState) => {
      const lastTx = historyState.lastTransaction;
      if (!lastTx) {
        if (this.activeDiff) {
          this.activeDiff = null;
          this.notify();
        }
        return;
      }

      // If user performed an action, clear agent diff highlights
      if (lastTx.source === 'user') {
        if (this.activeDiff) {
          this.activeDiff = null;
          this.notify();
        }
        return;
      }

      // If already processed this transaction, skip
      if (lastTx.id === this.lastProcessedTxId) {
        return;
      }

      this.lastProcessedTxId = lastTx.id;
      this.computeDiff(lastTx);
    });
  }

  /**
   * Compares the prior snapshot against the current state to produce the diff map.
   */
  public computeDiff(tx: GridHistoryTransaction): void {
    const previousState: ActiveGridState = tx.state;
    const currentState: ActiveGridState = gridHistoryManager.getPresent();

    const prevColIds = new Set(previousState.columns.map((c) => c.id));
    const insertedColIds = new Set(
      currentState.columns
        .filter((c) => !prevColIds.has(c.id))
        .map((c) => c.id),
    );

    const prevRowMap = new Map(previousState.rows.map((r) => [r.id, r]));
    const insertedRowIds = new Set<string>();
    const updatedCells = new Map<string, CellDiffInfo>();

    for (const row of currentState.rows) {
      if (!prevRowMap.has(row.id)) {
        insertedRowIds.add(row.id);
      } else {
        const oldRow = prevRowMap.get(row.id);
        if (!oldRow) continue;
        for (const col of currentState.columns) {
          const oldVal = String(oldRow[col.id] ?? '');
          const newVal = String(row[col.id] ?? '');
          if (oldVal !== newVal) {
            updatedCells.set(`${row.id}:${col.id}`, {
              oldValue: oldVal,
              newValue: newVal,
            });
          }
        }
      }
    }

    const hasChanges =
      insertedColIds.size > 0 ||
      insertedRowIds.size > 0 ||
      updatedCells.size > 0;

    if (hasChanges) {
      this.activeDiff = {
        hasChanges: true,
        transactionId: tx.id,
        description: tx.description,
        timestamp: tx.timestamp,
        updatedCells,
        insertedRowIds,
        insertedColIds,
      };
    } else {
      this.activeDiff = null;
    }

    this.notify();
  }

  public getDiffState(): AgentDiffState | null {
    this.ensureInitialized();
    return this.activeDiff;
  }

  /**
   * Accept agent changes: dismisses diff highlights while keeping the changes.
   */
  public accept(): void {
    this.activeDiff = null;
    this.notify();
  }

  /**
   * Reject agent changes: rolls back via grid history undo and dismisses highlights.
   */
  public reject(): void {
    this.activeDiff = null;
    gridHistoryManager.undo();
    this.notify();
  }

  /**
   * Dismiss highlights without reverting.
   */
  public dismiss(): void {
    this.activeDiff = null;
    this.notify();
  }

  private notify(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(AGENT_DIFF_EVENT, { detail: this.activeDiff }),
      );
    }
  }

  public subscribe(
    callback: (diff: AgentDiffState | null) => void,
  ): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<AgentDiffState | null>;
      callback(customEvent.detail ?? null);
    };

    window.addEventListener(AGENT_DIFF_EVENT, handler);
    callback(this.activeDiff);

    return () => {
      window.removeEventListener(AGENT_DIFF_EVENT, handler);
    };
  }
}

export const agentDiffService = new AgentDiffService();
