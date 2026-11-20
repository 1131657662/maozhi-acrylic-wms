import { expect, type Locator } from '@playwright/test';
import { test } from './list-test';

async function stableConfirmPosition(confirm: Locator) {
  return confirm.evaluate(async button => {
    const popup = button.closest<HTMLElement>('.ant-popconfirm')!;
    const footer = document.querySelector('.receipt-submit')!;
    const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    let previous = '';
    let stableFrames = 0;
    while (stableFrames < 3) {
      await nextFrame();
      const signature = JSON.stringify([popup.className, popup.style.inset, button.getBoundingClientRect(), footer.getBoundingClientRect().top]);
      const moving = popup.getAnimations({ subtree: true }).some(animation => animation.pending || animation.playState === 'running');
      stableFrames = !moving && signature === previous ? stableFrames + 1 : 0;
      previous = signature;
    }
    const rect = button.getBoundingClientRect();
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const hit = document.elementFromPoint(center.x, center.y);
    return { rect: rect.toJSON(), center, viewportHeight: innerHeight, footerTop: footer.getBoundingClientRect().top,
      placement: [...popup.classList].find(name => name.includes('-placement-')), inset: popup.style.inset,
      popupClass: popup.className, hitElement: hit?.tagName ?? null, hitClass: hit?.getAttribute('class') ?? null,
      hitButton: hit === button, hitInsideButton: button.contains(hit) };
  });
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 1440, height: 960 }]) {
  test('滚动到首行后用鼠标确认删除 ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/inbound/new');
    const packages = page.getByLabel('包数', { exact: true });
    await packages.fill('3');
    await page.getByLabel('行备注', { exact: true }).press('Enter');
    await packages.nth(1).fill('5');
    const remove = page.getByRole('button', { name: '删除第 1 行', exact: true });
    await remove.scrollIntoViewIfNeeded();
    await remove.hover();
    await expect(page.getByRole('tooltip', { name: '删除第 1 行', exact: true })).toBeVisible();
    await remove.click();
    await expect(packages).toHaveCount(2);
    const confirm = page.getByRole('button', { name: '确认删除', exact: true });
    await expect(confirm).toBeVisible();
    const position = await stableConfirmPosition(confirm);
    await page.mouse.move(position.center.x, position.center.y);
    await page.mouse.click(position.center.x, position.center.y);
    console.log('DELETE_CONFIRM', JSON.stringify({ viewport, ...position, rowsAfterClick: await packages.count() }));
    expect(position.hitInsideButton).toBe(true);
    await expect(packages).toHaveCount(1);
    await expect(packages).toHaveValue('5');
    await expect(remove).toBeDisabled();
  });
}
