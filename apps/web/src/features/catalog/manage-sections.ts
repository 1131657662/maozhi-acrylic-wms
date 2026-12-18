import { catalogPageCopy as copy } from './page-copy';

/**
 * P24 全页管理章节（`CATALOG_PAGE_SPEC` §20.1）：仍在 `/catalog?manage=1` 内，
 * 章节写 `?section=`，浏览器后退可恢复上一个章节；不新增路由/侧栏。
 * 旧 `data-testid` 保留在兼容包裹上，供既有 E2E/定位逐步迁移。
 */
export const CATALOG_MANAGE_SECTIONS = [
  { key: 'recovery', label: copy.sectionRecovery, testId: 'catalog-section-recovery' },
  { key: 'import', label: copy.sectionImport, testId: 'catalog-section-import' },
  { key: 'groups', label: copy.sectionGroups, testId: 'catalog-section-groups' },
  { key: 'template', label: copy.sectionTemplate, testId: 'catalog-section-template' },
  { key: 'publish', label: copy.sectionPublish, testId: 'catalog-section-publish' },
  { key: 'correction', label: copy.sectionCorrection, testId: 'catalog-section-correction' },
  { key: 'history', label: copy.sectionHistory, testId: 'catalog-section-history' },
  { key: 'handoff', label: copy.sectionHandoff, testId: 'catalog-section-handoff' },
  { key: 'legacy', label: copy.sectionLegacy, testId: 'catalog-section-legacy' },
] as const;

export type CatalogManageSectionKey = (typeof CATALOG_MANAGE_SECTIONS)[number]['key'];

/** 默认进入「文件与字段」（上传/导入），与旧 `?manage=1` 首屏一致；有候选时由页面切到「差异与发布」。 */
export const CATALOG_MANAGE_DEFAULT_SECTION: CatalogManageSectionKey = 'import';

export function resolveCatalogManageSection(value: string | null | undefined): CatalogManageSectionKey {
  const match = CATALOG_MANAGE_SECTIONS.find((section) => section.key === value);
  return match?.key ?? CATALOG_MANAGE_DEFAULT_SECTION;
}

/** 按章节构造可分享 URL：保留 owner 等既有参数，只改 manage/section。 */
export function catalogManageSearch(
  current: URLSearchParams | string,
  input: { open: boolean; section?: CatalogManageSectionKey },
): URLSearchParams {
  const params = new URLSearchParams(current);
  if (input.open) {
    params.set('manage', '1');
    if (input.section) params.set('section', input.section);
  } else {
    params.delete('manage');
    params.delete('section');
  }
  return params;
}
