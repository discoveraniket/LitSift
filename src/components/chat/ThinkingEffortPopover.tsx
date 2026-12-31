import type React from 'react';
import { Check, Brain, Zap, Sparkles, Flame, Ban } from 'lucide-react';
import type { ThinkingEffort } from '../../types/chat';
import type { ReasoningCapability } from '../../types/agent';

import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface ThinkingEffortPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  value: ThinkingEffort;
  capability?: ReasoningCapability;
  onChange: (effort: ThinkingEffort) => void;
  onClose: () => void;
}

interface EffortOption {
  id: ThinkingEffort;
  label: string;
  description: string;
  budget: string;
  icon: React.ReactNode;
}

const EFFORT_OPTIONS: EffortOption[] = [
  {
    id: 'off',
    label: 'Off',
    description: 'No internal thinking · Instant responses',
    budget: '0 tokens',
    icon: <Ban className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />,
  },
  {
    id: 'low',
    label: 'Low',
    description: 'Quick deductions & fast responses',
    budget: '1,024 tokens',
    icon: <Zap className="w-3.5 h-3.5 text-amber-400" />,
  },
  {
    id: 'med',
    label: 'Medium',
    description: 'Balanced reasoning & synthesis (Default)',
    budget: '2,048 tokens',
    icon: <Sparkles className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />,
  },
  {
    id: 'high',
    label: 'High',
    description: 'Deep multi-step logic & mathematical proof',
    budget: '8,192 tokens',
    icon: <Flame className="w-3.5 h-3.5 text-rose-400" />,
  },
];

function getOptionsForCapability(
  capability?: ReasoningCapability,
): EffortOption[] {
  const mode = capability?.mode ?? 'budget';
  if (mode === 'toggle') {
    return [
      {
        id: 'off',
        label: 'Off',
        description: 'Disable internal thinking · Direct responses',
        budget: 'off',
        icon: <Ban className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />,
      },
      {
        id: 'med',
        label: 'On',
        description: 'Enable model reasoning',
        budget: 'on',
        icon: <Sparkles className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />,
      },
    ];
  }
  if (mode === 'level') {
    return [
      {
        id: 'off',
        label: 'Minimal',
        description: 'Minimal reasoning · Fastest Gemini 3+ response',
        budget: 'MINIMAL',
        icon: <Zap className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />,
      },
      {
        id: 'low',
        label: 'Low',
        description: 'Quick deductions & fast responses',
        budget: 'LOW',
        icon: <Zap className="w-3.5 h-3.5 text-amber-400" />,
      },
      {
        id: 'med',
        label: 'Medium',
        description: 'Balanced reasoning & synthesis (Default)',
        budget: 'MEDIUM',
        icon: <Sparkles className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />,
      },
      {
        id: 'high',
        label: 'High',
        description: 'Deep multi-step logic & synthesis',
        budget: 'HIGH',
        icon: <Flame className="w-3.5 h-3.5 text-rose-400" />,
      },
    ];
  }
  if (mode === 'effort') {
    return [
      {
        id: 'none',
        label: 'None',
        description: 'Disable reasoning (none)',
        budget: 'none',
        icon: <Ban className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />,
      },
      {
        id: 'minimal',
        label: 'Minimal',
        description: 'Minimal reasoning effort',
        budget: 'minimal',
        icon: <Zap className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />,
      },
      {
        id: 'low',
        label: 'Low',
        description: 'Light reasoning effort',
        budget: 'low',
        icon: <Zap className="w-3.5 h-3.5 text-amber-400" />,
      },
      {
        id: 'medium',
        label: 'Medium',
        description: 'Balanced reasoning effort',
        budget: 'medium',
        icon: <Sparkles className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />,
      },
      {
        id: 'high',
        label: 'High',
        description: 'Deep reasoning effort',
        budget: 'high',
        icon: <Flame className="w-3.5 h-3.5 text-rose-400" />,
      },
      {
        id: 'xhigh',
        label: 'XHigh',
        description: 'Maximum reasoning effort',
        budget: 'xhigh',
        icon: <Flame className="w-3.5 h-3.5 text-rose-500" />,
      },
    ];
  }
  return EFFORT_OPTIONS;
}

export const ThinkingEffortPopover: React.FC<ThinkingEffortPopoverProps> = ({
  isOpen,
  anchorRef,
  value,
  capability,
  onChange,
  onClose,
}) => {
  const options = getOptionsForCapability(capability);

  return (
    <FloatingSurface
      isOpen={isOpen}
      anchorRef={anchorRef}
      placement="top-start"
      offset={6}
      onClose={onClose}
      ariaLabel="Thinking Effort"
      className="w-64 max-w-[calc(100vw-16px)] max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain p-1.5 text-xs text-[var(--vs-fg-primary)] select-none"
    >
      <div className="flex items-center space-x-1.5 px-2 py-1.5 border-b border-[var(--vs-border-subtle)] mb-1">
        <Brain className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
        <span className="text-[11px] font-semibold text-[var(--vs-fg-active)] tracking-wide">
          Thinking Effort & Budget
        </span>
      </div>

      <div className="space-y-0.5">
        {options.map((opt) => {
          const isSelected =
            capability?.mode === 'toggle'
              ? opt.id === 'off'
                ? value === 'off'
                : value !== 'off'
              : value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                onChange(opt.id);
                onClose();
              }}
              className={`w-full flex items-start justify-between px-2.5 py-2 rounded text-left transition-colors cursor-pointer text-xs group ${
                isSelected
                  ? 'bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] font-medium'
                  : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] hover:text-[var(--vs-fg-active)]'
              }`}
            >
              <div className="flex items-start space-x-2 min-w-0 flex-1">
                <div className="pt-0.5 flex-shrink-0">{opt.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--vs-fg-active)]">
                      {opt.label}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--vs-fg-muted)] bg-[var(--vs-bg-workbench)] px-1 py-0.5 rounded">
                      {opt.budget}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-primary)] leading-tight mt-0.5">
                    {opt.description}
                  </p>
                </div>
              </div>

              {isSelected && (
                <div className="pt-0.5 pl-2 flex-shrink-0 text-[var(--vs-fg-info)]">
                  <Check className="w-3.5 h-3.5" />
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-1 pt-1.5 border-t border-[var(--vs-border-subtle)] px-2 text-[10px] text-[var(--vs-fg-muted)] leading-relaxed">
        {capability?.mode === 'toggle'
          ? 'This model supports binary reasoning (On / Off).'
          : capability?.mode === 'level'
            ? 'Configures Gemini 3+ thinkingLevel.'
            : 'Configures reasoning for the active model.'}
      </div>
    </FloatingSurface>
  );
};

export default ThinkingEffortPopover;
