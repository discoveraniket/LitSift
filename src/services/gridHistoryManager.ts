import type { ActiveGridState } from './gridStateService';
import { STORAGE_KEY, EVENT_NAME } from './gridStateService';

export interface SaveGridOptions {
  description?: string;
  source?: 'user' | 'agent';
  affected?: {
    rowIds?: string[];
    columnIds?: string[];
  };
  skipHistory?: boolean;
}

export interface GridHistoryTransaction {
  id: string;
  timestamp: number;
  description: string;
  source: 'user' | 'agent';
  state: ActiveGridState;
  affected?: {
    rowIds?: string[];
    columnIds?: string[];
  };
}

export interface GridHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoDescription: string | null;
  redoDescription: string | null;
  historyLength: number;
  lastTransaction?: GridHistoryTransaction | null;
}

const MAX_HISTORY_LENGTH = 50;
const HISTORY_EVENT_NAME = 'litsift-grid-history-changed';

class GridHistoryManager {
  private past: GridHistoryTransaction[] = [];
  private present: ActiveGridState | null = null;
  private future: GridHistoryTransaction[] = [];
  private isApplyingHistory = false;

  private loadPresent(): ActiveGridState {
    if (this.present) return this.present;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        this.present = {
          title: parsed.title || 'Untitled Grid.csv',
          columns: Array.isArray(parsed.columns) ? parsed.columns : [],
          rows: Array.isArray(parsed.rows) ? parsed.rows : [],
        };
        return this.present;
      }
    } catch (e) {
      console.warn('History failed to parse present grid state', e);
    }
    this.present = { title: 'Untitled Grid.csv', columns: [], rows: [] };
    return this.present;
  }

  public getPresent(): ActiveGridState {
    return this.loadPresent();
  }

  public canUndo(): boolean {
    return this.past.length > 0;
  }

  public canRedo(): boolean {
    return this.future.length > 0;
  }

  public getUndoDescription(): string | null {
    if (this.past.length === 0) return null;
    return this.past[this.past.length - 1].description;
  }

  public getRedoDescription(): string | null {
    if (this.future.length === 0) return null;
    return this.future[this.future.length - 1].description;
  }

  public getLastTransaction(): GridHistoryTransaction | null {
    if (this.past.length === 0) return null;
    return this.past[this.past.length - 1];
  }

  public getHistoryState(): GridHistoryState {
    return {
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
      undoDescription: this.getUndoDescription(),
      redoDescription: this.getRedoDescription(),
      historyLength: this.past.length,
      lastTransaction: this.getLastTransaction(),
    };
  }

  /**
   * Record a new state transition.
   */
  public pushTransaction(
    newState: ActiveGridState,
    description: string,
    source: 'user' | 'agent' = 'user',
    affected?: { rowIds?: string[]; columnIds?: string[] },
  ): void {
    if (this.isApplyingHistory) return;

    const current = this.loadPresent();
    if (JSON.stringify(current) === JSON.stringify(newState)) {
      return;
    }

    const transaction: GridHistoryTransaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      description,
      source,
      state: JSON.parse(JSON.stringify(current)),
      affected,
    };

    this.past.push(transaction);
    if (this.past.length > MAX_HISTORY_LENGTH) {
      this.past.shift();
    }

    this.present = JSON.parse(JSON.stringify(newState));
    this.future = [];

    this.notify();
  }

  /**
   * Undo to the previous state snapshot
   */
  public undo(): ActiveGridState | null {
    if (!this.canUndo()) return null;

    const previousTx = this.past.pop();
    if (!previousTx) return null;
    const current = this.loadPresent();

    const redoTx: GridHistoryTransaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      description: previousTx.description,
      source: previousTx.source,
      state: JSON.parse(JSON.stringify(current)),
      affected: previousTx.affected,
    };
    this.future.push(redoTx);

    this.isApplyingHistory = true;
    this.present = previousTx.state;

    // Persist and notify grid
    try {
      if (this.present.columns.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.present));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, { detail: this.present }),
      );
    } catch (e) {
      console.warn('Failed to commit undo state to storage', e);
    }

    this.isApplyingHistory = false;
    this.notify();
    return this.present;
  }

  /**
   * Redo the previously undone state snapshot
   */
  public redo(): ActiveGridState | null {
    if (!this.canRedo()) return null;

    const nextTx = this.future.pop();
    if (!nextTx) return null;
    const current = this.loadPresent();

    const undoTx: GridHistoryTransaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      description: nextTx.description,
      source: nextTx.source,
      state: JSON.parse(JSON.stringify(current)),
      affected: nextTx.affected,
    };
    this.past.push(undoTx);

    this.isApplyingHistory = true;
    this.present = nextTx.state;

    // Persist and notify grid
    try {
      if (this.present.columns.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.present));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, { detail: this.present }),
      );
    } catch (e) {
      console.warn('Failed to commit redo state to storage', e);
    }

    this.isApplyingHistory = false;
    this.notify();
    return this.present;
  }

  public clearHistory(): void {
    this.past = [];
    this.future = [];
    this.present = null;
    this.loadPresent();
    this.notify();
  }

  private notify(): void {
    window.dispatchEvent(
      new CustomEvent(HISTORY_EVENT_NAME, {
        detail: this.getHistoryState(),
      }),
    );
  }

  public subscribe(callback: (state: GridHistoryState) => void): () => void {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<GridHistoryState>;
      callback(customEvent.detail || this.getHistoryState());
    };

    window.addEventListener(HISTORY_EVENT_NAME, handler);
    callback(this.getHistoryState());

    return () => {
      window.removeEventListener(HISTORY_EVENT_NAME, handler);
    };
  }
}

export const gridHistoryManager = new GridHistoryManager();
