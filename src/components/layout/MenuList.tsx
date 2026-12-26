import type React from 'react';
import type { MenuEntry } from '../../types/contributions';
import {
  MENU_DIVIDER_CLASS,
  MENU_HEADING_CLASS,
  MENU_ITEM_CLASS,
} from './FloatingMenu';
import { SHELL_TONE_TEXT_CLASS, ShellIcon } from './ShellIcon';

export interface MenuListProps {
  entries: MenuEntry[];
  onClose?: () => void;
}

/**
 * Single shared menu content renderer consuming pure `MenuEntry[]` descriptors.
 * Replaces duplicated raw `<button role="menuitem">` trees across the workbench.
 * Future `vs-ui` integration swaps this adapter for `OverflowMenu` / `ContextMenu`.
 */
export const MenuList: React.FC<MenuListProps> = ({ entries, onClose }) => {
  return (
    <>
      {entries.map((entry) => {
        if (entry.kind === 'separator') {
          return <hr key={entry.id} className={MENU_DIVIDER_CLASS} />;
        }

        if (entry.kind === 'heading') {
          return (
            <div key={entry.id} className={MENU_HEADING_CLASS}>
              {entry.label}
            </div>
          );
        }

        if (entry.kind === 'link') {
          const toneClass = entry.tone ? SHELL_TONE_TEXT_CLASS[entry.tone] : '';
          return (
            <a
              key={entry.id}
              role="menuitem"
              href={entry.href}
              target="_blank"
              rel="noopener noreferrer"
              title={entry.tooltip}
              onClick={() => onClose?.()}
              className={`${MENU_ITEM_CLASS} justify-between ${toneClass}`}
            >
              <span className="flex items-center space-x-2 truncate mr-2">
                {entry.icon && (
                  <ShellIcon
                    name={entry.icon}
                    tone={entry.iconTone}
                    className="w-3.5 h-3.5 flex-shrink-0"
                  />
                )}
                {entry.badge && (
                  <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#1e1e1e] border border-[#333333] text-[#8b949e]">
                    {entry.badge}
                  </span>
                )}
                <span
                  className={`truncate ${entry.monospace ? 'font-mono text-[11px]' : 'font-medium'}`}
                >
                  {entry.label}
                </span>
              </span>
              <ShellIcon
                name="external-link"
                className="w-3 h-3 flex-shrink-0 opacity-70"
              />
            </a>
          );
        }

        const toneClass = entry.tone ? SHELL_TONE_TEXT_CLASS[entry.tone] : '';
        const hoverClass =
          entry.hoverTone === 'danger'
            ? 'hover:bg-[#d9534f] hover:text-white'
            : '';

        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            title={entry.tooltip}
            onClick={() => {
              if (entry.disabled) return;
              onClose?.();
              entry.onSelect();
            }}
            className={`${MENU_ITEM_CLASS} justify-between ${toneClass} ${hoverClass}`}
          >
            <span className="flex items-center space-x-2 truncate">
              {entry.icon && (
                <ShellIcon
                  name={entry.icon}
                  tone={entry.iconTone}
                  className="w-3.5 h-3.5 flex-shrink-0"
                />
              )}
              <span className={entry.checked ? 'font-medium' : undefined}>
                {entry.label}
              </span>
            </span>
            <span className="flex items-center space-x-2 ml-4 flex-shrink-0">
              {entry.shortcut && (
                <span className="text-[10px] opacity-70">{entry.shortcut}</span>
              )}
              {entry.checked && (
                <ShellIcon
                  name="check"
                  tone="info"
                  className="w-3.5 h-3.5 flex-shrink-0"
                />
              )}
              {entry.trailingIcon && (
                <ShellIcon
                  name={entry.trailingIcon}
                  tone={entry.trailingIconTone}
                  className="w-3 h-3 flex-shrink-0"
                />
              )}
            </span>
          </button>
        );
      })}
    </>
  );
};
