import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { exec, execSync } from 'node:child_process';
import fs, { type Stats } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface RevealRequest {
  folderName?: string;
  relativePath?: string;
  absolutePath?: string;
}

interface PathApi {
  resolve(...paths: string[]): string;
  join(...paths: string[]): string;
  dirname(path: string): string;
}

interface RevealDependencies {
  platform: NodeJS.Platform;
  cwd: () => string;
  userProfile: () => string;
  pathApi: PathApi;
  existsSync: (targetPath: string) => boolean;
  statSync: (targetPath: string) => Pick<Stats, 'isFile'>;
  searchWindowsFolder: (folderName: string) => string | null;
  openTarget: (targetPath: string, isFile: boolean) => void;
}

export interface RevealFolderPluginOptions {
  platform?: NodeJS.Platform;
  cwd?: () => string;
  userProfile?: () => string;
  existsSync?: (targetPath: string) => boolean;
  statSync?: (targetPath: string) => Pick<Stats, 'isFile'>;
  searchWindowsFolder?: (folderName: string) => string | null;
  openTarget?: (targetPath: string, isFile: boolean) => void;
}

function findWindowsFolder(folderName: string): string | null {
  const searchRoots = ['D:\\', 'C:\\Users'];
  for (const root of searchRoots) {
    try {
      const cmd = `powershell -NoProfile -Command "Get-ChildItem -Path '${root}' -Filter '${folderName}' -Directory -Recurse -Depth 3 -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName"`;
      const out = execSync(cmd, { timeout: 3000, encoding: 'utf8' }).trim();
      if (out) return out;
    } catch {
      // Continue search
    }
  }

  return null;
}

function openInSystemExplorer(
  targetPath: string,
  isFile: boolean,
  platform: NodeJS.Platform,
  pathApi: PathApi,
) {
  if (platform === 'win32') {
    const safePath = targetPath.replace(/\//g, '\\');
    const cmd = isFile
      ? `explorer.exe /select,"${safePath}"`
      : `explorer.exe "${safePath}"`;
    exec(cmd);
  } else if (platform === 'darwin') {
    exec(isFile ? `open -R "${targetPath}"` : `open "${targetPath}"`);
  } else {
    const dir = isFile ? pathApi.dirname(targetPath) : targetPath;
    exec(`xdg-open "${dir}"`);
  }
}

function createRevealDependencies(
  options: RevealFolderPluginOptions,
): RevealDependencies {
  const platform = options.platform ?? process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;

  return {
    platform,
    cwd: options.cwd ?? process.cwd,
    userProfile:
      options.userProfile ??
      (() => process.env.USERPROFILE || process.env.HOME || ''),
    pathApi,
    existsSync: options.existsSync ?? fs.existsSync,
    statSync: options.statSync ?? fs.statSync,
    searchWindowsFolder: options.searchWindowsFolder ?? findWindowsFolder,
    openTarget:
      options.openTarget ??
      ((targetPath, isFile) =>
        openInSystemExplorer(targetPath, isFile, platform, pathApi)),
  };
}

function resolveLocalPath(
  params: RevealRequest,
  dependencies: RevealDependencies,
): string | null {
  const { existsSync, pathApi } = dependencies;
  if (params.absolutePath && existsSync(params.absolutePath)) {
    return params.absolutePath;
  }

  const folderName = params.folderName;
  if (!folderName) return null;

  const userProfile = dependencies.userProfile();
  const candidates = [
    pathApi.resolve(dependencies.cwd(), folderName),
    pathApi.resolve(userProfile, 'Desktop', folderName),
    pathApi.resolve('D:\\Desktop', folderName),
    pathApi.resolve(userProfile, 'Documents', folderName),
    pathApi.resolve(userProfile, 'Downloads', folderName),
    pathApi.resolve(userProfile, folderName),
    `D:\\${folderName}`,
    `C:\\${folderName}`,
  ];

  const resolveTarget = (directory: string) => {
    if (params.relativePath) {
      const fullPath = pathApi.join(directory, params.relativePath);
      if (existsSync(fullPath)) return fullPath;
    }
    return directory;
  };

  for (const directory of candidates) {
    if (existsSync(directory)) {
      return resolveTarget(directory);
    }
  }

  if (dependencies.platform === 'win32') {
    const directory = dependencies.searchWindowsFolder(folderName);
    if (directory && existsSync(directory)) {
      return resolveTarget(directory);
    }
  }

  return null;
}

function parseRevealRequest(body: string): RevealRequest | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const request = value as Record<string, unknown>;
  for (const field of ['folderName', 'relativePath', 'absolutePath'] as const) {
    if (request[field] !== undefined && typeof request[field] !== 'string') {
      return null;
    }
  }

  return {
    ...(typeof request.folderName === 'string'
      ? { folderName: request.folderName }
      : {}),
    ...(typeof request.relativePath === 'string'
      ? { relativePath: request.relativePath }
      : {}),
    ...(typeof request.absolutePath === 'string'
      ? { absolutePath: request.absolutePath }
      : {}),
  };
}

export function revealFolderPlugin(
  options: RevealFolderPluginOptions = {},
): Plugin {
  const dependencies = createRevealDependencies(options);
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
      res.setHeader('Content-Type', 'application/json');
      const params = parseRevealRequest(body);
      if (!params) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            success: false,
            error: 'Invalid JSON body or path fields',
          }),
        );
        return;
      }

      const foundPath = resolveLocalPath(params, dependencies);
      if (!foundPath) {
        res.statusCode = 404;
        res.end(
          JSON.stringify({ success: false, error: 'Path not found on disk' }),
        );
        return;
      }

      const isFile = dependencies.statSync(foundPath).isFile();
      dependencies.openTarget(foundPath, isFile);
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, path: foundPath }));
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
