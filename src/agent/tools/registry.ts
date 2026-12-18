/**
 * Clean, Modular Tool Registry for the litsift Agent Engine.
 * Provides the foundational contract and registry for declaring,
 * discovering, and executing agent tools.
 */

import {
  TOOL_METRICS_SIDEBAND_KEY,
  type ResolvedModelTarget,
  type ToolDefinition,
  type ToolExecutionResult,
} from '../../types/agent';
import type { PerformanceMetrics } from '../../types/chat';

export interface ToolExecutionContext {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  workspaceId?: string;
  activePaperContext?: {
    fileBase?: string;
    doi?: string;
    title?: string;
  } | null;
  modelTarget?: ResolvedModelTarget;
  onRefreshWorkspace?: () => Promise<void> | void;
  onThinking?: (delta: string, meta?: { label?: string }) => void;
  // Tool contexts are extended by individual tools with tool-specific values.
  // biome-ignore lint/suspicious/noExplicitAny: dynamic tool context extensions are intentional
  [key: string]: any;
}

export interface AgentTool {
  definition: ToolDefinition;
  execute: (
    args: Record<string, unknown>,
    context?: ToolExecutionContext,
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

class ToolRegistry {
  private tools: Map<string, AgentTool> = new Map();

  /**
   * Register a new tool in the agent registry.
   */
  register(tool: AgentTool): void {
    this.tools.set(tool.definition.name, tool);
  }

  /**
   * Unregister an existing tool by name.
   */
  unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  /**
   * Get an existing tool by name.
   */
  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  /**
   * Get all registered tool definitions formatted for LLM function calling.
   */
  getDefinitions(): ToolDefinition[] {
    return Array.from(this.tools.values()).map((t) => t.definition);
  }

  /**
   * Clear all registered tools.
   */
  clear(): void {
    this.tools.clear();
  }
}

import { WORKSPACE_TOOLS } from './workspaceTools';
import { PAPER_TOOLS } from './paperTools';
import { GRID_TOOLS } from './gridTools';
import { UI_TOOLS } from './uiTools';
import {
  META_TOOLS,
  TOOL_SUITES,
  filterToolsBySuites,
  LOAD_TOOL_SUITE_TOOL,
} from './metaTools';
import type { ToolSuiteId } from './metaTools';

export { TOOL_SUITES, filterToolsBySuites, LOAD_TOOL_SUITE_TOOL };
export type { ToolSuiteId };

export const toolRegistry = new ToolRegistry();

// Register default workspace, paper reading, grid extraction, UI, and meta tools
for (const tool of WORKSPACE_TOOLS) {
  toolRegistry.register(tool);
}
for (const tool of PAPER_TOOLS) {
  toolRegistry.register(tool);
}
for (const tool of GRID_TOOLS) {
  toolRegistry.register(tool);
}
for (const tool of UI_TOOLS) {
  toolRegistry.register(tool);
}
for (const tool of META_TOOLS) {
  toolRegistry.register(tool);
}

/**
 * Get all registered tool definitions formatted for function calling.
 */
export function getRegisteredToolDefinitions(): ToolDefinition[] {
  return toolRegistry.getDefinitions();
}

/**
 * Execute a tool call against the registry.
 */
export async function executeToolCall(
  callId: string,
  name: string,
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
): Promise<ToolExecutionResult> {
  const tool = toolRegistry.get(name);

  if (!tool) {
    return {
      callId,
      toolName: name,
      success: false,
      result: {},
      error: `Tool "${name}" is not registered in the tool registry.`,
    };
  }

  try {
    const rawResult = (await tool.execute(args, context)) || {};
    let sidebandMetrics: PerformanceMetrics | undefined;
    let sanitizedResult = rawResult;

    if (TOOL_METRICS_SIDEBAND_KEY in rawResult) {
      const candidate = rawResult[TOOL_METRICS_SIDEBAND_KEY];
      if (candidate && typeof candidate === 'object') {
        sidebandMetrics = candidate as PerformanceMetrics;
      }
      const { [TOOL_METRICS_SIDEBAND_KEY]: _omitted, ...rest } = rawResult;
      sanitizedResult = rest;
    }

    const toolSuccess =
      typeof (sanitizedResult as { success?: unknown }).success === 'boolean'
        ? Boolean((sanitizedResult as { success?: boolean }).success)
        : true;

    return {
      callId,
      toolName: name,
      success: toolSuccess,
      result: sanitizedResult,
      ...(sidebandMetrics ? { metrics: sidebandMetrics } : {}),
    };
  } catch (err: unknown) {
    return {
      callId,
      toolName: name,
      success: false,
      result: {},
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Active tool definitions for model declaration.
 */
export const TOOL_DEFINITIONS: ToolDefinition[] = toolRegistry.getDefinitions();
