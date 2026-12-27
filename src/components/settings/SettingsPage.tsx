import type React from 'react';
import { useState } from 'react';
import { Settings, Cpu, Type, RotateCcw } from 'lucide-react';
import { UnifiedModelSettings } from './UnifiedModelSettings';
import { setStatusBarMessage } from '../../services/statusService';
import {
  AppearanceSettingsSection,
  type ColumnWidth,
  type ReaderPreferences,
  DEFAULT_READER_PREFERENCES,
  SETTINGS_CHANGE_EVENT,
  getStoredReaderPreferences,
  saveStoredReaderPreferences,
} from './AppearanceSettingsSection';
import {
  saveStoredGlobalTypography,
  DEFAULT_GLOBAL_TYPOGRAPHY,
} from '../../utils/typographyManager';
import { saveSkipForkConfirm } from '../../utils/sessionManager';

export type { ColumnWidth, ReaderPreferences };
export {
  DEFAULT_READER_PREFERENCES,
  SETTINGS_CHANGE_EVENT,
  getStoredReaderPreferences,
  saveStoredReaderPreferences,
};

type SettingsTab = 'models' | 'appearance';

export const SettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('models');

  const showFeedback = (msg: string) => {
    setStatusBarMessage(msg);
  };

  const handleResetDefaults = () => {
    saveStoredReaderPreferences(DEFAULT_READER_PREFERENCES);
    saveStoredGlobalTypography(DEFAULT_GLOBAL_TYPOGRAPHY);
    saveSkipForkConfirm(false);
    showFeedback('Preferences reset to default values');
  };

  return (
    <div className="min-h-full bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] font-sans select-none">
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        {/* Header Bar */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--vs-border-subtle)]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--vs-bg-tabbar)] border border-[var(--vs-border-separator)] flex items-center justify-center text-[var(--vs-fg-info)]">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[var(--vs-fg-active)] tracking-tight">
                Workbench Settings
              </h1>
              <p className="text-xs text-[var(--vs-fg-muted)]">
                Configure AI model providers, API credentials, and interface
                preferences.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-md text-xs text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-subtle)] transition-colors cursor-pointer"
            title="Reset preferences to default"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center space-x-1 border-b border-[var(--vs-border-subtle)] pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'models'
                ? 'bg-[var(--vs-bg-menu)] text-[var(--vs-fg-active)] border border-[var(--vs-border-separator)]'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
            <span>AI Models & Providers</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appearance')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'appearance'
                ? 'bg-[var(--vs-bg-menu)] text-[var(--vs-fg-active)] border border-[var(--vs-border-separator)]'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)]'
            }`}
          >
            <Type className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
            <span>Appearance & Reading</span>
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'models' ? (
          <UnifiedModelSettings onFeedback={showFeedback} />
        ) : (
          <AppearanceSettingsSection onFeedback={showFeedback} />
        )}
      </div>
    </div>
  );
};

export default SettingsPage;
