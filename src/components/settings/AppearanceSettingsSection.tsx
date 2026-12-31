import type React from 'react';
import { useState, useEffect } from 'react';
import {
  useWorkbenchTheme,
  type ThemeMode,
} from '@discoveraniket/workbench-ui';
import { Type, Columns, Sun, Moon, Monitor } from 'lucide-react';
import {
  DEFAULT_THEME_MODE,
  THEME_STORAGE_KEY,
} from '../../utils/themeManager';
import {
  getStoredGlobalTypography,
  saveStoredGlobalTypography,
  type GlobalTypographyPreferences,
  GLOBAL_TYPOGRAPHY_CHANGE_EVENT,
  FONT_SIZE_SCALES,
} from '../../utils/typographyManager';
import { savePortableSetting } from '../../services/workspaceStateService';

export type ColumnWidth = 'normal' | 'wide';

export interface ReaderPreferences {
  columnWidth: ColumnWidth;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  columnWidth: 'normal',
};

export const SETTINGS_CHANGE_EVENT = 'litsift_reader_preferences_changed';

export function getStoredReaderPreferences(): ReaderPreferences {
  try {
    const raw = localStorage.getItem('litsift_reader_preferences');
    if (raw) return { ...DEFAULT_READER_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    // fallback
  }
  return DEFAULT_READER_PREFERENCES;
}

export function saveStoredReaderPreferences(prefs: ReaderPreferences): void {
  try {
    localStorage.setItem('litsift_reader_preferences', JSON.stringify(prefs));
    void savePortableSetting('readerPreferences', prefs).catch((err: unknown) =>
      console.warn('Could not save portable reader preferences:', err),
    );
    window.dispatchEvent(
      new CustomEvent(SETTINGS_CHANGE_EVENT, { detail: prefs }),
    );
  } catch (e) {
    console.warn('Failed to save reader preferences', e);
  }
}

interface AppearanceSettingsSectionProps {
  onFeedback: (msg: string) => void;
}

export const AppearanceSettingsSection: React.FC<
  AppearanceSettingsSectionProps
> = ({ onFeedback }) => {
  const [globalTypography, setGlobalTypography] =
    useState<GlobalTypographyPreferences>(getStoredGlobalTypography);
  const [readerPrefs, setReaderPrefs] = useState<ReaderPreferences>(
    getStoredReaderPreferences,
  );
  const { mode, setMode } = useWorkbenchTheme({
    defaultMode: DEFAULT_THEME_MODE,
    storageKey: THEME_STORAGE_KEY,
  });

  useEffect(() => {
    const handleTypo = () => setGlobalTypography(getStoredGlobalTypography());
    const handleReader = () => setReaderPrefs(getStoredReaderPreferences());
    window.addEventListener(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, handleTypo);
    window.addEventListener(SETTINGS_CHANGE_EVENT, handleReader);
    return () => {
      window.removeEventListener(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, handleTypo);
      window.removeEventListener(SETTINGS_CHANGE_EVENT, handleReader);
    };
  }, []);

  const handleSelectTheme = (next: ThemeMode) => {
    setMode(next);
    const label =
      next === 'light' ? 'Light' : next === 'dark' ? 'Dark' : 'System';
    onFeedback(`Switched to ${label} theme`);
  };

  const updateGlobalTypography = <K extends keyof GlobalTypographyPreferences>(
    key: K,
    value: GlobalTypographyPreferences[K],
  ) => {
    const updated = { ...globalTypography, [key]: value };
    setGlobalTypography(updated);
    saveStoredGlobalTypography(updated);
    onFeedback('Typography settings updated');
  };

  const updateReaderPref = <K extends keyof ReaderPreferences>(
    key: K,
    value: ReaderPreferences[K],
  ) => {
    const updated = { ...readerPrefs, [key]: value };
    setReaderPrefs(updated);
    saveStoredReaderPreferences(updated);
    onFeedback('Reader column width updated');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center space-x-2 pb-1 border-b border-[var(--vs-border-subtle)]">
        <Type className="w-4 h-4 text-[var(--vs-fg-info)]" />
        <h2 className="text-xs font-semibold text-[var(--vs-fg-active)] uppercase tracking-wider font-mono">
          Interface & Reading Appearance
        </h2>
      </div>

      {/* Color Theme Toggle */}
      <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded-md p-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[var(--vs-fg-active)]">
            Color Theme
          </div>
          <div className="text-[11px] text-[var(--vs-fg-muted)] mt-0.5">
            Switch between the Dark, Light, and System workbench themes.
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-md bg-[var(--vs-bg-editor)] border border-[var(--vs-border-subtle)]">
          <button
            type="button"
            onClick={() => handleSelectTheme('dark')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer transition-colors ${
              mode === 'dark'
                ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTheme('light')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer transition-colors ${
              mode === 'light'
                ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTheme('system')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer transition-colors ${
              mode === 'system'
                ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>System</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Font Size Scale */}
        <div className="p-3.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--vs-fg-active)]">
              Global Font Size
            </span>
            <span className="text-[10px] font-mono text-[var(--vs-fg-muted)]">
              {FONT_SIZE_SCALES[globalTypography.fontSizeScale]?.rootFontSize ||
                '16px'}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-0.5 bg-[var(--vs-bg-surface)] rounded-md border border-[var(--vs-border-subtle)]">
            {(['small', 'medium', 'large', 'xlarge'] as const).map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => updateGlobalTypography('fontSizeScale', scale)}
                className={`py-1 text-center rounded text-[11px] transition-colors cursor-pointer capitalize ${
                  globalTypography.fontSizeScale === scale
                    ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                    : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                }`}
              >
                {scale === 'small'
                  ? '14px'
                  : scale === 'medium'
                    ? '16px'
                    : scale === 'large'
                      ? '18px'
                      : '20px'}
              </button>
            ))}
          </div>
        </div>

        {/* Font Family */}
        <div className="p-3.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] space-y-2">
          <span className="text-xs font-medium text-[var(--vs-fg-active)] block">
            Font Family
          </span>
          <div className="grid grid-cols-4 gap-1 p-0.5 bg-[var(--vs-bg-surface)] rounded-md border border-[var(--vs-border-subtle)]">
            {(
              [
                ['system', 'System'],
                ['inter', 'Inter'],
                ['serif', 'Serif'],
                ['mono', 'Mono'],
              ] as const
            ).map(([family, label]) => (
              <button
                key={family}
                type="button"
                onClick={() => updateGlobalTypography('fontFamily', family)}
                className={`py-1 text-center rounded text-[11px] transition-colors cursor-pointer ${
                  globalTypography.fontFamily === family
                    ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                    : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Reading Column Width */}
        <div className="p-3.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] space-y-2 md:col-span-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Columns className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
              <span className="text-xs font-medium text-[var(--vs-fg-active)]">
                Reader Column Width
              </span>
            </div>
            <span className="text-[10.5px] font-mono text-[var(--vs-fg-muted)]">
              {readerPrefs.columnWidth === 'normal' ? '768px' : '1024px'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-0.5 bg-[var(--vs-bg-surface)] rounded-md border border-[var(--vs-border-subtle)]">
            <button
              type="button"
              onClick={() => updateReaderPref('columnWidth', 'normal')}
              className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                readerPrefs.columnWidth === 'normal'
                  ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                  : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
              }`}
            >
              Normal (768px)
            </button>
            <button
              type="button"
              onClick={() => updateReaderPref('columnWidth', 'wide')}
              className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                readerPrefs.columnWidth === 'wide'
                  ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)] font-medium'
                  : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
              }`}
            >
              Wide (1024px)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppearanceSettingsSection;
