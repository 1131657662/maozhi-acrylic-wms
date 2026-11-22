import { resolve } from 'node:path';
import { ANALYSIS, analysisSchema, type Analysis } from '@wms/contracts';
import type { Page } from '@playwright/test';

export const origin = 'http://heatmap.test';
export const path = '/dashboard?fromDay=2026-04-01&toDay=2026-04-06&basis=posted';
const period = { fromDay: '2025-10-06', toDay: '2026-04-06' };
const unknownReason = '系统可核验起点之前的日期不可核验';

export function snapshot(values: (number | null)[]): Analysis {
  const days = Array.from({ length: ANALYSIS.heatmapDays }, (_, index) => {
    const value = index < values.length ? values[index]! : values.at(-1)!;
    const day = new Date(Date.parse(period.fromDay) + index * ANALYSIS.dayMs).toISOString().slice(0, 10);
    return {
      day,
      netGrams: value,
      throughputGrams: value === null ? null : Math.abs(value),
      inboundGrams: value === null || value === 0 ? value : Math.max(value, 0),
      outboundGrams: value === null || value === 0 ? value : Math.min(value, 0),
    };
  });
  const block = { data: null, unit: '克', period, basis: 'posted', verification: 'verified', reason: null };
  return analysisSchema.parse({
    asOf: '2026-04-06T10:00:00Z',
    watermark: 'offline',
    ...period,
    basis: 'posted',
    monthly: block,
    comparison: block,
    tops: block,
    aging: block,
    turnover: { ...block, unit: '次/天' },
    duration: { ...block, unit: '小时' },
    heatmap: {
      ...block,
      reason: days.some((day) => day.throughputGrams === null) ? unknownReason : null,
      verification: days.some((day) => day.throughputGrams === null) ? 'unverifiable' : 'verified',
      data: {
        days,
        goLiveDate: days.find((point) => point.throughputGrams !== null)?.day ?? '2026-04-07',
        goLiveSource: 'configured',
      },
    },
  });
}

export async function serveDashboard(page: Page, respond: () => Analysis | null) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname.endsWith('/web/analysis')) {
        const data = respond();
        return route.fulfill({
          status: data ? 200 : 503,
          json: { code: data ? 'OK' : 'UNAVAILABLE', message: '', data },
        });
      }
      const data = url.pathname.endsWith('/auth/me') ? { username: 'owner', channel: 'web' } : { unreadCount: 0 };
      return route.fulfill({ json: { code: 'OK', message: '', data } });
    }
    const asset = url.pathname === '/dashboard' ? 'index.html' : url.pathname.slice(1);
    if (!/^[\w.-]+\.(js|css|html)$/.test(asset)) return route.abort();
    return route.fulfill({ path: resolve('apps/web/dist', asset) });
  });
}
