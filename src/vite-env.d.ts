/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY: string;
  readonly VITE_ENABLE_PDF_EVAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
