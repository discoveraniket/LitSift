import { PRESET_ENDPOINTS } from '../../services/modelConfigService';

export type ProviderKey = 'gemini' | 'ollama' | 'lmstudio' | 'nvidia' | 'openrouter' | 'custom';

export interface ProviderOption {
  key: ProviderKey;
  label: string;
  defaultEndpoint: string;
  curatedModels: Array<{ id: string; name: string }>;
}

export const PROVIDERS: ProviderOption[] = [
  {
    key: 'gemini',
    label: 'Google Gemini',
    defaultEndpoint: '',
    curatedModels: [
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
      { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite' },
      { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
    ],
  },
  {
    key: 'ollama',
    label: 'Ollama (Local)',
    defaultEndpoint: PRESET_ENDPOINTS.local,
    curatedModels: [
      { id: 'llama3.2:latest', name: 'Llama 3.2' },
      { id: 'qwen2.5:7b', name: 'Qwen 2.5 (7B)' },
      { id: 'deepseek-r1:7b', name: 'DeepSeek R1 (7B)' },
      { id: 'mistral:latest', name: 'Mistral' },
    ],
  },
  {
    key: 'lmstudio',
    label: 'LM Studio (Local)',
    defaultEndpoint: PRESET_ENDPOINTS.lmstudio,
    curatedModels: [{ id: 'local-model', name: 'Loaded LM Studio Model' }],
  },
  {
    key: 'nvidia',
    label: 'NVIDIA NIM',
    defaultEndpoint: PRESET_ENDPOINTS.nvidia,
    curatedModels: [
      { id: 'nvidia/llama-3.1-nemotron-70b-instruct', name: 'Nemotron 70B' },
      { id: 'deepseek-ai/deepseek-r1', name: 'DeepSeek R1' },
      { id: 'meta/llama-3.3-70b-instruct', name: 'Llama 3.3 (70B)' },
    ],
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    defaultEndpoint: PRESET_ENDPOINTS.openrouter,
    curatedModels: [
      { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 (Free)' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (Free)' },
      { id: 'deepseek/deepseek-r1:free', name: 'DeepSeek R1 (Free)' },
    ],
  },
  {
    key: 'custom',
    label: 'Custom OpenAI-Compatible',
    defaultEndpoint: 'http://localhost:8000/v1',
    curatedModels: [],
  },
];
