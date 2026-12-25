import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getOpenRecentShortcutLabel,
  isOpenRecentShortcutEvent,
} from '../src/utils/workspaceShortcuts';

function makeKeyEvent(
  overrides: Partial<KeyboardEvent> & { key: string },
): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  } as KeyboardEvent;
}

describe('workspaceShortcuts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses Ctrl+R on non-macOS platforms', () => {
    vi.stubGlobal('navigator', { platform: 'Win32', userAgent: 'Windows' });
    expect(getOpenRecentShortcutLabel()).toBe('Ctrl+R');
    expect(
      isOpenRecentShortcutEvent(makeKeyEvent({ key: 'r', ctrlKey: true })),
    ).toBe(true);
    expect(
      isOpenRecentShortcutEvent(makeKeyEvent({ key: 'R', ctrlKey: true })),
    ).toBe(true);
    expect(
      isOpenRecentShortcutEvent(
        makeKeyEvent({ key: 'r', ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(false);
    expect(
      isOpenRecentShortcutEvent(
        makeKeyEvent({ key: 'r', ctrlKey: true, altKey: true }),
      ),
    ).toBe(false);
    expect(
      isOpenRecentShortcutEvent(makeKeyEvent({ key: 'r', metaKey: true })),
    ).toBe(false);
  });

  it('uses Control+R (not Cmd+R) on macOS', () => {
    vi.stubGlobal('navigator', {
      platform: 'MacIntel',
      userAgent: 'Macintosh',
    });
    expect(getOpenRecentShortcutLabel()).toBe('⌃R');
    expect(
      isOpenRecentShortcutEvent(makeKeyEvent({ key: 'r', ctrlKey: true })),
    ).toBe(true);
    expect(
      isOpenRecentShortcutEvent(makeKeyEvent({ key: 'r', metaKey: true })),
    ).toBe(false);
    expect(
      isOpenRecentShortcutEvent(
        makeKeyEvent({ key: 'r', ctrlKey: true, metaKey: true }),
      ),
    ).toBe(false);
  });
});
