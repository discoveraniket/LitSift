import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import { useChat } from '../../hooks/useChat';
import { useAgent } from '../../hooks/useAgent';
import { useContextStaging } from '../../hooks/useContextStaging';
import type {
  ChatMessage,
  TimelineTurn,
  ThinkingEffort,
} from '../../types/chat';
import {
  getStoredThinkingEffort,
  setStoredThinkingEffort,
  THINKING_EFFORT_CHANGE_EVENT,
} from '../../services/modelConfigService';
import { ChatHeader } from './ChatHeader';
import { ChatHistoryDrawer } from './ChatHistoryDrawer';
import { AgentTimelineStream } from './AgentTimelineStream';
import { ChatPromptInput } from './ChatPromptInput';
import { CHAT_RUN_PROMPT_EVENT } from '../../services/quickExtractService';

import type { ToolExecutionContext } from '../../agent/tools/registry';

interface ChatContainerProps {
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onClose: () => void;
  messages?: (ChatMessage | TimelineTurn)[];
  isLoading?: boolean;
  onSendMessage?: (content: string) => void;
  onNewChat?: () => void;
  selectedModelName?: string;
  onSelectModel?: () => void;
  toolContext?: ToolExecutionContext;
  onAgentBusyChange?: (isBusy: boolean) => void;
}

