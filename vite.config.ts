import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const geminiApiKey = process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || '';
  const openRouterApiKey = process.env.OPENROUTER_API_KEY || env.OPENROUTER_API_KEY || env.VITE_OPENROUTER_API_KEY || '';

  return {
    plugins: [
      tailwindcss(),
      react(),
    ],
    envPrefix: ['VITE_', 'GEMINI_', 'OPENROUTER_'],
    server: {
      port: 3000,
      open: false,
    },
    define: {
      'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify(geminiApiKey),
      'import.meta.env.GEMINI_API_KEY': JSON.stringify(geminiApiKey),
      'import.meta.env.VITE_OPENROUTER_API_KEY': JSON.stringify(openRouterApiKey),
      'import.meta.env.OPENROUTER_API_KEY': JSON.stringify(openRouterApiKey),
    },
  };
});
