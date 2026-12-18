/**
 * System Explorer Service
 * Communicates with Vite dev/preview server to reveal folders and files
 * directly in the OS file manager (Windows File Explorer, macOS Finder, Linux).
 */

const LOCAL_PATH_CACHE_PREFIX = 'litsift_local_folder_path_';

export interface RevealOptions {
  folderName: string;
  relativePath?: string;
  cachedPath?: string;
}

export async function revealInSystemExplorer(
  options: RevealOptions,
): Promise<boolean> {
  const { folderName, relativePath, cachedPath } = options;
  const storedPath =
    cachedPath ||
    localStorage.getItem(`${LOCAL_PATH_CACHE_PREFIX}${folderName}`) ||
    '';

  try {
    const res = await fetch('/api/reveal-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderName,
        relativePath,
        absolutePath: storedPath || undefined,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.path) {
        localStorage.setItem(
          `${LOCAL_PATH_CACHE_PREFIX}${folderName}`,
          data.path,
        );
      }
      return true;
    }
  } catch (err) {
    console.warn('Could not communicate with /api/reveal-folder:', err);
  }

  // Fallback: prompt user for local absolute path if server could not auto-resolve
  const manualPath = window.prompt(
    `Enter the full local path for "${folderName}" on your system to open in File Explorer:`,
    storedPath || `D:\\Desktop\\${folderName}`,
  );

  if (manualPath?.trim()) {
    const trimmed = manualPath.trim();
    try {
      const res = await fetch('/api/reveal-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folderName,
          relativePath,
          absolutePath: trimmed,
        }),
      });
      if (res.ok) {
        localStorage.setItem(
          `${LOCAL_PATH_CACHE_PREFIX}${folderName}`,
          trimmed,
        );
        return true;
      }
    } catch (err) {
      console.error('Manual path reveal failed:', err);
    }
  }

  return false;
}
