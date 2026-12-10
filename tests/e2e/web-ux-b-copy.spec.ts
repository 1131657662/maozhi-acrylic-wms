import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { test } from './list-test';

/**
 * 文案扫描的剔除口径与 `scripts/copy/allowlist.json` 的已批准业务短语保持一致：
 * 只剔除 allowlist.phrases 里的业务短语，裸「字段」「待接入」等开发词仍按禁用词处理。
 * 直接读取 allowlist，避免测试里再维护一份会漂移的白名单。
 */
const approvedPhrases: string[] = (
  JSON.parse(readFileSync('scripts/copy/allowlist.json', 'utf8')) as { phrases: { text: string }[] }
).phrases.map((phrase) => phrase.text);

function withoutApprovedPhrases(text: string): string {
  let scoped = text;
  for (const phrase of approvedPhrases) scoped = scoped.replaceAll(phrase, '');
  return scoped;
}

for (const [name, path, ready] of [
  ['master', '/master-data', '基础资料'],
  ['inbound', '/inbound/new', '登记入库'],
  ['report', '/reports/details', '出入库明细'],
  ['stocktake', '/stocktakes', '库存盘点'],
  ['catalog', '/catalog', '条码目录'],
])
  test(`B 文案：${name} 页面使用业务中文`, async ({ page }) => {
    await page.goto(path!);
    await expect(
      page
        .locator(name === 'master' || name === 'catalog' || name === 'report' ? 'h1' : '.ant-page-header-heading-title')
        .filter({ hasText: ready! }),
    ).toBeVisible();
    await expect(page.locator('.ant-skeleton')).toHaveCount(0);
    const forbidden =
      name === 'report'
        ? /快照|主数据|幂等|事务|回滚|落库|校验|枚举|字段|接口|参数|占位|待接入|硬编码/
        : /口径|快照|主数据|幂等|事务|回滚|落库|校验|枚举|字段|接口|参数|占位|待接入|硬编码/;
    const text = await page.locator('body').innerText();
    // 只剔除已批准业务短语（字段配置/自定义字段/待接入积木报表）；裸「字段」仍命中禁用词。
    const scoped = withoutApprovedPhrases(text);
    expect(scoped).not.toMatch(forbidden);
    // 防回退：剔除逻辑不能把裸开发词一起放过。
    expect(withoutApprovedPhrases('字段配置 / 自定义字段 / 待接入积木报表 / 裸字段')).toMatch(/字段/);
    expect(withoutApprovedPhrases('待接入积木报表 / 待接入')).toMatch(/待接入/);
    if (name === 'report')
      await expect(
        page.getByText('按入账日追溯有效收发、更正与撤销。方向只筛选明细，下方对账保留全部库存变动。', {
          exact: true,
        }),
      ).toBeVisible();
    await page.screenshot({ path: `.local/evidence/web-ux-b/copy-${name}-1440.png`, fullPage: true });
  });
