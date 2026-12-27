/**
 * Shared hook for resolving local/relative image paths in Markdown into Blob Object URLs.
 * Used by both PaperReaderContainer (`.litsift/assets/...`) and WorkspaceDocumentEditor
 * (`./<fork>_edit_<n>_assets/...`).
 */

import { useCallback, useEffect, useState } from 'react';
import { readWorkspaceRelativeFile } from '../services/fileSystemService';
import { extractRelativeAssetLinks } from '../utils/markdownForkUtils';

export interface UseWorkspaceAssetUrlsOptions {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  markdown: string;
  baseDir?: string;
}

export interface UseWorkspaceAssetUrlsResult {
  assetUrlMap: Record<string, string>;
  resolveImageUrl: (src: string) => string | undefined;
}

function normalizeLookupKey(src: string): string {
  return src.trim().split(/[?#]/)[0].replace(/\\/g, '/').replace(/^\.\//, '');
}

export function useWorkspaceAssetUrls({
  workspaceDirHandle,
  markdown,
  baseDir,
}: UseWorkspaceAssetUrlsOptions): UseWorkspaceAssetUrlsResult {
  const [assetUrlMap, setAssetUrlMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!workspaceDirHandle || !markdown) {
      setAssetUrlMap({});
      return;
    }

    let isCancelled = false;
    const createdUrls: string[] = [];

    const loadAssets = async () => {
      const links = extractRelativeAssetLinks(markdown);
      if (links.length === 0) {
        if (!isCancelled) setAssetUrlMap({});
        return;
      }

      const nextMap: Record<string, string> = {};
      for (const relPath of links) {
        const candidates = baseDir
          ? [`${baseDir}/${relPath}`.replace(/\/+/g, '/'), relPath]
          : [relPath];

        let file: File | null = null;
        for (const candidate of candidates) {
          file = await readWorkspaceRelativeFile(workspaceDirHandle, candidate);
          if (file) break;
        }

        if (file && !isCancelled) {
          const url = URL.createObjectURL(file);
          createdUrls.push(url);
          nextMap[relPath] = url;
        }
      }

      if (!isCancelled) {
        setAssetUrlMap(nextMap);
      }
    };

    void loadAssets();

    return () => {
      isCancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [workspaceDirHandle, markdown, baseDir]);

  const resolveImageUrl = useCallback(
    (src: string): string | undefined => {
      if (assetUrlMap[src]) return assetUrlMap[src];
      const normalized = normalizeLookupKey(src);
      return assetUrlMap[normalized];
    },
    [assetUrlMap],
  );

  return {
    assetUrlMap,
    resolveImageUrl,
  };
}
