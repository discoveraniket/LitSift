import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticImportRe =
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicImportRe = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const re of [staticImportRe, dynamicImportRe]) {
    let match = re.exec(source);
    while (match !== null) {
      specifiers.push(match[1]);
      match = re.exec(source);
    }
  }
  return specifiers;
}

function resolvesInside(
  fromFile: string,
  specifier: string,
  targetDir: string,
): boolean {
  if (!specifier.startsWith('.')) return false;
  const resolved = path.resolve(path.dirname(fromFile), specifier);
  return (
    resolved === targetDir || resolved.startsWith(`${targetDir}${path.sep}`)
  );
}

describe('core & shell architecture boundaries', () => {
  it('prevents src/services, src/agent, and src/hooks from importing src/components', () => {
    const componentsDir = path.join(SRC_DIR, 'components');
    const headlessDirs = ['services', 'agent', 'hooks'].map((name) =>
      path.join(SRC_DIR, name),
    );
    const violations: string[] = [];

    for (const dir of headlessDirs) {
      for (const file of collectSourceFiles(dir)) {
        const content = fs.readFileSync(file, 'utf8');
        for (const specifier of extractModuleSpecifiers(content)) {
          if (resolvesInside(file, specifier, componentsDir)) {
            violations.push(`${path.relative(ROOT_DIR, file)} -> ${specifier}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('prevents pure shell presenters from importing src/services', () => {
    const servicesDir = path.join(SRC_DIR, 'services');
    const shellPresenters = [
      'src/components/layout/TitleBar.tsx',
      'src/components/layout/ActivityBar.tsx',
      'src/components/layout/EditorTabBar.tsx',
      'src/components/layout/WorkbenchTiles.tsx',
      'src/components/layout/StatusBar.tsx',
    ];
    const violations: string[] = [];

    for (const relPath of shellPresenters) {
      const fullPath = path.join(ROOT_DIR, relPath);
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const specifier of extractModuleSpecifiers(content)) {
        if (resolvesInside(fullPath, specifier, servicesDir)) {
          violations.push(`${relPath} -> ${specifier}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('removes legacy ad-hoc workbench event strings and dual maximize flags from src/', () => {
    const forbiddenTokens = [
      'litsift-workbench-navigate',
      'litsift_open_settings',
      'litsift-bottom-panel-tab',
      'isBottomPanelMaximized',
      'isSecondaryMaximized',
    ];
    const violations: string[] = [];

    for (const file of collectSourceFiles(SRC_DIR)) {
      const content = fs.readFileSync(file, 'utf8');
      for (const token of forbiddenTokens) {
        if (content.includes(token)) {
          violations.push(`${path.relative(ROOT_DIR, file)} contains ${token}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps src/shell pure (no react, lucide-react, workbench-ui, components, or hex color classes)', () => {
    const shellDir = path.join(SRC_DIR, 'shell');
    const componentsDir = path.join(SRC_DIR, 'components');
    const violations: string[] = [];

    for (const file of collectSourceFiles(shellDir)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT_DIR, file);
      for (const specifier of extractModuleSpecifiers(content)) {
        if (
          specifier === 'react' ||
          specifier === 'lucide-react' ||
          specifier === '@discoveraniket/workbench-ui'
        ) {
          violations.push(`${rel} imports ${specifier}`);
        }
        if (resolvesInside(file, specifier, componentsDir)) {
          violations.push(`${rel} -> ${specifier}`);
        }
      }
      if (/(?:bg|text|border)-\[#/.test(content)) {
        violations.push(`${rel} contains Tailwind hex color class`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('routes all migrated menus through @discoveraniket/workbench-ui (no hardcoded menuitem roles)', () => {
    const migratedMenus = [
      'src/components/layout/ActivityBar.tsx',
      'src/components/layout/PrimarySideBar.tsx',
      'src/components/chat/ChatHeader.tsx',
      'src/components/layout/BottomPanel.tsx',
      'src/components/layout/EditorArea.tsx',
      'src/components/layout/ExplorerContextMenu.tsx',
      'src/components/layout/DataGridSideBarContextMenu.tsx',
      'src/components/grid/GridCanvasContextMenu.tsx',
    ];
    const violations: string[] = [];

    for (const relPath of migratedMenus) {
      const content = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
      if (
        content.includes('role="menuitem"') ||
        content.includes('role="menuitemcheckbox"')
      ) {
        violations.push(`${relPath} contains raw menuitem role`);
      }
    }

    expect(violations).toEqual([]);
  });
});
