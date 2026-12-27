/**
 * Theme Manager for litsift.
 * Persists and applies the active color theme ('dark' | 'light') via
 * `document.documentElement.dataset.theme`.
 */

export type AppTheme = 'dark' | 'light';

export const DEFAULT_APP_THEME: AppTheme = 'dark';
export const THEME_STORAGE_KEY = 'litsift_app_theme';
export const THEME_CHANGE_EVENT = 'litsift_app_theme_changed';

export function getStoredTheme(): AppTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') {
      return raw;
    }
  } catch (err) {
    console.warn('Failed to read theme from localStorage', err);
  }
  return DEFAULT_APP_THEME;
}

export function applyTheme(theme?: AppTheme): void {
  const current = theme ?? getStoredTheme();
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = current;
  }
}

export function saveStoredTheme(theme: AppTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    applyTheme(theme);
    window.dispatchEvent(
      new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }),
    );
  } catch (err) {
    console.warn('Failed to save theme to localStorage', err);
  }
}
