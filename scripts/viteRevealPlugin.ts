import type { Plugin, ViteDevServer, PreviewServer } from 'vite';
import { exec, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface RevealRequest {
  folderName?: string;
  relativePath?: string;
  absolutePath?: string;
}

function resolveLocalPath(params: RevealRequest): string | null {
  if (params.absolutePath && fs.existsSync(params.absolutePath)) {
    return params.absolutePath;
  }

  const folderName = params.folderName;
  if (!folderName) return null;

  const userProfile = process.env.USERPROFILE || process.env.HOME || '';
  const candidates = [
    path.resolve(process.cwd(), folderName),
    path.resolve(userProfile, 'Desktop', folderName),
    path.resolve('D:\\Desktop', folderName),
    path.resolve(userProfile, 'Documents', folderName),
    path.resolve(userProfile, 'Downloads', folderName),
    path.resolve(userProfile, folderName),
    `D:\\${folderName}`,
    `C:\\${folderName}`,
  ];

  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      if (params.relativePath) {
        const full = path.join(dir, params.relativePath);
        if (fs.existsSync(full)) return full;
      }
      return dir;
    }
  }

  // Windows deep search fallback in common drive roots
  if (process.platform === 'win32') {
    const searchRoots = ['D:\\', 'C:\\Users'];
    for (const root of searchRoots) {
      try {
        const cmd = `powershell -NoProfile -Command "Get-ChildItem -Path '${root}' -Filter '${folderName}' -Directory -Recurse -Depth 3 -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName"`;
        const out = execSync(cmd, { timeout: 3000, encoding: 'utf8' }).trim();
        if (out && fs.existsSync(out)) {
          if (params.relativePath) {
            const full = path.join(out, params.relativePath);
            if (fs.existsSync(full)) return full;
          }
          return out;
        }
      } catch {
        // Continue search
      }
    }
  }

  return null;
}

function openInSystemExplorer(targetPath: string, isFile: boolean) {
  if (process.platform === 'win32') {
    const safePath = targetPath.replace(/\//g, '\\');
    const cmd = isFile
      ? `explorer.exe /select,"${safePath}"`
      : `explorer.exe "${safePath}"`;
    exec(cmd);
  } else if (process.platform === 'darwin') {
    exec(isFile ? `open -R "${targetPath}"` : `open "${targetPath}"`);
  } else {
    const dir = isFile ? path.dirname(targetPath) : targetPath;
    exec(`xdg-open "${dir}"`);
  }
}

export function revealFolderPlugin(): Plugin {
  const handler = (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const url = new URL(req.url || '', 'http://localhost');
    if (
      url.pathname !== '/api/reveal-folder' &&
      url.pathname !== '/api/reveal-in-explorer'
    ) {
      return next();
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });

    req.on('end', () => {
      let params: RevealRequest = {};
      try {
        if (body) params = JSON.parse(body);
      } catch {
        // Ignore parse error
      }

      const foundPath = resolveLocalPath(params);
      res.setHeader('Content-Type', 'application/json');

      if (foundPath) {
        const isFile = fs.statSync(foundPath).isFile();
        openInSystemExplorer(foundPath, isFile);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, path: foundPath }));
      } else {
        res.statusCode = 404;
        res.end(
          JSON.stringify({ success: false, error: 'Path not found on disk' }),
        );
      }
    });
  };

  return {
    name: 'reveal-folder-plugin',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use(handler);
    },
  };
}
