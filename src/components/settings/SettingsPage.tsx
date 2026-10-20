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
  Key,
  Plus,
  Trash2,
  Bookmark,
} from 'lucide-react';
import {
  getLocalEndpointUrl,
  setLocalEndpointUrl,
  getOpenRouterApiKey,
  getEnvOpenRouterApiKey,
  setOpenRouterApiKey,
  getGenericEndpointApiKey,
  setGenericEndpointApiKey,
  getEnvNvidiaApiKey,
  getEnvGenericEndpointApiKey,
  getSavedModelPresets,
  saveModelPreset,
  deleteModelPreset,
  SavedModelPreset,
  SAVED_MODELS_CHANGE_EVENT,
  DEFAULT_LOCAL_ENDPOINT,
  PRESET_ENDPOINTS,
} from '../../services/openAiCompatibleService';
import { getEnvGeminiApiKey } from '../../services/geminiService';
import {
  getStoredGlobalTypography,
  saveStoredGlobalTypography,
  GlobalTypographyPreferences,
  DEFAULT_GLOBAL_TYPOGRAPHY,
  GLOBAL_TYPOGRAPHY_CHANGE_EVENT,
  FONT_SIZE_SCALES,
} from '../../utils/typographyManager';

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
  const [globalTypography, setGlobalTypography] = useState<GlobalTypographyPreferences>(getStoredGlobalTypography);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState(getLocalEndpointUrl);
  const [openRouterKey, setOpenRouterKey] = useState(getOpenRouterApiKey);
  const [genericEndpointKey, setGenericEndpointKey] = useState(getGenericEndpointApiKey);
  const [savedPresets, setSavedPresets] = useState<SavedModelPreset[]>(getSavedModelPresets);
  const [newModelId, setNewModelId] = useState('');
  const [newModelName, setNewModelName] = useState('');

  const handleUpdateEndpoint = (val: string) => {
    setLocalEndpoint(val);
    setLocalEndpointUrl(val);
    setCopiedFeedback('Endpoint URL saved');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleUpdateOpenRouterKey = (val: string) => {
    setOpenRouterKey(val);
    setOpenRouterApiKey(val);
    setCopiedFeedback('OpenRouter API key saved');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleUpdateGenericEndpointKey = (val: string) => {
    setGenericEndpointKey(val);
    setGenericEndpointApiKey(val);
    setCopiedFeedback('Endpoint API key saved');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleSavePreset = () => {
    const mid = newModelId.trim();
    if (!mid) return;
    const saved = saveModelPreset({
      modelId: mid,
      name: newModelName.trim() || mid,
      endpointUrl: localEndpoint,
    });
    setSavedPresets(getSavedModelPresets());
    setNewModelId('');
    setNewModelName('');
    setCopiedFeedback(`Model preset "${saved.name}" saved`);
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleDeletePreset = (id: string, name: string) => {
    deleteModelPreset(id);
    setSavedPresets(getSavedModelPresets());
    setCopiedFeedback(`Model preset "${name}" removed`);
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  const handleActivatePreset = (preset: SavedModelPreset) => {
    if (preset.endpointUrl) {
      handleUpdateEndpoint(preset.endpointUrl);
    }
    window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: preset.modelId }));
    setCopiedFeedback(`Switched active model to "${preset.name}"`);
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  useEffect(() => {
    const handlePresetsChange = () => {
      setSavedPresets(getSavedModelPresets());
    };
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, handlePresetsChange);
    return () => window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, handlePresetsChange);
  }, []);

  useEffect(() => {
    const handleStorageChange = () => {
      setPrefs(getStoredReaderPreferences());
    };
    const handleGlobalTypographyChange = () => {
      setGlobalTypography(getStoredGlobalTypography());
    };
    window.addEventListener(SETTINGS_CHANGE_EVENT, handleStorageChange);
    window.addEventListener(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, handleGlobalTypographyChange);
    return () => {
      window.removeEventListener(SETTINGS_CHANGE_EVENT, handleStorageChange);
      window.removeEventListener(GLOBAL_TYPOGRAPHY_CHANGE_EVENT, handleGlobalTypographyChange);
    };
  }, []);

  const updatePreference = <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => {
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    saveStoredReaderPreferences(updated);
  };

  const updateGlobalTypography = <K extends keyof GlobalTypographyPreferences>(
    key: K,
    value: GlobalTypographyPreferences[K]
  ) => {
    const updated = { ...globalTypography, [key]: value };
    setGlobalTypography(updated);
    saveStoredGlobalTypography(updated);
  };

  const handleReset = () => {
    setPrefs(DEFAULT_READER_PREFERENCES);
    saveStoredReaderPreferences(DEFAULT_READER_PREFERENCES);
    setGlobalTypography(DEFAULT_GLOBAL_TYPOGRAPHY);
    saveStoredGlobalTypography(DEFAULT_GLOBAL_TYPOGRAPHY);
    setCopiedFeedback('Preferences reset to default');
    setTimeout(() => setCopiedFeedback(null), 2000);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1f1f1f] text-[#cccccc] font-sans select-none">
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

        {/* Section 1: Global Interface Typography */}
        <section className="space-y-6">
          <div className="flex items-center space-x-2">
            <Type className="w-4 h-4 text-[#58a6ff]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Global Interface Typography
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Control: Interface Font Size Scaling */}
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Type className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Global Font Size</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Adjust baseline typography scale across the entire workbench and reading canvas.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#252526] rounded-md border border-[#333333]">
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontSizeScale', 'small')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontSizeScale === 'small'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Compact baseline font size (14px)"
                >
                  <div className="font-medium">Compact</div>
                  <div className="text-[10px] text-[#777777] font-mono">14px</div>
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontSizeScale', 'medium')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontSizeScale === 'medium'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Default baseline font size (16px)"
                >
                  <div className="font-medium">Default</div>
                  <div className="text-[10px] text-[#777777] font-mono">16px</div>
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontSizeScale', 'large')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontSizeScale === 'large'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Comfortable baseline font size (18px)"
                >
                  <div className="font-medium">Comfortable</div>
                  <div className="text-[10px] text-[#777777] font-mono">18px</div>
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontSizeScale', 'xlarge')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontSizeScale === 'xlarge'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Expanded baseline font size (20px)"
                >
                  <div className="font-medium">Expanded</div>
                  <div className="text-[10px] text-[#777777] font-mono">20px</div>
                </button>
              </div>
            </div>

            {/* Control: Global Typography Style */}
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Type className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Workbench Font Family</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Choose the primary typeface family for the entire application.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#252526] rounded-md border border-[#333333]">
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontFamily', 'system')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontFamily === 'system'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Native operating system UI font"
                >
                  System Default
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontFamily', 'inter')}
                  className={`py-1 text-center rounded text-xs transition-colors cursor-pointer ${
                    globalTypography.fontFamily === 'inter'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Inter clean modern UI font"
                >
                  Inter UI
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontFamily', 'serif')}
                  className={`py-1 text-center rounded text-xs font-serif transition-colors cursor-pointer ${
                    globalTypography.fontFamily === 'serif'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Academic serif typography"
                >
                  Academic Serif
                </button>
                <button
                  type="button"
                  onClick={() => updateGlobalTypography('fontFamily', 'mono')}
                  className={`py-1 text-center rounded text-xs font-mono transition-colors cursor-pointer ${
                    globalTypography.fontFamily === 'mono'
                      ? 'bg-[#383838] text-white font-medium shadow-xs'
                      : 'text-[#858585] hover:text-[#cccccc]'
                  }`}
                  title="Monospace code typography"
                >
                  Mono Code
                </button>
              </div>
            </div>
          </div>

          {/* Live Global Typography Preview Card */}
          <div className="p-5 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-3 select-text">
            <div className="flex items-center justify-between text-xs text-[#858585] border-b border-[#2b2b2b] pb-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#58a6ff]">Live Workbench Preview</span>
              <span className="text-[11px]">
                {globalTypography.fontFamily === 'serif'
                  ? 'Academic Serif'
                  : globalTypography.fontFamily === 'mono'
                  ? 'Monospace Code'
                  : globalTypography.fontFamily === 'inter'
                  ? 'Inter UI'
                  : 'System Default'}{' '}
                • Font Size:{' '}
                {FONT_SIZE_SCALES[globalTypography.fontSizeScale]?.label || 'Default'} ({FONT_SIZE_SCALES[globalTypography.fontSizeScale]?.rootFontSize || '16px'})
              </span>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-semibold text-white tracking-tight">
                Quantitative Literature Synthesis & Computational Biology
              </h3>
              <p className="text-xs text-[#a0a0a0] leading-relaxed">
                The LitSift2 workbench coordinates multi-turn reasoning, continuous PDF rendering, and interactive matrix extraction. Mathematical relationships like <code className="text-[#79c0ff] bg-[#27272a] px-1 py-0.5 rounded text-[0.85em] font-mono">E = mc²</code> render natively alongside formatted markdown pipe tables, providing optimal cognitive flow across all workspace panels.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: Scientific Paper Reader */}
        <section className="space-y-6 pt-4 border-t border-[#2b2b2b]">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-[#58a6ff]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Scientific Paper Reader
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Control: Column Width */}
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-xs font-medium text-white mb-1">
                  <Columns className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Reading Column Width</span>
                </div>
                <p className="text-[11px] text-[#858585] leading-relaxed">
                  Constrain text width to optimize reading speed and line length in Markdown reading view.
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
        </section>

        {/* Section 3: Storage & Open Access Engine */}
        <section className="space-y-4 pt-4 border-t border-[#2b2b2b]">
          <div className="flex items-center space-x-2">
            <HardDrive className="w-4 h-4 text-[#3fb950]" />
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Workspace & Ingestion Engine
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-2">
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

            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-2">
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

        {/* Section 4: Dual-Pipeline AI Model Configuration */}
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
            {/* OpenAI-Compatible & Local Inference Server Card */}
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-medium text-white">
                  <Server className="w-3.5 h-3.5 text-emerald-400" />
                  <span>OpenAI-Compatible Endpoint</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {localEndpoint.includes('nvidia.com')
                    ? 'NVIDIA NIM'
                    : localEndpoint.includes('openrouter.ai')
                    ? 'OpenRouter'
                    : localEndpoint.includes('localhost') || localEndpoint.includes('127.0.0.1')
                    ? 'Local (Ollama)'
                    : 'Custom'}
                </span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Connect to local models (Ollama, LM Studio) or cloud endpoints (NVIDIA NIM, vLLM).
              </p>

              {/* Endpoint Presets */}
              <div className="space-y-1">
                <label className="text-[10px] text-[#888888] font-mono block uppercase tracking-wider">Quick Presets:</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateEndpoint(PRESET_ENDPOINTS.local)}
                    className={`px-2 py-1 text-center rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      localEndpoint === PRESET_ENDPOINTS.local
                        ? 'bg-[#253028] text-emerald-400 border-emerald-500/40 font-medium'
                        : 'bg-[#1a1a1a] text-[#888888] border-[#333333] hover:text-white hover:border-[#444444]'
                    }`}
                  >
                    Ollama Local
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateEndpoint(PRESET_ENDPOINTS.nvidia)}
                    className={`px-2 py-1 text-center rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      localEndpoint === PRESET_ENDPOINTS.nvidia
                        ? 'bg-[#1b2b3a] text-sky-400 border-sky-500/40 font-medium'
                        : 'bg-[#1a1a1a] text-[#888888] border-[#333333] hover:text-white hover:border-[#444444]'
                    }`}
                  >
                    NVIDIA NIM
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateEndpoint(PRESET_ENDPOINTS.openrouter)}
                    className={`px-2 py-1 text-center rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      localEndpoint === PRESET_ENDPOINTS.openrouter
                        ? 'bg-[#2b2438] text-purple-400 border-purple-500/40 font-medium'
                        : 'bg-[#1a1a1a] text-[#888888] border-[#333333] hover:text-white hover:border-[#444444]'
                    }`}
                  >
                    OpenRouter
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="text-[11px] text-[#888888] font-mono block">Base URL / Endpoint:</label>
                <input
                  type="text"
                  value={localEndpoint}
                  onChange={(e) => handleUpdateEndpoint(e.target.value)}
                  placeholder={DEFAULT_LOCAL_ENDPOINT}
                  className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                />
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[#2b2b2b]">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-[#888888] font-mono block">
                    Endpoint API Key (NVIDIA / Remote):
                  </label>
                  {(getEnvNvidiaApiKey() || getEnvGenericEndpointApiKey()) && (
                    <span className="text-[10px] text-emerald-400 font-mono">
                      ✓ Detected NVIDIA_API_KEY in environment
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={genericEndpointKey}
                  onChange={(e) => handleUpdateGenericEndpointKey(e.target.value)}
                  placeholder={
                    getEnvNvidiaApiKey() || getEnvGenericEndpointApiKey()
                      ? '•••••••••••••••• (Detected NVIDIA_API_KEY in environment)'
                      : 'nvapi-... or remote API key (optional for local)'
                  }
                  className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                />
              </div>
            </div>

            {/* Cloud Frontier Provider Card */}
            <div className="p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-medium text-white">
                  <Key className="w-3.5 h-3.5 text-sky-400" />
                  <span>Cloud Frontier Keys</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                  Google Gemini & OpenRouter
                </span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Configure cloud provider API keys for native Google Gemini and OpenRouter models.
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-[#888888] font-mono block">OpenRouter API Key:</label>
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

              {/* Providers Status Summary */}
              <div className="pt-2 border-t border-[#2b2b2b] space-y-1.5 text-[10px]">
                <div className="flex items-center justify-between text-[#888888]">
                  <span>Gemini API Key:</span>
                  <span className={getEnvGeminiApiKey() ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {getEnvGeminiApiKey() ? '✓ Detected in environment' : 'Not detected'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#888888]">
                  <span>NVIDIA API Key:</span>
                  <span className={getEnvNvidiaApiKey() ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {getEnvNvidiaApiKey() ? '✓ Detected in environment' : 'Not detected'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#888888]">
                  <span>OpenRouter API Key:</span>
                  <span className={getEnvOpenRouterApiKey() || openRouterKey ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {getEnvOpenRouterApiKey() ? '✓ Detected in environment' : openRouterKey ? 'Configured in settings' : 'Not configured'}
                  </span>
                </div>
              </div>
            </div>

            {/* Custom Model Presets Card */}
            <div className="md:col-span-2 p-4 rounded-lg bg-[#181818] border border-[#2d2d2d] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-medium text-white">
                  <Bookmark className="w-3.5 h-3.5 text-purple-400" />
                  <span>Saved Custom Models</span>
                </div>
                <span className="text-[10px] font-mono text-[#888888]">
                  {savedPresets.length} saved
                </span>
              </div>
              <p className="text-xs text-[#858585] leading-relaxed">
                Add and save custom models (e.g. <code className="text-[#cccccc] font-mono">nvidia/nemotron-3.5-lightning-30b-a3b</code> or local Ollama models) for quick 1-click selection in chat.
              </p>

              {/* Add New Preset Row */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1">
                <div className="md:col-span-6 space-y-1">
                  <label className="text-[11px] text-[#888888] font-mono block">Model ID / Tag:</label>
                  <input
                    type="text"
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    placeholder="e.g. nvidia/nemotron-3.5-lightning-30b-a3b"
                    className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label className="text-[11px] text-[#888888] font-mono block">Friendly Label (optional):</label>
                  <input
                    type="text"
                    value={newModelName}
                    onChange={(e) => setNewModelName(e.target.value)}
                    placeholder="e.g. Nemotron 3.5 (30B)"
                    className="w-full bg-[#161616] border border-[#383838] focus:border-[#58a6ff] rounded px-3 py-1.5 text-xs text-[#cccccc] outline-none"
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    disabled={!newModelId.trim()}
                    className="w-full flex items-center justify-center space-x-1 py-1.5 px-3 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Preset</span>
                  </button>
                </div>
              </div>

              {/* Quick Template Suggestion Chips */}
              <div className="flex items-center space-x-1.5 pt-1 text-[10.5px] text-[#888888] flex-wrap gap-y-1">
                <span>Quick templates:</span>
                <button
                  type="button"
                  onClick={() => {
                    setNewModelId('nvidia/nemotron-3.5-lightning-30b-a3b');
                    setNewModelName('Nemotron 3.5 Lightning (30B)');
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#252526] hover:bg-[#333333] text-[#cccccc] font-mono border border-[#383838] cursor-pointer"
                >
                  nvidia/nemotron-3.5-lightning-30b-a3b
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewModelId('meta/llama-3.3-70b-instruct');
                    setNewModelName('Llama 3.3 (70B)');
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#252526] hover:bg-[#333333] text-[#cccccc] font-mono border border-[#383838] cursor-pointer"
                >
                  meta/llama-3.3-70b-instruct
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewModelId('deepseek-ai/deepseek-r1');
                    setNewModelName('DeepSeek R1');
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#252526] hover:bg-[#333333] text-[#cccccc] font-mono border border-[#383838] cursor-pointer"
                >
                  deepseek-ai/deepseek-r1
                </button>
              </div>

              {/* Saved Presets List */}
              {savedPresets.length > 0 && (
                <div className="pt-2 border-t border-[#2b2b2b] space-y-1.5">
                  <div className="text-[10px] font-mono text-[#888888] uppercase tracking-wider">
                    Saved Presets ({savedPresets.length}):
                  </div>
                  <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {savedPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between p-2 rounded bg-[#161616] border border-[#2b2b2b] hover:border-[#383838] transition-colors"
                      >
                        <div className="min-w-0 pr-3">
                          <div className="text-xs font-medium text-white truncate">{preset.name}</div>
                          <div className="text-[10.5px] font-mono text-[#888888] truncate">
                            {preset.modelId} {preset.endpointUrl ? `· ${preset.endpointUrl}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center space-x-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleActivatePreset(preset)}
                            className="px-2 py-0.5 rounded bg-[#2a2d2e] hover:bg-[#383b3d] text-[11px] text-[#58a6ff] hover:text-white border border-[#444444] transition-colors cursor-pointer"
                            title="Activate this model for chat"
                          >
                            Set Active
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset.id, preset.name)}
                            className="p-1 text-[#888888] hover:text-red-400 rounded hover:bg-[#222222] transition-colors cursor-pointer"
                            title="Delete preset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default SettingsPage;
