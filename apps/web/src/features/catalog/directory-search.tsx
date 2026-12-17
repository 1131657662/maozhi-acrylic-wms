import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CatalogOwnerOverview } from '@wms/contracts';
import { Card } from '../../components/ui';
import { catalogVersionMatches } from './catalog-query-state';
import { catalogKeys } from './keys';
import { CATALOG_QUERY_DEFAULT_PAGE_SIZE } from './query-copy';
import { DirectorySearchTable } from './directory-search-table';
import { BarcodeTraceDrawer } from './barcode-trace-drawer';

export function CatalogDirectorySearch({
  ownerCode,
  overview,
  onRefresh,
  refreshing,
}: {
  ownerCode: string;
  overview: CatalogOwnerOverview;
  onRefresh: () => void | Promise<void>;
  refreshing: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1, pageSize: CATALOG_QUERY_DEFAULT_PAGE_SIZE });
  const [barcode, setBarcode] = useState<string | null>(null);
  const traceTrigger = useRef<HTMLElement | null>(null);
  const traceCode = useRef<string | null>(null);
  const hasCurrent = Boolean(overview.current);
  const result = useQuery({ ...catalogKeys.search(ownerCode, query), enabled: hasCurrent });
  const versionMatches = catalogVersionMatches(result.data?.version, overview);
  const conflict = Boolean(result.data && !versionMatches);

  function change(raw: string) {
    setDraft(raw);
    // 清空搜索框即回到全目录第一条；非空输入需回车/搜索按钮生效，避免每字请求。
    if (raw === '' && query.q !== '') setQuery((current) => ({ ...current, q: '', page: 1 }));
  }
  function submit(raw: string) {
    const q = raw.trim();
    setDraft(q);
    if (q === query.q) {
      if (query.page !== 1) setQuery((current) => ({ ...current, page: 1 }));
      else void result.refetch();
      return;
    }
    setQuery((current) => ({ ...current, q, page: 1 }));
  }
  function clear() {
    setDraft('');
    setQuery((current) => ({ ...current, q: '', page: 1 }));
  }
  function openTrace(code: string, trigger?: HTMLElement) {
    traceCode.current = code;
    traceTrigger.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setBarcode(code);
  }
  useEffect(() => {
    if (barcode !== null || !traceCode.current) return;
    let attempts = 0;
    let timer = 0;
    const restore = () => {
      const label = `查看版本轨迹 ${traceCode.current ?? ''}`;
      const target = traceTrigger.current?.isConnected
        ? traceTrigger.current
        : Array.from(document.querySelectorAll<HTMLElement>('button[aria-label]')).find(
            (element) => element.getAttribute('aria-label') === label,
          ) ?? null;
      target?.focus({ preventScroll: true });
      attempts += 1;
      // Drawer 关闭动画/焦点陷阱释放后再回焦；若 DOM 重建则按当前表格中的同一轨迹按钮回焦。
      if (document.activeElement !== target && attempts < 20) {
        timer = window.setTimeout(restore, 25);
      }
    };
    timer = window.setTimeout(restore, 0);
    return () => window.clearTimeout(timer);
  }, [barcode]);

  return (
    <>
      <Card testId="catalog-directory-search">
        <DirectorySearchTable
          query={query}
          draft={draft}
          result={result.data}
          loading={result.isFetching}
          error={result.error}
          conflict={conflict}
          unpublished={!hasCurrent}
          onDraftChange={change}
          onSearch={submit}
          onClear={clear}
          onPage={(page, pageSize) =>
            setQuery((current) => ({ ...current, page: pageSize === current.pageSize ? page : 1, pageSize }))
          }
          onTrace={openTrace}
          onRetry={() => void result.refetch()}
          onRefresh={onRefresh}
          refreshing={refreshing}
          ownerCode={ownerCode}
          ownerVersionNo={overview.ownerVersionNo}
        />
      </Card>
      <BarcodeTraceDrawer
        ownerCode={ownerCode}
        barcode={barcode}
        onClose={() => setBarcode(null)}
        returnFocusTo={traceTrigger.current}
        versionKey={`${overview.current?.versionId ?? ''}:${overview.revision}`}
      />
    </>
  );
}
