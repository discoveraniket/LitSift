/**
 * Typography & Interface Scaling Manager for LitSift2.
 * Manages global font family and workbench scaling across the application.
 */

export type GlobalFontFamily = 'sans' | 'inter' | 'serif' | 'mono';
export type GlobalFontSizeScale = 'small' | 'medium' | 'large' | 'xlarge';

export interface GlobalTypographyPreferences {
  fontFamily: GlobalFontFamily;
  fontSizeScale: GlobalFontSizeScale;
}

export const FONT_FAMILY_STACKS: Record<GlobalFontFamily, string> = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  inter: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
};

export const FONT_SIZE_SCALES: Record<GlobalFontSizeScale, { zoom: number; label: string; desc: string }> = {
  small: { zoom: 0.9, label: 'Compact', desc: '90% scaling for dense displays' },
  medium: { zoom: 1.0, label: 'Default', desc: '100% standard baseline' },
  large: { zoom: 1.1, label: 'Comfortable', desc: '110% enhanced readability' },
  xlarge: { zoom: 1.2, label: 'Expanded', desc: '120% high-res & accessibility scale' },
};

export const DEFAULT_GLOBAL_TYPOGRAPHY: GlobalTypographyPreferences = {
  fontFamily: 'sans',
  fontSizeScale: 'medium',
};

export const GLOBAL_TYPOGRAPHY_STORAGE_KEY = 'litsift_global_typography';
export const GLOBAL_TYPOGRAPHY_CHANGE_EVENT = 'litsift_global_typography_changed';

/**
 * Retrieves stored global typography preferences from localStorage with fallback to default.
 */
export function getStoredGlobalTypography(): GlobalTypographyPreferences {
  try {
    const raw = localStorage.getItem(GLOBAL_TYPOGRAPHY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fontFamily: parsed.fontFamily in FONT_FAMILY_STACKS ? parsed.fontFamily : DEFAULT_GLOBAL_TYPOGRAPHY.fontFamily,
        fontSizeScale: parsed.fontSizeScale in FONT_SIZE_SCALES ? parsed.fontSizeScale : DEFAULT_GLOBAL_TYPOGRAPHY.fontSizeScale,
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
export function applyGlobalTypography(prefs?: GlobalTypographyPreferences): void {
  const current = prefs || getStoredGlobalTypography();
  const fontStack = FONT_FAMILY_STACKS[current.fontFamily] || FONT_FAMILY_STACKS.sans;
  const scale = FONT_SIZE_SCALES[current.fontSizeScale] || FONT_SIZE_SCALES.medium;

  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--litsift-global-font-family', fontStack);
    if (document.body) {
      document.body.style.fontFamily = fontStack;
    }
    // Set zoom on documentElement to proportionally scale all workbench elements
    (document.documentElement.style as unknown as { zoom: string }).zoom = String(scale.zoom);
  }
}

/**
 * Persists global typography preferences to localStorage, applies them to the DOM,
 * and broadcasts an update event.
 */
export function saveStoredGlobalTypography(prefs: GlobalTypographyPreferences): void {
  try {
    localStorage.setItem(GLOBAL_TYPOGRAPHY_STORAGE_KEY, JSON.stringify(prefs));
    applyGlobalTypography(prefs);
    window.dispatchEvent(new CustomEvent(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, { detail: prefs }));
  } catch (err) {
    console.warn('Failed to save global typography to localStorage', err);
  }
}
