export function isMacPlatform(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    /mac/i.test(navigator.platform || navigator.userAgent)
  );
}

export function getOpenRecentShortcutLabel(): string {
  return isMacPlatform() ? '⌃R' : 'Ctrl+R';
}

export function isOpenRecentShortcutEvent(e: KeyboardEvent): boolean {
  if (e.key.toLowerCase() !== 'r' || e.altKey || e.shiftKey) return false;
  return isMacPlatform() ? e.ctrlKey && !e.metaKey : e.ctrlKey;
}
