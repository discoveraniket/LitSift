import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type {
  TimelineTurn,
  UserTurn,
  AgentTurn,
  ChatMessage,
} from '../../types/chat';
import { UserTurnItem } from './UserTurnItem';
import { AgentTurnItem } from './AgentTurnItem';
import { ChatEmptyState } from './ChatEmptyState';
import { Loader2, ArrowDown } from 'lucide-react';

interface AgentTimelineStreamProps {
  turns: (TimelineTurn | ChatMessage)[];
  isLoading?: boolean;
  onEmptyStateAction?: () => void;
  onSelectChip?: (chip: string) => void;
  onDeleteTurn?: (id: string) => void;
}

export const AgentTimelineStream: React.FC<AgentTimelineStreamProps> = ({
  turns,
  isLoading = false,
  onEmptyStateAction,
  onSelectChip,
  onDeleteTurn,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const scrollToBottom = () => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowScrollBottom(false);
  };

  useEffect(() => {
    const shouldScroll = !showScrollBottom && (turns.length >= 0 || isLoading);
    if (shouldScroll) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns, isLoading, showScrollBottom]);

  const handleScroll = () => {
    if (!containerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    const distanceToBottom = scrollHeight - scrollTop - clientHeight;
    setShowScrollBottom(distanceToBottom > 160);
  };

  if (turns.length === 0) {
    return <ChatEmptyState onActionClick={onEmptyStateAction} />;
  }

  return (
    <div className="flex-1 relative overflow-hidden flex flex-col">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-2 space-y-2 scrollbar-thin scrollbar-thumb-[var(--vs-bg-hover)] font-sans selection:bg-[var(--vs-accent)] selection:text-[var(--vs-fg-on-accent)] select-text"
      >
        {turns.map((turn) => {
          const isUser =
            turn.kind === 'user' || (turn as { role?: string }).role === 'user';

          if (isUser) {
            return (
              <UserTurnItem
                key={turn.id}
                turn={turn as UserTurn}
                onDelete={onDeleteTurn}
              />
            );
          }

          return (
            <AgentTurnItem
              key={turn.id}
              turn={turn as AgentTurn}
              onSelectChip={onSelectChip}
              onDelete={onDeleteTurn}
            />
          );
        })}

        {/* Streaming / Loading indicator when agent is processing */}
        {isLoading &&
          (turns[turns.length - 1]?.role === 'user' ||
            turns[turns.length - 1]?.kind === 'user') && (
            <div className="flex items-center space-x-2 text-[var(--vs-fg-muted)] text-xs py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--vs-fg-info)]" />
              <span>Agent is working...</span>
            </div>
          )}

        <div ref={scrollEndRef} />
      </div>

      {/* Floating Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          title="Scroll to bottom"
          className="absolute bottom-2 right-4 p-1.5 bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-separator)] rounded-full text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] shadow-lg transition-all animate-in fade-in zoom-in-90 cursor-pointer z-30"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

export default AgentTimelineStream;
