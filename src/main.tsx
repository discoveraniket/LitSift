import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@discoveraniket/workbench-ui/theme.css';
import '@discoveraniket/workbench-ui/style.css';
import './index.css';
import 'katex/dist/katex.min.css';
import { applyGlobalTypography } from './utils/typographyManager';
import { applyStoredWorkbenchTheme } from './utils/themeManager';

// Synchronously initialize stored theme and typography before first paint to prevent flicker
applyStoredWorkbenchTheme();
applyGlobalTypography();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
