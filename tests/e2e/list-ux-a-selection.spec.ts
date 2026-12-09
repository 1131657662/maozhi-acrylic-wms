import { expect, type Page, type Locator } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { revealTableCell } from './column-helpers';

async function baseline(page: Page, kind: 'inbound' | 'outbound') {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
  await page.goto(`${kind === 'inbound' ? '/inbound' : '/'}?keyword=WL-${kind === 'inbound' ? 'RK' : 'CK'}-`);
  const list = page.getByTestId(`${kind}-list`);
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(50);
  return list;
}

async function rowRect(list: Locator) {
  return list.locator('.ant-table-container').evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
}

async function selectText(page: Page, cell: Locator) {
  await revealTableCell(cell);
  const bounds = await cell.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode: node => node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    const first = walker.nextNode();
    if (!first) throw new Error('单元格中没有可拖选的文字');
    let last = first;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) last = node;
    const range = document.createRange();
    range.selectNodeContents(first);
    const start = range.getBoundingClientRect();
    range.selectNodeContents(last);
    const end = range.getBoundingClientRect();
    return { startX: start.left, startY: start.y + start.height / 2, endX: end.right, endY: end.y + end.height / 2 };
  });
  await page.mouse.move(bounds.startX, bounds.startY);
  await page.mouse.down();
  await page.mouse.move(bounds.endX, bounds.endY, { steps: 10 });
  await page.mouse.up();
  return cell.evaluate(element => {
    const selection = window.getSelection();
    return selection && element.contains(selection.anchorNode) && element.contains(selection.focusNode)
      ? selection.toString().trim() : '';
  });
}

/**
 * 负载下 Playwright 两次 click 的协议往返可能超过产品 500ms 双击窗口，导致被正确识别为两次单击。
 * 用 CDP 显式 clickCount=1→2 派发真实鼠标事件，让浏览器按双击语义派发 click/dblclick，
 * 不改变被测的产品交互，只消除测试输入时序对机器负载的依赖。
 */
async function doubleClick(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  try {
    for (const clickCount of [1, 2]) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        buttons: 0,
        clickCount,
      });
    }
  } finally {
    await cdp.detach();
  }
}

for (const kind of ['inbound', 'outbound'] as const) {
  test(`体验A ${kind} 行点击/键盘/交互与文本选择排除，勾选零位移`, async ({ page }) => {
    const list = await baseline(page, kind);
    const row = list.locator('tbody tr[data-row-key]').first();
    const blank = row.locator(`td[data-export-field="${kind === 'inbound' ? 'packages' : 'plannedPackages'}"]`);
    const checkbox = row.getByRole('checkbox');
    await revealTableCell(blank);
    const before = await rowRect(list);
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await blank.click();
    await expect(checkbox).toBeChecked();
    // No browser timer has advanced: a delayed row toggle cannot satisfy this assertion.
    await page.clock.resume();
    expect(await rowRect(list)).toEqual(before);
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 960 });
      await page.screenshot({ path: `.local/evidence/list-ux-a/${kind}-selection-batch-${width}.png`, fullPage: true });
    }
    await revealTableCell(blank);
    await blank.click();
    await expect(checkbox).not.toBeChecked();
    await row.focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId(`${kind}-preview`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(`${kind}-preview`)).toBeHidden();
    await expect(checkbox).not.toBeChecked();
    await checkbox.check();
    await page.waitForTimeout(350);
    await expect(checkbox).toBeChecked();
    await checkbox.uncheck();
    const text = kind === 'inbound' ? row.locator('td[data-export-field="weightGrams"]') : blank;
    const selected = (await selectText(page, text)).replace(/\s+/g, ' ');
    expect(selected).not.toBe('');
    if (kind === 'outbound') {
      expect(selected).toMatch(/^\d+ 包 \d+\.\d{4} 吨$/);
      expect(selected).toBe((await text.innerText()).trim().replace(/\s+/g, ' '));
    }
    await page.waitForTimeout(350);
    await expect(checkbox).not.toBeChecked();
    await page.evaluate(() => window.getSelection()?.removeAllRanges());
    const [detail] = await Promise.all([
      page.context().waitForEvent('page'),
      row
        .getByRole('link')
        .first()
        .click({ modifiers: ['Control'] }),
    ]);
    await expect(detail).toHaveURL(new RegExp(`/${kind}/[^/?]+$`));
    await page.waitForTimeout(350);
    await expect(checkbox).not.toBeChecked();
    await detail.close();
    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.scrollWidth).toBe(dimensions.clientWidth);
    console.log(
      'LIST_UX_A_SELECTION',
      JSON.stringify({ kind, displacementPx: 0, ...dimensions, textSelectionIgnored: true, linkIgnored: true }),
    );
  });

  test(`B7d ${kind} 双击最终选中并打开只读预览，焦点行Enter进详情`, async ({ page }) => {
    const list = await baseline(page, kind);
    const row = list.locator('tbody tr[data-row-key]').first();
    const id = await row.getAttribute('data-row-key');
    const source = page.url();
    for (const initiallySelected of [false, true]) {
      await row.getByRole('checkbox').setChecked(initiallySelected);
      await row.evaluate((element) => {
        Reflect.get(window, 'b7dSelectionObserver')?.disconnect();
        const selector = `tr[data-row-key="${CSS.escape(element.getAttribute('data-row-key')!)}"]`;
        let previous = element.getAttribute('aria-selected');
        sessionStorage.setItem('row-selection-changes', '[]');
        const observer = new MutationObserver(() => {
          const current = document.querySelector(selector)?.getAttribute('aria-selected');
          if (current == null || current === previous) return;
          previous = current;
          const changes = JSON.parse(sessionStorage.getItem('row-selection-changes')!) as string[];
          changes.push(current);
          sessionStorage.setItem('row-selection-changes', JSON.stringify(changes));
        });
        Object.assign(window, { b7dSelectionObserver: observer });
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-selected'],
        });
      });
      const cell = row.locator(`td[data-export-field="${kind === 'inbound' ? 'packages' : 'plannedPackages'}"]`);
      await revealTableCell(cell);
      await page.evaluate(() => window.getSelection()?.removeAllRanges());
      await doubleClick(page, cell);
      await expect(page.getByTestId(`${kind}-preview`)).toBeVisible();
      await expect(page).toHaveURL(source);
      const changes: string[] = await page.evaluate(() => JSON.parse(sessionStorage.getItem('row-selection-changes')!));
      expect(changes.at(-1)).toBe('true');
      expect(changes.filter((value) => value === 'false')).toHaveLength(initiallySelected ? 1 : 0);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(`${kind}-preview`)).toBeHidden();
      await expect(row).toBeVisible();
    }
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${kind}/${id}$`));
  });
}
