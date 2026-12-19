import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { revealFolderPlugin } from '../scripts/viteRevealPlugin';

type RevealMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void;

function captureMiddleware(plugin: Plugin, serverType: 'dev' | 'preview') {
  let handler: RevealMiddleware | undefined;
  const server = {
    middlewares: {
      use: (middleware: RevealMiddleware) => {
        handler = middleware;
      },
    },
  };

  if (serverType === 'dev') {
    plugin.configureServer?.(server as unknown as ViteDevServer);
  } else {
    plugin.configurePreviewServer?.(server as unknown as PreviewServer);
  }

  if (!handler) {
    throw new Error(`Plugin did not register ${serverType} middleware`);
  }

  return handler;
}

async function invokeMiddleware(
  handler: RevealMiddleware,
  method: string,
  url: string,
  body = '',
) {
  const request = Object.assign(new EventEmitter(), { method, url });
  let finishRequest!: () => void;
  const requestFinished = new Promise<void>((resolve) => {
    finishRequest = resolve;
  });
  const response = {
    statusCode: 0,
    body: '',
    headers: new Map<string, string>(),
    setHeader(name: string, value: string | number | readonly string[]) {
      this.headers.set(name, String(value));
      return this;
    },
    end(chunk?: string | Uint8Array) {
      this.body += chunk?.toString() ?? '';
      finishRequest();
      return this;
    },
  };

  handler(
    request as unknown as IncomingMessage,
    response as unknown as ServerResponse,
    finishRequest,
  );
  if (body) request.emit('data', body);
  request.emit('end');
  await requestFinished;

  return response;
}

describe('revealFolderPlugin', () => {
  it('resolves and opens a valid absolute file through the dev route', async () => {
    const targetPath = '/workspace/paper.pdf';
    const openTarget = vi.fn();
    const plugin = revealFolderPlugin({
      existsSync: (candidate) => candidate === targetPath,
      statSync: () => ({ isFile: () => true }),
      openTarget,
    });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'dev'),
      'POST',
      '/api/reveal-folder',
      JSON.stringify({ absolutePath: targetPath }),
    );

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      path: targetPath,
    });
    expect(openTarget).toHaveBeenCalledWith(targetPath, true);
  });

  it('resolves Windows folder and relative paths using Windows path semantics', async () => {
    const folderPath = 'C:\\Users\\researcher\\Desktop\\Papers';
    const filePath = `${folderPath}\\paper.pdf`;
    const openTarget = vi.fn();
    const plugin = revealFolderPlugin({
      platform: 'win32',
      cwd: () => 'C:\\workspace',
      userProfile: () => 'C:\\Users\\researcher',
      existsSync: (candidate) =>
        candidate === folderPath || candidate === filePath,
      statSync: () => ({ isFile: () => true }),
      openTarget,
    });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'dev'),
      'POST',
      '/api/reveal-folder',
      JSON.stringify({ folderName: 'Papers', relativePath: 'paper.pdf' }),
    );

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ path: filePath });
    expect(openTarget).toHaveBeenCalledWith(filePath, true);
  });

  it('uses the injected Windows search fallback when common locations miss', async () => {
    const folderPath = 'D:\\Archives\\Papers';
    const filePath = `${folderPath}\\paper.pdf`;
    const searchWindowsFolder = vi.fn(() => folderPath);
    const plugin = revealFolderPlugin({
      platform: 'win32',
      cwd: () => 'C:\\workspace',
      userProfile: () => 'C:\\Users\\researcher',
      existsSync: (candidate) =>
        candidate === folderPath || candidate === filePath,
      searchWindowsFolder,
      statSync: () => ({ isFile: () => true }),
      openTarget: vi.fn(),
    });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'dev'),
      'POST',
      '/api/reveal-folder',
      JSON.stringify({ folderName: 'Papers', relativePath: 'paper.pdf' }),
    );

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ path: filePath });
    expect(searchWindowsFolder).toHaveBeenCalledWith('Papers');
  });

  it('returns 404 and does not launch anything when the target is missing', async () => {
    const openTarget = vi.fn();
    const plugin = revealFolderPlugin({
      existsSync: () => false,
      openTarget,
    });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'dev'),
      'POST',
      '/api/reveal-folder',
      JSON.stringify({ absolutePath: '/workspace/missing.pdf' }),
    );

    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.body)).toEqual({
      success: false,
      error: 'Path not found on disk',
    });
    expect(openTarget).not.toHaveBeenCalled();
  });

  it.each(['{invalid', JSON.stringify({ absolutePath: 42 })])(
    'rejects malformed request bodies: %s',
    async (body) => {
      const openTarget = vi.fn();
      const plugin = revealFolderPlugin({ openTarget });

      const response = await invokeMiddleware(
        captureMiddleware(plugin, 'dev'),
        'POST',
        '/api/reveal-folder',
        body,
      );

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body)).toMatchObject({ success: false });
      expect(openTarget).not.toHaveBeenCalled();
    },
  );

  it('rejects methods other than POST', async () => {
    const openTarget = vi.fn();
    const plugin = revealFolderPlugin({ openTarget });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'dev'),
      'GET',
      '/api/reveal-folder',
      JSON.stringify({ absolutePath: '/workspace/paper.pdf' }),
    );

    expect(response.statusCode).toBe(405);
    expect(response.body).toBe('Method Not Allowed');
    expect(openTarget).not.toHaveBeenCalled();
  });

  it('registers the legacy route on the preview server', async () => {
    const targetPath = '/workspace/notes';
    const openTarget = vi.fn();
    const plugin = revealFolderPlugin({
      existsSync: (candidate) => candidate === targetPath,
      statSync: () => ({ isFile: () => false }),
      openTarget,
    });

    const response = await invokeMiddleware(
      captureMiddleware(plugin, 'preview'),
      'POST',
      '/api/reveal-in-explorer',
      JSON.stringify({ absolutePath: targetPath }),
    );

    expect(response.statusCode).toBe(200);
    expect(openTarget).toHaveBeenCalledWith(targetPath, false);
  });
});
