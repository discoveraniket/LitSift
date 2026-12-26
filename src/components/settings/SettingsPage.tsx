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
    showFeedback('Preferences reset to default values');
  };

  return (
    <div className="h-full overflow-y-auto bg-[#181818] text-[#cccccc] font-sans select-none">
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        {/* Header Bar */}
        <div className="flex items-center justify-between pb-4 border-b border-[#2b2b2b]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-[#222222] border border-[#333333] flex items-center justify-center text-[#58a6ff]">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Workbench Settings
              </h1>
              <p className="text-xs text-[#858585]">
                Configure AI model providers, API credentials, and interface
                preferences.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-md text-xs text-[#888888] hover:text-white bg-[#202020] hover:bg-[#282828] border border-[#303030] transition-colors cursor-pointer"
            title="Reset preferences to default"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center space-x-1 border-b border-[#2b2b2b] pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'models'
                ? 'bg-[#282828] text-white border border-[#383838]'
                : 'text-[#888888] hover:text-[#cccccc] hover:bg-[#202020]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-[#58a6ff]" />
            <span>AI Models & Providers</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appearance')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'appearance'
                ? 'bg-[#282828] text-white border border-[#383838]'
                : 'text-[#888888] hover:text-[#cccccc] hover:bg-[#202020]'
            }`}
          >
            <Type className="w-3.5 h-3.5 text-[#58a6ff]" />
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
