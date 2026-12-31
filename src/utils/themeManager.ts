import {
  applyWorkbenchTheme,
  resolveTheme,
  type ThemeMode,
} from '@discoveraniket/workbench-ui';

export const DEFAULT_THEME_MODE: ThemeMode = 'dark';
export const THEME_STORAGE_KEY = 'litsift_app_theme';

export function readStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_THEME_MODE;
}

export function applyStoredWorkbenchTheme(): void {
  applyWorkbenchTheme(resolveTheme(readStoredThemeMode()));
}
