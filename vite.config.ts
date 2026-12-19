import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { revealFolderPlugin } from './scripts/viteRevealPlugin';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const geminiApiKey =
    process.env.GEMINI_API_KEY ||
    env.GEMINI_API_KEY ||
    env.VITE_GEMINI_API_KEY ||
    '';
  const openRouterApiKey =
    process.env.OPENROUTER_API_KEY ||
    env.OPENROUTER_API_KEY ||
    env.VITE_OPENROUTER_API_KEY ||
    '';
  const nvidiaApiKey =
    process.env.NVIDIA_API_KEY ||
    env.NVIDIA_API_KEY ||
    env.VITE_NVIDIA_API_KEY ||
    '';
  const genericEndpointApiKey =
    process.env.GENERIC_ENDPOINT_API_KEY ||
    env.GENERIC_ENDPOINT_API_KEY ||
    env.VITE_GENERIC_ENDPOINT_API_KEY ||
    '';

  return {
    plugins: [tailwindcss(), react(), revealFolderPlugin()],
    envPrefix: ['VITE_', 'GEMINI_', 'OPENROUTER_', 'NVIDIA_', 'GENERIC_'],
    server: {
      port: 3000,
      open: false,
      proxy: {
        '/api/nvidia': {
          target: 'https://integrate.api.nvidia.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/nvidia/, ''),
          secure: true,
        },
      },
    },
    preview: {
      port: 3000,
      proxy: {
        '/api/nvidia': {
          target: 'https://integrate.api.nvidia.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/nvidia/, ''),
          secure: true,
        },
      },
    },
    define: {
      'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify(geminiApiKey),
      'import.meta.env.GEMINI_API_KEY': JSON.stringify(geminiApiKey),
      'import.meta.env.VITE_OPENROUTER_API_KEY':
        JSON.stringify(openRouterApiKey),
      'import.meta.env.OPENROUTER_API_KEY': JSON.stringify(openRouterApiKey),
      'import.meta.env.VITE_NVIDIA_API_KEY': JSON.stringify(nvidiaApiKey),
      'import.meta.env.NVIDIA_API_KEY': JSON.stringify(nvidiaApiKey),
      'import.meta.env.VITE_GENERIC_ENDPOINT_API_KEY': JSON.stringify(
        genericEndpointApiKey,
      ),
      'import.meta.env.GENERIC_ENDPOINT_API_KEY': JSON.stringify(
        genericEndpointApiKey,
      ),
    },
  };
});
