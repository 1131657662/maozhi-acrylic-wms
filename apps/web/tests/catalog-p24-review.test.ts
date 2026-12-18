import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  catalogProductCodeChanged,
  catalogProductCodeText,
  catalogProductDisplayText,
} from '../src/features/catalog/product-display';
import { catalogUploadResultPresentation } from '../src/features/catalog/query-display';

const INTERNAL_CODE = '00000000-0000-4000-8000-000000000001';
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('F-02 目标展示统一输出系统商品编码/外部编码/品名/规格，内部 UUID 不展示', () => {
  // 中新 003（externalCode=NULL）目标必须可见可核对。
  assert.equal(
    catalogProductDisplayText({ code: '003', name: '中新腈纶', model: '1.7dtex', externalCode: null }),
    '中新腈纶 · 1.7dtex · 商品编码 003',
  );
  assert.equal(
    catalogProductDisplayText({ code: '003', name: '中新腈纶', model: null, externalCode: 'EXT-9' }),
    '中新腈纶 · 商品编码 003 · 外部编码 EXT-9',
  );
  // 内部 UUID 商品编码一律省略，不展示 UUID。
  const internal = catalogProductDisplayText({ code: INTERNAL_CODE, name: '历史商品', model: 'M1', externalCode: null });
  assert.equal(internal, '历史商品 · M1');
  assert.equal(internal.includes(INTERNAL_CODE), false);
  assert.equal(catalogProductDisplayText({ code: INTERNAL_CODE, name: '历史商品' }).includes('商品编码'), false);
  assert.equal(catalogProductCodeText(INTERNAL_CODE), '—');
  assert.equal(catalogProductCodeText('003'), '003');
  assert.equal(catalogProductCodeChanged(INTERNAL_CODE, '003'), true);
  assert.equal(catalogProductCodeChanged(INTERNAL_CODE, INTERNAL_CODE), false);
  assert.equal(catalogProductDisplayText(null), '');
});

test('F-02 展示函数覆盖对应/模板/差异/查码/目录表/轨迹/纠错', () => {
  const groups = source('../src/features/catalog/groups-section.tsx');
  assert.match(groups, /function productLabel\(product: CatalogProductSummary\): string \{\s*return catalogProductDisplayText\(product\);/);
  for (const marker of ['productLabel(row.product)', 'productLabel(item)', 'productLabel(item.product)', 'productLabel(detailGroup.product)']) {
    assert.equal(groups.includes(marker), true, marker);
  }
  const template = source('../src/features/catalog/template-section.tsx');
  assert.equal(template.includes('code: target.systemProductCode'), true);
  assert.equal(template.includes('code: row.target.systemProductCode'), true);
  const diff = source('../src/features/catalog/diff-preview.tsx');
  assert.equal(diff.includes('code: row.oldProductCode'), true);
  assert.equal(diff.includes('code: row.newProductCode'), true);
  assert.equal(diff.includes('catalogMappingStatusLabel(row.oldMappingStatus)'), true);
  const lookup = source('../src/features/catalog/lookup.tsx');
  assert.equal(lookup.includes('code: product?.code ?? entryProductCode'), true);
  const directory = source('../src/features/catalog/directory-search-table.tsx');
  assert.equal(directory.includes('code: row.productCode'), true);
  const trace = source('../src/features/catalog/barcode-trace-drawer.tsx');
  assert.equal(trace.includes('code: row.productCode'), true);
  assert.equal(trace.includes('row.currentProductCode ?? row.productCode'), true);
  const correction = source('../src/features/catalog/correction-section.tsx');
  assert.equal(correction.includes('code: found.product.code ?? found.entry.productCode'), true);
});

test('F-04 stale：对应/模板/提交阻塞、提示与重建入口；发布/恢复/历史识别 stale', () => {
  const groups = source('../src/features/catalog/groups-section.tsx');
  assert.equal(groups.includes("const stale = candidate.data?.workflowStage === 'stale';"), true);
  assert.equal(groups.includes('data-testid="catalog-stale-notice"'), true);
  assert.equal(groups.includes('disabled={stale}'), true);
  assert.equal(groups.includes('<CandidateRebuild versionId={versionId!} onCandidate={onRebuilt} />'), true);
  assert.equal(groups.includes('if (stale || expectedRevision === undefined'), true);
  const template = source('../src/features/catalog/template-section.tsx');
  assert.equal(template.includes('const stale = candidate.data?.workflowStage === \'stale\';'), true);
  assert.equal(template.includes('data-testid="catalog-stale-notice"'), true);
  assert.equal(template.includes('disabled={!canApply || apply.isPending || stale}'), true);
  const publish = source('../src/features/catalog/publish-section.tsx');
  assert.equal(publish.includes('data-testid="catalog-stale-notice"'), true);
  assert.equal(publish.includes('disabled={stale || !detail || submit.isPending}'), true);
  assert.equal(publish.includes('if (!detail || stale) return;'), true);
  assert.equal(publish.includes('staleOperatorHint'), true);
  const recovery = source('../src/features/catalog/recovery-section.tsx');
  assert.equal(recovery.includes('catalogWorkflowStageLabel(version.workflowStage)'), true);
  assert.equal(recovery.includes('version.workflowStage === \'stale\''), true);
  const history = source('../src/features/catalog/history-section.tsx');
  assert.equal(history.includes('catalogWorkflowStageLabel(version.workflowStage)'), true);
  assert.equal(history.includes("version.workflowStage === 'stale' ? 'warning'"), true);
});

test('F-10 上传结果标签随发布/放弃/过期同步，发布后清理旧“待发布”', () => {
  assert.deepEqual(catalogUploadResultPresentation(null), { label: '候选 · 待发布', tone: 'processing' });
  assert.deepEqual(catalogUploadResultPresentation({ status: 'validated', workflowStage: 'awaiting_review' }), {
    label: '候选 · 待发布',
    tone: 'processing',
  });
  assert.deepEqual(catalogUploadResultPresentation({ status: 'published', workflowStage: null }), {
    label: '已发布当前版本',
    tone: 'success',
  });
  assert.deepEqual(catalogUploadResultPresentation({ status: 'abandoned', workflowStage: null }), {
    label: '已放弃',
    tone: 'warning',
  });
  assert.deepEqual(catalogUploadResultPresentation({ status: 'validated', workflowStage: 'stale' }), {
    label: '已过期（需重新核对）',
    tone: 'warning',
  });
  const importSource = source('../src/features/catalog/import-section.tsx');
  assert.equal(importSource.includes('catalogUploadResultPresentation'), true);
  assert.equal(importSource.includes("liveVersion?.status === 'published'"), true);
  assert.equal(importSource.includes("liveVersion?.status === 'abandoned'"), true);
  assert.equal(importSource.includes('candidateVersionId && candidateVersionId !== id'), true);
  assert.equal(importSource.includes("if (result.duplicate) return;"), true);
  assert.equal(importSource.includes('候选 · 待发布'), false);
});
