import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    heatmapDrawn: string[];
  }
}

export async function observeHeatmap(page: Page) {
  await page.addInitScript(() => {
    window.heatmapDrawn = [];
    const prototype = CanvasRenderingContext2D.prototype;
    const original = prototype.fillText;
    prototype.fillText = function (...args: Parameters<typeof original>) {
      if (this.canvas.closest('[data-testid="analysis-近 183 日收发热力"]')) window.heatmapDrawn.push(args[0]);
      return original.apply(this, args);
    };
  });
}

export function drawn(page: Page) {
  return page.evaluate(() => [...new Set(window.heatmapDrawn)]);
}

export function legend(page: Page) {
  return drawn(page).then((labels) => labels.filter((text) => /^(净减少|零|未知|\(.+\] 吨)$/.test(text)));
}

export async function calendarCell(page: Page, index: number) {
  const plot = page.getByTestId('analysis-近 183 日收发热力').getByTestId('chart').getByRole('img');
  await expect(plot.locator('canvas').first()).toBeVisible();
  await plot.scrollIntoViewIfNeeded();
  const { x, y, colors } = await plot.evaluate((element, day) => {
    const x = Math.floor(48 + ((Math.floor(day / 7) + 0.5) * (element.clientWidth - 72)) / 27);
    const y = Math.floor(96 + (((day % 7) + 0.5) * (element.clientHeight - 112)) / 7);
    const sample = new OffscreenCanvas(10, 10).getContext('2d')!;
    for (const layer of element.querySelectorAll('canvas')) {
      sample.drawImage(layer, x - 5, y - 5, 10, 10, 0, 0, 10, 10);
    }
    const pixels = sample.getImageData(0, 0, 10, 10).data;
    return { x, y, colors: new Set(new Uint32Array(pixels.buffer)).size };
  }, index);
  return { colors, hover: () => plot.hover({ position: { x, y } }) };
}
