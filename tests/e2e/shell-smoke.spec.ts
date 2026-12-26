import { expect, test } from '@playwright/test';

test('smoke-tests refactored workbench shell layout, commands, and shortcuts', async ({
  page,
}) => {
  await page.route('https://**/*', (route) => route.abort());

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('net::ERR_FAILED')) {
        consoleErrors.push(text);
      }
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');

  // 1. Initial load: core shell regions visible
  await expect(
    page.getByRole('button', { name: 'Toggle Primary Side Bar (Ctrl+B)' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Toggle Bottom Panel (Ctrl+J)' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Toggle Secondary Side Bar (Ctrl+Alt+B)',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'No Workspace Folder Open', exact: true }),
  ).toBeVisible();

  // 2. Title Bar toggles
  const togglePrimary = page.getByRole('button', {
    name: 'Toggle Primary Side Bar (Ctrl+B)',
  });
  const toggleBottom = page.getByRole('button', {
    name: 'Toggle Bottom Panel (Ctrl+J)',
  });
  const toggleSecondary = page.getByRole('button', {
    name: 'Toggle Secondary Side Bar (Ctrl+Alt+B)',
  });

  // Hide and restore Primary Side Bar (3-state: Full -> Slim -> Hidden -> Full)
  const explorerHeader = page.getByText('Explorer', { exact: true });
  const explorerActivityBtn = page.getByRole('button', {
    name: 'Explorer (Ctrl+Shift+E)',
  });

  await expect(explorerHeader).toBeVisible();
  await togglePrimary.click(); // Full -> Slim
  await expect(explorerHeader).toBeHidden();
  await expect(explorerActivityBtn).toBeVisible();
  await togglePrimary.click(); // Slim -> Hidden
  await expect(explorerActivityBtn).toBeHidden();
  await togglePrimary.click(); // Hidden -> Full
  await expect(explorerHeader).toBeVisible();
  await expect(explorerActivityBtn).toBeVisible();

  // Ensure Bottom Panel and Secondary Side Bar are visible
  const outputTab = page.getByRole('tab', { name: 'Output', exact: true });
  if (!(await outputTab.isVisible())) {
    await toggleBottom.click();
  }
  await expect(outputTab).toBeVisible();

  const maximizeSecondary = page.getByTitle(
    /Maximize (Secondary Side Bar|Chat|Panel|Side Bar)/i,
  );
  if ((await maximizeSecondary.count()) === 0) {
    await toggleSecondary.click();
  }

  // 3. Activity Bar & Application Menu
  const appMenuBtn = page.getByRole('button', { name: 'Application Menu' });
  await appMenuBtn.click();
  await expect(
    page.getByRole('menuitem', { name: /Open Folder/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: /Open Recent/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Close Workspace' }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: /Delete Workspace/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('menuitem', { name: /Open Folder/ }),
  ).toBeHidden();

  // Switch Activity Bar items
  await page
    .getByRole('button', { name: 'Paper Search (Open Access)' })
    .click();
  await page
    .getByRole('button', { name: 'Data Grid (Experimental Matrix)' })
    .click();
  await page
    .getByRole('button', { name: 'PDF Sync (Markdown & JSON)' })
    .click();
  await page.getByRole('button', { name: 'Explorer (Ctrl+Shift+E)' }).click();

  // Settings gear opens Settings tab
  await page
    .getByRole('button', { name: 'Settings (Workbench Preferences)' })
    .click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();

  // 4. Maximized pane exclusivity
  const bottomPanel = page.getByRole('region', { name: 'Bottom panel' });
  const maxBottomBtn = bottomPanel.getByRole('button', {
    name: 'Maximize panel',
    exact: true,
  });
  await expect(maxBottomBtn).toBeVisible();
  await maxBottomBtn.click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeHidden();
  await expect(
    bottomPanel.getByRole('button', {
      name: 'Restore panel size',
      exact: true,
    }),
  ).toBeVisible();
  await bottomPanel
    .getByRole('button', { name: 'Restore panel size', exact: true })
    .click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();

  // Maximize Secondary Side Bar collapses center Editor Area
  const secondarySideBar = page.getByRole('complementary', {
    name: 'Secondary side bar',
  });
  const maxSecondaryBtn = secondarySideBar.getByRole('button', {
    name: 'Maximize panel',
    exact: true,
  });
  await expect(maxSecondaryBtn).toBeVisible();
  await maxSecondaryBtn.click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeHidden();
  await secondarySideBar
    .getByRole('button', { name: 'Restore panel size', exact: true })
    .click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();

  // 5. Bottom Panel tabs & command bus ("Open Full Data Grid")
  const bottomGridTab = page.getByRole('tab', {
    name: 'Data Grid',
    exact: true,
  });
  await bottomGridTab.click();
  await expect(bottomGridTab).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'More Actions...' }).click();
  await page.getByRole('menuitem', { name: 'Open Full Data Grid' }).click();
  await expect(
    page.getByRole('tab', { name: /Grid|Untitled|\.csv/i }).first(),
  ).toBeVisible();

  // Switch back to Output tab in bottom panel
  await outputTab.click();
  await expect(outputTab).toHaveAttribute('aria-selected', 'true');

  // 6. Status Bar model click navigates to Settings
  await page.getByRole('tab', { name: 'Search & Import' }).click();
  await page.locator('footer [title^="Active Model:"]').click();
  await expect(
    page.getByRole('tab', { name: 'Settings', exact: true }),
  ).toBeVisible();

  // 7. Editor Tab Bar close button
  const settingsTab = page.getByRole('tab', { name: 'Settings', exact: true });
  await page
    .getByRole('button', { name: 'Close Settings', exact: true })
    .click();
  await expect(settingsTab).toBeHidden();

  // 8. Keyboard shortcuts (Ctrl+B cycles Full->Slim->Hidden->Full, Ctrl+J toggles Bottom Panel)
  const tablesHeader = page.getByText('Tables', { exact: true });
  await expect(tablesHeader).toBeVisible();
  await page.locator('body').click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Control+b');
  await expect(tablesHeader).toBeHidden();
  await expect(explorerActivityBtn).toBeVisible();
  await page.keyboard.press('Control+b');
  await expect(explorerActivityBtn).toBeHidden();
  await page.keyboard.press('Control+b');
  await expect(tablesHeader).toBeVisible();

  await page.keyboard.press('Control+j');
  await expect(outputTab).toBeHidden();
  await page.keyboard.press('Control+j');
  await expect(outputTab).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
