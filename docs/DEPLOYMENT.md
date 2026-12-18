# Deployment Guide

LitSift is deployed at [litsift.onrender.com](https://litsift.onrender.com/).

## Render static-site configuration

Configure the Render service as a static site using:

- Build command: `npm ci && npm run build`
- Publish directory: `dist`
- Node version: 20 or newer

The Vite build produces a single-page application. If client-side navigation is added, configure the host to rewrite unknown paths to `/index.html`.

## Environment variables

The supported provider variables are documented in [`.env.example`](../.env.example):

- `GEMINI_API_KEY`
- `OPENROUTER_API_KEY`
- `NVIDIA_API_KEY`
- `GENERIC_ENDPOINT_API_KEY`

These values are consumed at build time by Vite. Any key included in a browser build can be inspected by users, so only use credentials intended for client-side access. Never commit `.env.local` or real credentials.

Users may also configure providers inside LitSift’s settings UI. Local providers such as Ollama and LM Studio require the user’s local server and endpoint to be available in their browser environment.

## Local PDF helper

The optional Python helper under `scripts/helper/` supports local PDF workflows. It is not required for the hosted static application. For local use, follow the helper scripts and ensure the browser can reach `http://127.0.0.1:8765`.

## Browser requirements

Workspace folder operations use the File System Access API. Use a modern Chromium-based browser such as Chrome, Edge, or Brave for the complete local-workspace experience. Hosted model calls and local model calls may also be affected by provider CORS and network policy.
