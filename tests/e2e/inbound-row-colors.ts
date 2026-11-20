import { expect, type Locator } from '@playwright/test';

export async function rowPaint(row: Locator, percent: number) {
  return row.evaluate((element, mix) => {
    const computed = getComputedStyle(element);
    const ctx = document.createElement('canvas').getContext('2d')!;
    function rgba(color: string) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }
    function luminance(rgb: number[]) {
      return rgb.slice(0, 3).reduce((sum, byte, index) => {
        const channel = byte / 255;
        return (
          sum +
          [0.2126, 0.7152, 0.0722][index]! * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    }
    const primary = computed.getPropertyValue('--wms-color-primary');
    const surface = computed.getPropertyValue('--wms-color-surface');
    const expected = rgba(`color-mix(in srgb, ${primary} ${mix}%, ${surface})`);
    const cells = Array.from(element.querySelectorAll('td'));
    const body = getComputedStyle(element.querySelector('td[data-export-field="packages"]')!);
    return {
      allMatch: cells.every((cell) => rgba(getComputedStyle(cell).backgroundColor).join() === expected.join()),
      contrast: (luminance(rgba(body.backgroundColor)) + 0.05) / (luminance(rgba(body.color)) + 0.05),
      stripe: getComputedStyle(cells[0]!).boxShadow,
    };
  }, percent);
}

export async function verifyPaint(row: Locator, percent: number) {
  await expect.poll(async () => (await rowPaint(row, percent)).allMatch).toBe(true);
  const { contrast, stripe } = await rowPaint(row, percent);
  expect(contrast).toBeGreaterThanOrEqual(12);
  if (percent === 8) expect(stripe).toMatch(/2px 0px 0px 0px inset/);
  return contrast;
}
