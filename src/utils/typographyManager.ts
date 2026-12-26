/**
 * Typography & Interface Scaling Manager for litsift.
 * Manages global font family and workbench scaling across the application.
 */

import { savePortableSetting } from '../services/workspaceStateService';

export type GlobalFontFamily = 'system' | 'inter' | 'serif' | 'mono';
export type GlobalFontSizeScale = 'small' | 'medium' | 'large' | 'xlarge';

export interface GlobalTypographyPreferences {
  fontFamily: GlobalFontFamily;
  fontSizeScale: GlobalFontSizeScale;
}

export const FONT_FAMILY_STACKS: Record<GlobalFontFamily, string> = {
  system:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  inter:
    '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
};

export const FONT_SIZE_SCALES: Record<
  GlobalFontSizeScale,
  {
    rootFontSize: string;
    scaleFactor: number;
    zoom: number;
    label: string;
    desc: string;
  }
> = {
  small: {
    rootFontSize: '14px',
    scaleFactor: 0.875,
    zoom: 0.875,
    label: 'Compact',
    desc: 'Compact font scaling (14px baseline)',
  },
  medium: {
    rootFontSize: '16px',
    scaleFactor: 1.0,
    zoom: 1.0,
    label: 'Default',
    desc: 'Standard baseline (16px baseline)',
  },
  large: {
    rootFontSize: '18px',
    scaleFactor: 1.125,
    zoom: 1.125,
    label: 'Comfortable',
    desc: 'Comfortable font scaling (18px baseline)',
  },
  xlarge: {
    rootFontSize: '20px',
    scaleFactor: 1.25,
    zoom: 1.25,
    label: 'Expanded',
    desc: 'Expanded font scaling (20px baseline)',
  },
};

export const DEFAULT_GLOBAL_TYPOGRAPHY: GlobalTypographyPreferences = {
  fontFamily: 'system',
  fontSizeScale: 'medium',
};

export const GLOBAL_TYPOGRAPHY_STORAGE_KEY = 'litsift_global_typography';
export const GLOBAL_TYPOGRAPHY_CHANGE_EVENT =
  'litsift_global_typography_changed';

/**
 * Retrieves stored global typography preferences from localStorage with fallback to default.
 */
export function getStoredGlobalTypography(): GlobalTypographyPreferences {
  try {
    const raw = localStorage.getItem(GLOBAL_TYPOGRAPHY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fontFamily:
          parsed.fontFamily in FONT_FAMILY_STACKS
            ? parsed.fontFamily
            : DEFAULT_GLOBAL_TYPOGRAPHY.fontFamily,
        fontSizeScale:
          parsed.fontSizeScale in FONT_SIZE_SCALES
            ? parsed.fontSizeScale
            : DEFAULT_GLOBAL_TYPOGRAPHY.fontSizeScale,
      };
    }
  } catch (err) {
    console.warn('Failed to read global typography from localStorage', err);
  }
  return DEFAULT_GLOBAL_TYPOGRAPHY;
}

/**
 * Applies the typography styles directly to documentElement and body.
 */
export function applyGlobalTypography(
  prefs?: GlobalTypographyPreferences,
): void {
  const current = prefs || getStoredGlobalTypography();
  const fontStack =
    FONT_FAMILY_STACKS[current.fontFamily] || FONT_FAMILY_STACKS.system;
  const scale =
    FONT_SIZE_SCALES[current.fontSizeScale] || FONT_SIZE_SCALES.medium;

  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty(
      '--litsift-global-font-family',
      fontStack,
    );
    document.documentElement.style.setProperty('--vs-font-ui', fontStack);
    document.documentElement.style.setProperty(
      '--litsift-font-scale',
      String(scale.scaleFactor),
    );
    if (document.body) {
      document.body.style.fontFamily = fontStack;
    }
    // Completely clear any legacy zoom styling that shrinks/overflows full-viewport SPA bounds
    (document.documentElement.style as unknown as { zoom: string }).zoom = '';
    // Set root font size so all rem-based typography scales non-destructively
    document.documentElement.style.fontSize = scale.rootFontSize;
  }
}

/**
 * Persists global typography preferences to localStorage, applies them to the DOM,
 * and broadcasts an update event.
 */
export function saveStoredGlobalTypography(
  prefs: GlobalTypographyPreferences,
): void {
  try {
    localStorage.setItem(GLOBAL_TYPOGRAPHY_STORAGE_KEY, JSON.stringify(prefs));
    void savePortableSetting('globalTypography', prefs).catch((err: unknown) =>
      console.warn('Could not save portable typography preferences:', err),
    );
    applyGlobalTypography(prefs);
    window.dispatchEvent(
      new CustomEvent(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, { detail: prefs }),
    );
  } catch (err) {
    console.warn('Failed to save global typography to localStorage', err);
  }
}
