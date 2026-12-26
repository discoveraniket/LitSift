import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import {
  agentLogger,
  type TelemetryLogEntry,
  type LogLevel,
} from '../../agent/telemetry/logger';
import { ChevronRight, ChevronDown } from 'lucide-react';

export interface AgentTelemetryConsoleProps {
  filterLevel?: LogLevel | 'ALL';
}

export const AgentTelemetryConsole: React.FC<AgentTelemetryConsoleProps> = ({
  filterLevel = 'ALL',
}) => {
  const [logs, setLogs] = useState<TelemetryLogEntry[]>([]);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = agentLogger.subscribe((updatedLogs) => {
      setLogs(updatedLogs);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const hasLogs = logs.length >= 0;
    if (hasLogs && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const filteredLogs = logs.filter((log) => {
    if (filterLevel === 'ALL') return true;
    return log.level === filterLevel;
  });

  const getLevelColor = (level: LogLevel) => {
    switch (level) {
      case 'ERROR':
        return 'bg-rose-950/60 text-rose-300 border-rose-800';
      case 'WARN':
        return 'bg-amber-950/60 text-amber-300 border-amber-800';
      case 'TOOL':
        return 'bg-sky-950/60 text-sky-300 border-sky-800';
      case 'API':
        return 'bg-purple-950/60 text-purple-300 border-purple-800';
      default:
        return 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-muted)] border-[var(--vs-border-separator)]';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--vs-bg-surface)] font-mono text-xs overflow-hidden select-text">
      {/* Log Output Stream - Takes full height without redundant utility bar */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-2.5 space-y-1 font-mono text-[11px] leading-relaxed scrollbar-thin scrollbar-thumb-[var(--vs-border-separator)]"
      >
        {filteredLogs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[var(--vs-fg-muted)]">
            <span>
              No agent telemetry events recorded yet. Trigger an inquiry to view
              live execution logs.
            </span>
          </div>
        ) : (
          filteredLogs.map((log) => {
            const isExpanded = expandedLogId === log.id;
            const hasDetails =
              log.details !== undefined && log.details !== null;

            return (
              <div
                key={log.id}
                className="group border border-transparent hover:border-[var(--vs-border-subtle)] rounded px-1.5 py-0.5 hover:bg-[var(--vs-bg-hover)] transition-colors"
              >
                <div className="flex items-start space-x-2">
                  <span className="text-[var(--vs-fg-muted)] flex-shrink-0">
                    {log.timeString}
                  </span>
                  <span
                    className={`px-1 rounded text-[9px] font-semibold border flex-shrink-0 uppercase ${getLevelColor(
                      log.level,
                    )}`}
                  >
                    {log.level}
                  </span>
                  <span className="text-[var(--vs-fg-muted)] flex-shrink-0">
                    [{log.source}]
                  </span>
                  <span
                    className={`flex-1 ${
                      log.level === 'ERROR'
                        ? 'text-rose-400'
                        : log.level === 'WARN'
                          ? 'text-amber-400'
                          : log.level === 'TOOL'
                            ? 'text-sky-300'
                            : 'text-[var(--vs-fg-primary)]'
                    }`}
                  >
                    {log.message}
                  </span>

                  {hasDetails && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLogId(isExpanded ? null : log.id)
                      }
                      className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] p-0.5 cursor-pointer"
                      title={
                        isExpanded ? 'Collapse JSON' : 'Expand JSON payload'
                      }
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </div>

                {/* Expanded Details / JSON Inspector */}
                {isExpanded && hasDetails && (
                  <div className="mt-1 ml-6 p-2 rounded bg-[var(--vs-bg-workbench)] border border-[var(--vs-border-subtle)] text-[var(--vs-fg-info)] overflow-x-auto">
                    <pre className="text-[10px] leading-tight">
                      {typeof log.details === 'string'
                        ? log.details
                        : JSON.stringify(log.details, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default AgentTelemetryConsole;
