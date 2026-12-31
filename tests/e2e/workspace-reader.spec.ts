import { expect, test } from '@playwright/test';

test('opens an isolated workspace and reads its Markdown paper', async ({
  page,
}) => {
  await page.route('https://**/*', (route) => route.abort());
  await page.addInitScript(async () => {
    const root = await navigator.storage.getDirectory();
    const workspace = await root.getDirectoryHandle(
      `litsift-e2e-${crypto.randomUUID()}`,
      { create: true },
    );
    const manifest = {
      version: 1,
      id: 'workspace-e2e',
      name: 'E2E Workspace',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      papers: {},
    };
    const manifestHandle = await workspace.getFileHandle('litsift.json', {
      create: true,
    });
    const manifestWriter = await manifestHandle.createWritable();
    await manifestWriter.write(JSON.stringify(manifest));
    await manifestWriter.close();

    const markdownDirectory = await workspace.getDirectoryHandle('markdown', {
      create: true,
    });
    const markdownHandle = await markdownDirectory.getFileHandle(
      'Browser Smoke Paper.md',
      { create: true },
    );
    const markdownWriter = await markdownHandle.createWritable();
    await markdownWriter.write(
      '# Browser Smoke Paper\n\nA local fixture for reader navigation.',
    );
    await markdownWriter.close();

    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => workspace,
    });
    localStorage.setItem('__litsift_e2e_workspace_ready', 'true');
  });

  await page.goto('/');
  await page.waitForFunction(
    () => localStorage.getItem('__litsift_e2e_workspace_ready') === 'true',
  );
  await page
    .getByRole('button', { name: 'Open Workspace', exact: true })
    .last()
    .click();

  await expect(
    page.getByRole('button', {
      name: 'Workspace Folder: E2E Workspace',
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Select Browser Smoke Paper' })
    .click();

  const paperHeading = page.getByRole('heading', {
    name: 'Browser Smoke Paper',
  });
  const paperTab = page.getByRole('tab', {
    name: 'Browser Smoke Paper.md',
  });
  await expect(paperHeading).toBeVisible();
  await expect(paperTab).toBeVisible();

  await page
    .getByRole('button', { name: 'Paper Search (Open Access)' })
    .click();
  await expect(paperHeading).toBeHidden();
  await paperTab.press('Enter');
  await expect(paperHeading).toBeVisible();
  await page.getByRole('tab', { name: 'Search & Import' }).press('Enter');
  await expect(paperHeading).toBeHidden();
  await paperTab.press('Enter');
  await expect(paperHeading).toBeVisible();

  // Toggle PDF–MD side-by-side split view
  await page.getByRole('button', { name: 'Split View (PDF & MD)' }).click();
  await expect(page.getByLabel('PDF pane')).toBeVisible();
  await expect(page.getByLabel('Markdown pane')).toBeVisible();
  await expect(paperHeading).toBeVisible();
  await page
    .getByRole('button', { name: 'Exit Split View (PDF & MD)' })
    .click();

  await page.getByRole('button', { name: 'More Actions & Formats' }).click();
  await page
    .getByRole('menuitemcheckbox', { name: 'Raw Markdown (.md)' })
    .click();
  await expect(page.locator('pre')).toContainText('# Browser Smoke Paper');
});
