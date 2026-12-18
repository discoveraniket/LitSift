import type React from 'react';
import { useEffect, useRef } from 'react';
import { Check, Brain, Zap, Sparkles, Flame, Ban } from 'lucide-react';
import type { ThinkingEffort } from '../../types/chat';
import type { ReasoningCapability } from '../../types/agent';

interface ThinkingEffortPopoverProps {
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
    icon: <Ban className="w-3.5 h-3.5 text-[#888888]" />,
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
    icon: <Sparkles className="w-3.5 h-3.5 text-[#58a6ff]" />,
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
        icon: <Ban className="w-3.5 h-3.5 text-[#888888]" />,
      },
      {
        id: 'med',
        label: 'On',
        description: 'Enable model reasoning',
        budget: 'on',
        icon: <Sparkles className="w-3.5 h-3.5 text-[#58a6ff]" />,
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
        icon: <Zap className="w-3.5 h-3.5 text-[#888888]" />,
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
        icon: <Sparkles className="w-3.5 h-3.5 text-[#58a6ff]" />,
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
        icon: <Ban className="w-3.5 h-3.5 text-[#888888]" />,
      },
      {
        id: 'minimal',
        label: 'Minimal',
        description: 'Minimal reasoning effort',
        budget: 'minimal',
        icon: <Zap className="w-3.5 h-3.5 text-[#888888]" />,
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
        icon: <Sparkles className="w-3.5 h-3.5 text-[#58a6ff]" />,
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
  value,
  capability,
  onChange,
  onClose,
}) => {
  const options = getOptionsForCapability(capability);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={popoverRef}
      className="absolute bottom-full mb-2 left-0 w-64 bg-[#1f1f1f] border border-[#333333] rounded-lg shadow-2xl z-50 p-1.5 font-sans animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center space-x-1.5 px-2 py-1.5 border-b border-[#2d2d2d] mb-1">
        <Brain className="w-3.5 h-3.5 text-[#58a6ff]" />
        <span className="text-[11px] font-semibold text-white tracking-wide">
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
                  ? 'bg-[#2a2d2e] text-white font-medium'
                  : 'text-[#cccccc] hover:bg-[#262829] hover:text-white'
              }`}
            >
              <div className="flex items-start space-x-2 min-w-0 flex-1">
                <div className="pt-0.5 flex-shrink-0">{opt.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white">
                      {opt.label}
                    </span>
                    <span className="text-[10px] font-mono text-[#777777] bg-[#161616] px-1 py-0.5 rounded">
                      {opt.budget}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#888888] group-hover:text-[#aaaaaa] leading-tight mt-0.5">
                    {opt.description}
                  </p>
                </div>
              </div>

              {isSelected && (
                <div className="pt-0.5 pl-2 flex-shrink-0 text-[#58a6ff]">
                  <Check className="w-3.5 h-3.5" />
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-1 pt-1.5 border-t border-[#2d2d2d] px-2 text-[10px] text-[#777777] leading-relaxed">
        {capability?.mode === 'toggle'
          ? 'This model supports binary reasoning (On / Off).'
          : capability?.mode === 'level'
            ? 'Configures Gemini 3+ thinkingLevel.'
            : 'Configures reasoning for the active model.'}
      </div>
    </div>
  );
};

export default ThinkingEffortPopover;
