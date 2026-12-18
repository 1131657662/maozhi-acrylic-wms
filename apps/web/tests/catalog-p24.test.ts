import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOG_MANAGE_DEFAULT_SECTION,
  CATALOG_MANAGE_SECTIONS,
  catalogManageSearch,
  resolveCatalogManageSection,
} from '../src/features/catalog/manage-sections';
import { catalogDownloadUrl, downloadFileName, templateDownloadName } from '../src/features/catalog/p24-download';
import { catalogGroupsCopy, catalogTemplateCopy, catalogCorrectionCopy } from '../src/features/catalog/manage-copy';

test('P24 全页章节顺序/默认章节与 URL 参数保持 owner 且可清空', () => {
  assert.deepEqual(
    CATALOG_MANAGE_SECTIONS.map((section) => section.key),
    ['recovery', 'import', 'groups', 'template', 'publish', 'correction', 'history', 'handoff', 'legacy'],
  );
  assert.deepEqual(
    CATALOG_MANAGE_SECTIONS.map((section) => section.label),
    [
      '恢复候选',
      '导入与文件规则',
      '来源商品对应',
      '模板预览与错误',
      '差异与发布',
      '纠错',
      '版本历史',
      '设备交接',
      '历史全局目录',
    ],
  );
  assert.equal(CATALOG_MANAGE_DEFAULT_SECTION, 'import');
  assert.equal(resolveCatalogManageSection(undefined), 'import');
  assert.equal(resolveCatalogManageSection('publish'), 'publish');
  assert.equal(resolveCatalogManageSection('bogus'), 'import');
  const opened = catalogManageSearch('owner=OWNER-A&manage=1', { open: true, section: 'groups' });
  assert.equal(opened.get('owner'), 'OWNER-A');
  assert.equal(opened.get('manage'), '1');
  assert.equal(opened.get('section'), 'groups');
  const closed = catalogManageSearch(opened, { open: false });
  assert.equal(closed.get('owner'), 'OWNER-A');
  assert.equal(closed.get('manage'), null);
  assert.equal(closed.get('section'), null);
});

test('P24 下载路径同源化与文件名解析（不改变来源身份）', () => {
  assert.equal(catalogDownloadUrl('/catalog/candidates/1/templates/t/download'), '/api/v1/catalog/candidates/1/templates/t/download');
  assert.equal(catalogDownloadUrl('/api/v1/catalog/x'), '/api/v1/catalog/x');
  assert.equal(catalogDownloadUrl('https://example.test/a.xlsx'), 'https://example.test/a.xlsx');
  assert.equal(
    downloadFileName("attachment; filename*=UTF-8''%E6%9D%A1%E7%A0%81%E7%9B%AE%E5%BD%95.xlsx", 'fallback.xlsx'),
    '条码目录.xlsx',
  );
  assert.equal(downloadFileName('attachment; filename="template.csv"', 'fallback.csv'), 'template.csv');
  assert.equal(downloadFileName(null, 'fallback.csv'), 'fallback.csv');
  assert.match(templateDownloadName('12345678-0000-4000-8000-000000000000', 'xlsx'), /^条码目录对应模板-12345678\.xlsx$/);
});

test('P24 模板/来源组/纠错文案：空规格精确、只写候选草稿、待核对排除有效统计', () => {
  assert.match(catalogGroupsCopy.productPickerHint, /空规格只匹配系统中的空规格商品/);
  assert.match(catalogGroupsCopy.confirmMapHint, /只写入当前候选草稿/);
  assert.match(catalogGroupsCopy.confirmMapHint, /不改全局映射记忆/);
  assert.match(catalogGroupsCopy.uniqueReadyHint, /每组唯一候选/);
  assert.match(catalogTemplateCopy.templateContextHint, /候选修订仅用于检查\/应用并发绑定/);
  assert.match(catalogTemplateCopy.templateStaleHard, /请重新下载模板/);
  assert.match(catalogTemplateCopy.templateRevisionChanged, /重新预览检查后再应用/);
  assert.match(catalogTemplateCopy.templateApplyHint, /无通过项时不可应用/);
  assert.match(catalogCorrectionCopy.reviewMarksHint, /从当前有效装车明细与扫码统计中排除/);
  assert.match(catalogCorrectionCopy.jobItemsUnknown, /未知/);
});
