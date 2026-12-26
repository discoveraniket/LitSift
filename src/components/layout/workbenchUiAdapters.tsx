import type {
  MenuEntry as WbMenuEntry,
  TabBarItem,
} from '@discoveraniket/workbench-ui';
import type {
  MenuEntry as ContributionMenuEntry,
  ShellTabItem,
} from '../../types/contributions';
import { SHELL_TONE_TEXT_CLASS, ShellIcon } from './ShellIcon';

/**
 * Maps LitSift's framework-free `MenuEntry[]` descriptors onto
 * `@discoveraniket/workbench-ui`'s `MenuEntry[]` contract.
 * Keeps `src/shell/*.ts` completely decoupled from React and `workbench-ui`.
 */
export function toWorkbenchMenuEntries(
  entries: ContributionMenuEntry[],
): WbMenuEntry[] {
  return entries.map((entry): WbMenuEntry => {
    if (entry.kind === 'heading') {
      return { kind: 'heading', id: entry.id, label: entry.label };
    }

    if (entry.kind === 'separator') {
      return { kind: 'separator', id: entry.id };
    }

    if (entry.kind === 'link') {
      const toneClass = entry.tone ? SHELL_TONE_TEXT_CLASS[entry.tone] : '';
      const monoClass = entry.monospace ? 'font-mono text-[11px]' : '';
      return {
        kind: 'item',
        id: entry.id,
        label: entry.label,
        href: entry.href,
        external: true,
        badge: entry.badge,
        title: entry.tooltip,
        icon: entry.icon ? (
          <ShellIcon
            name={entry.icon}
            tone={entry.iconTone}
            className="w-3.5 h-3.5"
          />
        ) : undefined,
        className:
          [toneClass, monoClass].filter(Boolean).join(' ') || undefined,
      };
    }

    const isDanger = entry.tone === 'danger';
    const extraToneClass =
      !isDanger && entry.tone && entry.tone !== 'default'
        ? SHELL_TONE_TEXT_CLASS[entry.tone]
        : '';

    return {
      kind: 'item',
      id: entry.id,
      label: entry.label,
      icon: entry.icon ? (
        <ShellIcon
          name={entry.icon}
          tone={entry.iconTone}
          className="w-3.5 h-3.5"
        />
      ) : undefined,
      trailingIcon: entry.trailingIcon ? (
        <ShellIcon
          name={entry.trailingIcon}
          tone={entry.trailingIconTone}
          className="w-3 h-3"
        />
      ) : undefined,
      shortcut: entry.shortcut,
      badge: entry.badge,
      title: entry.tooltip,
      checked: entry.checked,
      disabled: entry.disabled,
      tone: isDanger ? 'danger' : 'default',
      hoverTone: entry.hoverTone,
      className: extraToneClass || undefined,
      onSelect: entry.onSelect,
    };
  });
}

/**
 * Maps LitSift's framework-free `ShellTabItem[]` descriptors onto
 * `@discoveraniket/workbench-ui`'s `TabBarItem[]` contract.
 */
export function toWorkbenchTabItems(tabs: ShellTabItem[]): TabBarItem[] {
  return tabs.map((tab) => {
    const classNames: string[] = [];
    if (tab.italic) classNames.push('litsift-tab-italic');
    if (tab.deleted) classNames.push('litsift-tab-deleted');

    return {
      id: tab.id,
      label: tab.label,
      icon: tab.icon ? (
        <ShellIcon
          name={tab.icon}
          tone={tab.iconTone}
          size={15}
          className={
            tab.icon === 'brand-logo' ? 'flex-shrink-0' : 'w-3.5 h-3.5'
          }
        />
      ) : undefined,
      closable: tab.closable,
      dirty: tab.dirty,
      title: tab.tooltip,
      suffix: tab.deleted ? (
        <span className="litsift-tab-deleted-suffix">(deleted)</span>
      ) : undefined,
      className: classNames.join(' ') || undefined,
    };
  });
}
