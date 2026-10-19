import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  BookOpen, 
  Type, 
  Columns, 
  RotateCcw, 
  HardDrive, 
  Globe, 
  Sparkles,
  Check,
  Cpu,
  Server,
  Key
} from 'lucide-react';
import {
  getLocalEndpointUrl,
  setLocalEndpointUrl,
  getOpenRouterApiKey,
  getEnvOpenRouterApiKey,
  setOpenRouterApiKey,
  DEFAULT_LOCAL_ENDPOINT,
} from '../../services/openAiCompatibleService';
import { getEnvGeminiApiKey } from '../../services/geminiService';

export type FontSize = 'small' | 'medium' | 'large';
export type FontFamily = 'sans' | 'serif';
export type ColumnWidth = 'normal' | 'wide';

export interface ReaderPreferences {
  fontSize: FontSize;
  fontFamily: FontFamily;
  columnWidth: ColumnWidth;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  fontSize: 'medium',
  fontFamily: 'sans',
  columnWidth: 'normal',
};

export const SETTINGS_CHANGE_EVENT = 'litsift_reader_preferences_changed';

export function getStoredReaderPreferences(): ReaderPreferences {
  try {
    const raw = localStorage.getItem('litsift_reader_preferences');
    if (raw) {
      return { ...DEFAULT_READER_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {
    // fallback
  }
  return DEFAULT_READER_PREFERENCES;
}

export function saveStoredReaderPreferences(prefs: ReaderPreferences): void {
  try {
    localStorage.setItem('litsift_reader_preferences', JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent(SETTINGS_CHANGE_EVENT, { detail: prefs }));
  } catch (e) {
    console.warn('Failed to save reader preferences to localStorage', e);
  }
}

export const SettingsPage: React.FC = () => {
  const [prefs, setPrefs] = useState<ReaderPreferences>(getStoredReaderPreferences);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState(getLocalEndpointUrl);
  const [openRouterKey, setOpenRouterKey] = useState(getOpenRouterApiKey);

  const handleUpdateEndpoint = (val: string) => {
    setLocalEndpoint(val);
    setLocalEndpointUrl(val);
    setCopiedFeedback('Local endpoint saved');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleUpdateOpenRouterKey = (val: string) => {
    setOpenRouterKey(val);
    setOpenRouterApiKey(val);
    setCopiedFeedback('OpenRouter API key saved');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  useEffect(() => {
    const handleStorageChange = () => {
      setPrefs(getStoredReaderPreferences());
    };
    window.addEventListener(SETTINGS_CHANGE_EVENT, handleStorageChange);
    return () => {
      window.removeEventListener(SETTINGS_CHANGE_EVENT, handleStorageChange);
    };
  }, []);

  const updatePreference = <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => {
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    saveStoredReaderPreferences(updated);
  };

  const handleReset = () => {
    setPrefs(DEFAULT_READER_PREFERENCES);
    saveStoredReaderPreferences(DEFAULT_READER_PREFERENCES);
    setCopiedFeedback('Preferences reset to default');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#181818] text-[#cccccc] font-sans select-none">
      <div className="max-w-4xl mx-auto px-8 py-10 space-y-10">
        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-[#2b2b2b]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-lg bg-[#252526] border border-[#383838] flex items-center justify-center text-[#58a6ff]">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white tracking-tight">Settings</h1>
              <p className="text-xs text-[#858585] mt-0.5">
                Customize reader typography, column layout, and workspace preferences.
              </p>
            </div>
          </div>

          <button
            onClick={handleReset}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs text-[#858585] hover:text-white bg-[#222222] hover:bg-[#2e2e2e] border border-[#333333] transition-colors cursor-pointer"
            title="Reset reader preferences to default"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        {copiedFeedback && (
          <div className="flex items-center space-x-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-md">
            <Check className="w-4 h-4" />
            <span>{copiedFeedback}</span>
          </div>
        )}

        {/* Section 1: Scientific Paper Reader */}
        <section className="space-y-6">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-[#58a6ff]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Scientific Paper Reader
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Control: Font Size */}
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Type className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Font Size</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Adjust body text scaling for reading comfort.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#252526] rounded-md border border-[#333333]">
                <button
                  type="button"
                  onClick={() => updatePreference('fontSize', 'small')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    prefs.fontSize === 'small'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Small
                </button>
                <button
                  type="button"
                  onClick={() => updatePreference('fontSize', 'medium')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    prefs.fontSize === 'medium'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Medium
                </button>
                <button
                  type="button"
                  onClick={() => updatePreference('fontSize', 'large')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    prefs.fontSize === 'large'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Large
                </button>
              </div>
            </div>

            {/* Control: Font Family */}
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Type className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Typography Style</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Switch between modern sans-serif and academic serif.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#252526] rounded-md border border-[#333333]">
                <button
                  type="button"
                  onClick={() => updatePreference('fontFamily', 'sans')}
                  className={`py-1 text-center rounded text-xs font-sans transition-colors cursor-pointer ${
                    prefs.fontFamily === 'sans'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Modern Sans
                </button>
                <button
                  type="button"
                  onClick={() => updatePreference('fontFamily', 'serif')}
                  className={`py-1 text-center rounded text-xs font-serif transition-colors cursor-pointer ${
                    prefs.fontFamily === 'serif'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Academic Serif
                </button>
              </div>
            </div>

            {/* Control: Column Width */}
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Columns className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Reading Column</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Constrain text width to optimize reading speed.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#252526] rounded-md border border-[#333333]">
                <button
                  type="button"
                  onClick={() => updatePreference('columnWidth', 'normal')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    prefs.columnWidth === 'normal'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Normal (768px)
                </button>
                <button
                  type="button"
                  onClick={() => updatePreference('columnWidth', 'wide')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    prefs.columnWidth === 'wide'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                >
                  Wide (1024px)
                </button>
              </div>
            </div>
          </div>

          {/* Live Typography Preview Card */}
          <div className="p-5 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] space-y-3 select-text">
            <div className="flex items-center justify-between text-xs text-[#858585] border-b border-[#2b2b2b] pb-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#58a6ff]">Live Preview</span>
              <span className="text-[11px]">
                {prefs.fontFamily === 'serif' ? 'Academic Serif' : 'Modern Sans'} •{' '}
                {prefs.fontSize === 'small' ? '14px' : prefs.fontSize === 'large' ? '17.5px' : '15.5px'} •{' '}
                {prefs.columnWidth === 'wide' ? 'Wide Column' : 'Standard Column'}
              </span>
            </div>

            <div
              className={`leading-relaxed text-[#d4d4d8] ${
                prefs.fontFamily === 'serif' ? 'font-serif' : 'font-sans'
              } ${
                prefs.fontSize === 'small'
                  ? 'text-[14px]'
                  : prefs.fontSize === 'large'
                  ? 'text-[17.5px]'
                  : 'text-[15.5px]'
              }`}
            >
              <h3 className="font-bold text-white text-base mb-1 tracking-tight">
                Abstract
              </h3>
              <p>
                Scientific literature screening requires high-density text readability and distraction-free visual presentation. 
                Mathematical expressions like <code className="text-[#79c0ff] bg-[#27272a] px-1 py-0.5 rounded text-[0.85em] font-mono">E = mc²</code> render natively alongside formatted markdown pipe tables, providing optimal cognitive flow during systematic reviews.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: Storage & Open Access Engine */}
        <section className="space-y-4 pt-4 border-t border-[#2b2b2b]">
          <div className="flex items-center space-x-2">
            <HardDrive className="w-4 h-4 text-[#3fb950]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Workspace & Ingestion Engine
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] space-y-2">
              <div className="flex items-center space-x-2 text-xs font-medium text-white">
                <Globe className="w-3.5 h-3.5 text-[#3fb950]" />
                <span>Primary Open Access Provider</span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Europe PMC & PubMed Central integration is active. Full-text JATS XML and original PDFs are resolved without API keys.
              </p>
              <div className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Active & Connected</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] space-y-2">
              <div className="flex items-center space-x-2 text-xs font-medium text-white">
                <Sparkles className="w-3.5 h-3.5 text-[#d29922]" />
                <span>Tri-Format Ingestion</span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Every imported paper is synchronized into Human Markdown (<code className="text-[#cccccc] font-mono">.md</code>), BioC JSON (<code className="text-[#cccccc] font-mono">.json</code>), and Token-Optimized LLM context (<code className="text-[#cccccc] font-mono">.llm.txt</code>).
              </p>
              <div className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded bg-[#1f6feb]/15 text-[#58a6ff] border border-[#1f6feb]/30 text-[10px] font-mono">
                <span>Automatic Generation</span>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Dual-Pipeline AI Model Configuration */}
        <section className="space-y-4 pt-4 border-t border-[#2b2b2b]">
          <div className="flex items-center space-x-2">
            <Cpu className="w-4 h-4 text-[#58a6ff]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Dual-Pipeline AI Models & Providers
            </h2>
          </div>
          <p className="text-xs text-[#858585] leading-relaxed">
            LitSift2 dynamically routes between Frontier Cloud models (large context, rate-limited) and Local / Fast models (unlimited free RPM micro-stepping).
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Local Inference Server Card */}
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-medium text-white">
                  <Server className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Local Provider Endpoint</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Ollama / LM Studio
                </span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Standard OpenAI-compatible endpoint for local models. Unlimited RPM, ideal for iterative step-by-step extraction.
              </p>
              <div className="space-y-1.5">
                <label className="text-[11px] text-[#888888] font-mono block">Base URL / Endpoint:</label>
                <input
                  type="text"
                  value={localEndpoint}
                  onChange={(e) => handleUpdateEndpoint(e.target.value)}
                  placeholder={DEFAULT_LOCAL_ENDPOINT}
                  className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                />
              </div>
              <div className="flex items-center space-x-2 text-[10px] text-[#666666]">
                <span>Default:</span>
                <code className="text-[#888888] bg-[#252526] px-1 rounded">http://localhost:11434/v1</code>
              </div>
            </div>

            {/* Cloud Frontier Provider Card */}
            <div className="p-4 rounded-lg bg-[#1f1f1f] border border-[#2d2d2d] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-medium text-white">
                  <Key className="w-3.5 h-3.5 text-sky-400" />
                  <span>OpenRouter API Key</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                  OpenRouter / Nemotron
                </span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Required for running Nemotron or other models via OpenRouter.
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-[#888888] font-mono block">API Key:</label>
                  {getEnvOpenRouterApiKey() && (
                    <span className="text-[10px] text-emerald-400 font-mono">
                      ✓ Detected in environment
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={openRouterKey}
                  onChange={(e) => handleUpdateOpenRouterKey(e.target.value)}
                  placeholder={getEnvOpenRouterApiKey() ? '•••••••••••••••• (Detected in environment)' : 'sk-or-v1-...'}
                  className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#888888] pt-1 border-t border-[#2b2b2b]">
                <span>Gemini API Key:</span>
                <span className={getEnvGeminiApiKey() ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                  {getEnvGeminiApiKey() ? '✓ Detected in environment' : 'Not detected'}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default SettingsPage;