export const ChatContainer: React.FC<ChatContainerProps> = ({
  isMaximized = false,
  onToggleMaximize,
  onClose,
  messages: externalMessages,
  isLoading: externalIsLoading,
  onSendMessage,
  onNewChat,
  selectedModelName,
  onSelectModel,
  toolContext,
  onAgentBusyChange,
}) => {
  const [inputPrompt, setInputPrompt] = useState('');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>(
    getStoredThinkingEffort,
  );
  const chatHook = useChat();
  const agentHook = useAgent({ context: toolContext, thinkingEffort });
  const contextStaging = useContextStaging({
    toolContext,
    modelTarget: chatHook.selectedModelTarget,
  });

  useEffect(() => {
    const handleEffortChange = (e: Event) => {
      const custom = e as CustomEvent<ThinkingEffort>;
      if (custom.detail) {
        setThinkingEffort(custom.detail);
      } else {
        setThinkingEffort(getStoredThinkingEffort());
      }
    };
    window.addEventListener(THINKING_EFFORT_CHANGE_EVENT, handleEffortChange);
    return () =>
      window.removeEventListener(
        THINKING_EFFORT_CHANGE_EVENT,
        handleEffortChange,
      );
  }, []);

  const handleEffortChange = (newEffort: ThinkingEffort) => {
    setThinkingEffort(newEffort);
    setStoredThinkingEffort(newEffort);
  };

  const messages = externalMessages ?? chatHook.messages;
  const isLoading =
    externalIsLoading ?? (chatHook.isLoading || agentHook.isAgentExecuting);

  useEffect(() => {
    onAgentBusyChange?.(isLoading);
    return () => {
      onAgentBusyChange?.(false);
    };
  }, [isLoading, onAgentBusyChange]);

  // Listen for external agent intervention prompts (e.g. Ask Agent on extraction error)
  useEffect(() => {
    const handleRunPrompt = (e: Event) => {
      const prompt = (
        e as CustomEvent<{ prompt?: string }>
      ).detail?.prompt?.trim();
      if (!prompt || isLoading) return;
      if (onSendMessage) {
        onSendMessage(prompt);
      } else {
        void chatHook.sendAgentMessage(
          prompt,
          agentHook.executeAgentTurn,
          thinkingEffort,
          contextStaging.buildContextForTurn,
        );
      }
    };
    window.addEventListener(CHAT_RUN_PROMPT_EVENT, handleRunPrompt);
    return () =>
      window.removeEventListener(CHAT_RUN_PROMPT_EVENT, handleRunPrompt);
  }, [
    isLoading,
    onSendMessage,
    chatHook,
    agentHook.executeAgentTurn,
    thinkingEffort,
    contextStaging.buildContextForTurn,
  ]);

  const handleSubmit = () => {
    const text = inputPrompt.trim();
    if (!text || isLoading) return;

    if (onSendMessage) {
      onSendMessage(text);
    } else {
      void chatHook.sendAgentMessage(
        text,
        agentHook.executeAgentTurn,
        thinkingEffort,
        contextStaging.buildContextForTurn,
      );
    }
    setInputPrompt('');
  };

  const handleReset = () => {
    if (onNewChat) {
      onNewChat();
    } else {
      chatHook.newChat();
    }
  };

  const currentPresetId = chatHook.selectedPresetId;
  const modelLabel = selectedModelName ?? chatHook.selectedModelTarget.name;

  const handleSelectModel = (presetId: string) => {
    if (onSelectModel) {
      onSelectModel();
    }
    chatHook.setSelectedModel(presetId);
  };

  const handleSelectChip = (chip: string) => {
    setInputPrompt(chip);
  };

  const handleExportMarkdown = () => {
    const lines: string[] = [`# ${chatHook.sessionTitle}\n`];
    for (const m of messages) {
      if (m.role === 'user' || m.kind === 'user') {
        lines.push(
          `### Researcher (${new Date(m.timestamp).toLocaleTimeString()})\n${m.prompt || m.content}\n`,
        );
      } else {
        lines.push(`### LitSift Agent\n${m.content}\n`);
      }
    }
    const blob = new Blob([lines.join('\n')], {
      type: 'text/markdown;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${chatHook.sessionTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full h-full bg-[var(--vs-bg-surface)] flex flex-col relative z-10 font-sans overflow-hidden">
      {/* 1. Header with dynamic session title, rename, more actions & panel controls */}
      <ChatHeader
        sessionTitle={chatHook.sessionTitle}
        isHistoryOpen={isHistoryOpen}
        historyButtonRef={historyButtonRef}
        onToggleHistory={() => setIsHistoryOpen((prev) => !prev)}
        onCloseHistory={() => setIsHistoryOpen(false)}
        historyDrawer={
          <ChatHistoryDrawer
            isOpen={isHistoryOpen}
            anchorRef={historyButtonRef}
            onClose={() => setIsHistoryOpen(false)}
            sessions={chatHook.sessions}
            activeSessionId={chatHook.activeSessionId}
            onSelectSession={chatHook.switchSession}
            onDeleteSession={chatHook.deleteSession}
            onRenameSession={chatHook.renameSession}
          />
        }
        isMaximized={isMaximized}
        onToggleMaximize={onToggleMaximize}
        onClose={onClose}
        onNewChat={handleReset}
        onRenameTitle={(newTitle) =>
          chatHook.renameSession(chatHook.activeSessionId, newTitle)
        }
        onClearThread={chatHook.clearCurrentSession}
        onExportMarkdown={handleExportMarkdown}
      />

      {/* 2. Action Timeline Stream */}
      <AgentTimelineStream
        turns={messages}
        isLoading={isLoading}
        onSelectChip={handleSelectChip}
        onDeleteTurn={chatHook.deleteMessage}
        onEmptyStateAction={() =>
          setInputPrompt(
            'What literature do we currently have in this workspace?',
          )
        }
      />

      {/* 3. Bottom Floating Prompt Box with controls */}
      <ChatPromptInput
        value={inputPrompt}
        onChange={setInputPrompt}
        onSubmit={handleSubmit}
        onStop={() => {
          agentHook.abortExecution();
        }}
        isLoading={isLoading}
        selectedModelId={currentPresetId}
        selectedModelName={modelLabel}
        onSelectModel={handleSelectModel}
        thinkingEffort={thinkingEffort}
        onChangeThinkingEffort={handleEffortChange}
        stagedItems={contextStaging.stagedItems}
        availableContextItems={contextStaging.availableItems}
        hasContextOverrides={contextStaging.hasOverrides}
        onToggleContextMode={contextStaging.setItemMode}
        onExcludeContextItem={(itemId) =>
          contextStaging.setItemExcluded(itemId, true)
        }
        onAddManualContextItem={(item) =>
          void contextStaging.addManualItem(item)
        }
        onReenableContextItem={(itemId) =>
          contextStaging.setItemExcluded(itemId, false)
        }
        onResetContextOverrides={contextStaging.resetOverrides}
      />
    </div>
  );
};

export default ChatContainer;
