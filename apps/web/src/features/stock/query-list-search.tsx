import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Input, Select, Space, Table, Tag, theme } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, webStockQueryListSchema, type WebStockQueryRow } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { request } from '../../api/client';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';
import { rowsToSelection, type SelectedStockRow } from './query-selection';

const copy = stockPageCopy;

type ItemStatus = 'matched' | 'pending' | 'missing' | 'zero' | 'excluded' | 'duplicate';

interface Candidate {
  key: string;
  ownerCode: string;
  ownerName: string;
  productCode: string;
  productName: string;
  productModel: string | null;
  externalCode: string | null;
  warehouseCount: number;
  packages: number;
  weightGrams: number;
  zeroStock: boolean;
  rows: WebStockQueryRow[];
}

interface ResolvedItem {
  text: string;
  candidates: Candidate[];
}

interface ListItem {
  text: string;
  status: ItemStatus;
  candidates: Candidate[];
  chosen?: Candidate;
}

const MAX_ITEMS = 200;
// F-08：单片段最大取 250 页×200=50000 行；到上限仍未取完 total 时显式标截断并阻止应用/出图。
const MAX_PAGES_PER_ITEM = 250;
const PAGE_SIZE = 200;

function parseItems(text: string): { items: string[]; duplicates: string[] } {
  const seen = new Set<string>();
  const items: string[] = [];
  const duplicates: string[] = [];
  for (const part of text.split(/[,\n，;；、|]/)) {
    const value = part.trim();
    if (!value) continue;
    if (seen.has(value)) {
      duplicates.push(value);
      continue;
    }
    seen.add(value);
    items.push(value);
  }
  return { items, duplicates };
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase();
}

/** 与当前查询共用生效条件（不含当前清单/分页/排序/视图/分行/搜索框本身）。 */
function scopeParams(params: ListParams): ListParams {
  const next: ListParams = {
    scope: 'inventory',
    view: 'rows',
    layer: params.layer === 'aggregate' || params.layer === 'bucket' ? params.layer : 'all',
  };
  for (const [key, value] of Object.entries(params)) {
    if (
      [
        'page',
        'pageSize',
        'sortBy',
        'direction',
        'view',
        'split',
        'productList',
        'listMode',
        'productCode',
        'cells',
        'searchText',
        'searchField',
        'searchExact',
        'keyword',
        'fragments',
        'exact',
        'show',
      ].includes(key)
    )
      continue;
    if (!value) continue;
    next[key] = value;
  }
  if (next.layer === 'aggregate') {
    delete next.batchNo;
    delete next.grade;
  }
  return next;
}

async function fetchAllRows(
  base: ListParams,
  extra: ListParams,
  maxPages = MAX_PAGES_PER_ITEM,
): Promise<{ rows: WebStockQueryRow[]; complete: boolean }> {
  const rows: WebStockQueryRow[] = [];
  let complete = true;
  for (let page = 1; page <= maxPages; page += 1) {
    const params: ListParams = { ...base, ...extra, page: String(page), pageSize: String(PAGE_SIZE) };
    const result = await request(`/web/lists/stock?${new URLSearchParams(params)}`, webStockQueryListSchema);
    rows.push(...result.items);
    if (result.items.length < PAGE_SIZE || rows.length >= result.total) return { rows, complete: true };
  }
  complete = false;
  return { rows, complete };
}

function rowHaystack(row: WebStockQueryRow): string {
  return normalize(
    [
      row.productName,
      row.productModel ?? '',
      row.externalCode ?? '',
      row.ownerName,
      row.warehouseName,
      row.categoryName ?? '',
      row.packageType ?? '',
      row.packageColor ?? '',
      row.strapColor ?? '',
      row.unit ?? '',
      row.batchNo ?? '',
      row.grade ?? '',
      row.pieceWeightGrams ? `${(row.pieceWeightGrams / 1000).toFixed(1)}kg` : '',
      ...Object.values(row.customFields ?? {}).map((value) => (value === null || value === undefined ? '' : String(value))),
    ].join('\u0000'),
  );
}

function candidatesOf(rows: WebStockQueryRow[]): Candidate[] {
  const grouped = new Map<string, WebStockQueryRow[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.ownerCode, row.productCode]);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  return [...grouped.entries()].map(([key, list]) => {
    const first = list[0]!;
    const seenWarehouse = new Set<string>();
    const warehouses = list.filter((row) => {
      const warehouse = row.warehouseCode;
      if (seenWarehouse.has(warehouse)) return false;
      seenWarehouse.add(warehouse);
      return true;
    });
    return {
      key,
      ownerCode: first.ownerCode,
      ownerName: first.ownerName,
      productCode: first.productCode,
      productName: first.productName,
      productModel: first.productModel,
      externalCode: list.find((row) => row.externalCode)?.externalCode ?? null,
      warehouseCount: warehouses.length,
      packages: list.reduce((sum, row) => sum + row.packages, 0),
      weightGrams: list.reduce((sum, row) => sum + row.weightGrams, 0),
      zeroStock: list.every((row) => row.packages === 0 && row.weightGrams === 0),
      rows: list,
    };
  });
}

/**
 * 逐项解析清单（服务端全量匹配，不受当前页/200 行限制）：
 * 1) 精确优先：searchText + searchExact（业务编码/型号/品名等整字段）；
 * 2) 包含：searchText 多字段（空格 AND、分隔组 OR）；
 * 3) 货主+批号等片段兜底：先用首个命中片段检索，再在本地按批号/等级/动态属性等片段过滤。
 * 候选按货主+商品分组，多候选必须逐项选择；未找到/待选未解决阻止应用与出图。
 */
async function resolveList(
  items: string[],
  base: ListParams,
): Promise<{ items: ResolvedItem[]; truncated: string[] }> {
  const resolved: ResolvedItem[] = [];
  const truncated: string[] = [];
  for (const item of items) {
    let complete = true;
    const exact = await fetchAllRows(base, { searchText: item, searchExact: '1' });
    let rows = exact.rows;
    complete = exact.complete;
    if (!rows.length) {
      const contains = await fetchAllRows(base, { searchText: item });
      rows = contains.rows;
      complete = complete && contains.complete;
    }
    if (!rows.length) {
      const fragments = item.split(/[\s\u3000]+/).filter(Boolean);
      if (fragments.length > 1) {
        for (const fragment of fragments) {
          const attempt = await fetchAllRows(base, { searchText: fragment });
          if (!attempt.rows.length) continue;
          const rest = fragments.filter((entry) => entry !== fragment).map(normalize);
          const filtered = attempt.rows.filter((row) => {
            const haystack = rowHaystack(row);
            return rest.every((entry) => haystack.includes(entry));
          });
          if (filtered.length) {
            rows = filtered;
            complete = complete && attempt.complete;
            break;
          }
        }
      }
    }
    if (!complete) truncated.push(item);
    resolved.push({ text: item, candidates: candidatesOf(rows) });
  }
  return { items: resolved, truncated };
}

/**
 * 按清单找货（P19 §4.4/§4.8/P0-06/P1-08）：
 * - 逐项候选用服务端全量匹配结果，多候选逐项选择或排除；
 * - 未找到/待选未解决阻止「加入已选」与「预览客户图片」；
 * - 零库存是有效结果（单列状态，不阻断）；重复项去重；
 * - 应用 = 加入统一已选（合并去重）；清单出图只含本清单。
 */
export function StockListSearchDrawer({
  open,
  state,
  initialText,
  onClose,
  onAddSelected,
  onPreviewImage,
}: {
  open: boolean;
  state: ListState;
  initialText?: string;
  onClose: () => void;
  onAddSelected: (rows: SelectedStockRow[]) => void;
  onPreviewImage: (scope: { rows: SelectedStockRow[]; excludedCount: number }) => void;
}) {
  const { token } = theme.useToken();
  const [text, setText] = useState(initialText ?? state.params.productList?.replaceAll(',', '\n') ?? '');
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    if (initialText) setText(initialText);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 打开时带入粘贴/传入的清单文本
  }, [open, initialText]);
  const parsed = useMemo(() => parseItems(text), [text]);
  const tooMany = parsed.items.length > MAX_ITEMS;
  /** S06：结果绑定已核对文本快照；文本改动后必须重新核对，不能继续应用旧结果。 */
  const dirty =
    submitted.length > 0 &&
    (parsed.items.length !== submitted.length ||
      parsed.items.some((item, index) => item !== submitted[index]));
  const base = useMemo(() => scopeParams(state.params), [state.params]);
  const query = useQuery({
    queryKey: ['stock-list-resolve', submitted, base],
    queryFn: () => resolveList(submitted, base),
    enabled: open && submitted.length > 0 && !tooMany,
    retry: false,
    staleTime: 0,
  });
  const items = useMemo<ListItem[]>(() => {
    const resolved = query.data?.items ?? [];
    const list: ListItem[] = resolved.map((entry) => {
      const status: ItemStatus = excluded.includes(entry.text)
        ? 'excluded'
        : entry.candidates.length === 0
          ? 'missing'
          : entry.candidates.length > 1
            ? 'pending'
            : entry.candidates[0]!.zeroStock
              ? 'zero'
              : 'matched';
      const selectedKey = chosen[entry.text];
      const selected = selectedKey ? entry.candidates.find((candidate) => candidate.key === selectedKey) : undefined;
      return {
        text: entry.text,
        status,
        candidates: entry.candidates,
        ...(selected ? { chosen: selected } : {}),
      };
    });
    return [
      ...list,
      ...duplicates.map((value) => ({ text: value, status: 'duplicate' as const, candidates: [] })),
    ];
  }, [query.data, excluded, chosen, duplicates]);
  const truncated = query.data?.truncated ?? [];
  const counts = {
    matched: items.filter((item) => item.status === 'matched' || item.status === 'zero').length,
    pending: items.filter((item) => item.status === 'pending' && !item.chosen).length,
    missing: items.filter((item) => item.status === 'missing').length,
  };
  const unresolved = items.filter((item) => {
    if (item.status === 'duplicate' || item.status === 'excluded' || item.status === 'matched' || item.status === 'zero') return false;
    if (item.status === 'pending' && item.chosen) return false;
    return true;
  });
  const resolvedRows = useMemo(() => {
    const rows: WebStockQueryRow[] = [];
    for (const item of items) {
      if (item.status === 'excluded' || item.status === 'duplicate' || item.status === 'missing') continue;
      if (item.status === 'pending') {
        if (item.chosen) rows.push(...item.chosen.rows);
        continue;
      }
      if (item.candidates[0]) rows.push(...item.candidates[0].rows);
    }
    const seen = new Set<string>();
    return rows.filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }, [items]);
  const layer = state.params.layer === 'aggregate' || state.params.layer === 'bucket' ? state.params.layer : 'all';
  const excludedCount = items.filter((item) => item.status === 'excluded').length;
  const canAct =
    submitted.length > 0 &&
    !dirty &&
    !tooMany &&
    !query.isFetching &&
    !query.error &&
    unresolved.length === 0 &&
    truncated.length === 0 &&
    resolvedRows.length > 0;
  const check = () => {
    setExcluded([]);
    setChosen({});
    setSubmitted(parsed.items);
    setDuplicates(parsed.duplicates);
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={860}
      title={copy.list.title}
      extra={
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 0, color: token.colorPrimary, cursor: 'pointer', padding: 0 }}
        >
          {copy.list.close}
        </button>
      }
    >
      <div data-testid="stock-list-search" style={{ display: 'grid', gap: spacing[8] }}>
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.list.hint}</span>
          <Input.TextArea
            aria-label={copy.list.title}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={copy.list.placeholder}
            autoSize={{ minRows: 4, maxRows: 9 }}
          />
          <Space size={spacing[16]} wrap>
            <Button
              type="primary"
              data-testid="stock-list-check"
              disabled={!parsed.items.length || tooMany}
              onClick={check}
            >
              {copy.list.check}
            </Button>
            <Button
              onClick={() => {
                setText('');
                setSubmitted([]);
                setDuplicates([]);
                setExcluded([]);
                setChosen({});
              }}
            >
              {copy.list.clear}
            </Button>
            <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.list.batchHint}</span>
          </Space>
          {tooMany && <Alert type="warning" showIcon title={copy.list.tooMany} />}
          {dirty && (
            <Alert
              type="warning"
              showIcon
              data-testid="stock-list-dirty"
              title={copy.list.dirty}
              description={copy.list.snapshotNote}
            />
          )}
          {!parsed.items.length && <span style={{ color: token.colorTextSecondary }}>{copy.list.empty}</span>}
          {parsed.duplicates.length > 0 && (
            <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.list.duplicateHint}</span>
          )}
        </Space>
        {query.error && (
          <Alert
            type="error"
            showIcon
            title={copy.list.queryFailed}
            action={<Button onClick={() => void query.refetch()}>重试</Button>}
          />
        )}
        {submitted.length > 0 && (
          <>
            <span data-testid="stock-list-summary" style={{ fontWeight: 600 }}>
              {copy.list.summary(items.length, counts.matched, counts.pending, counts.missing)}
            </span>
            {unresolved.length > 0 && (
              <Alert
                type="warning"
                showIcon
                data-testid="stock-list-blocked"
                title={counts.pending > 0 ? copy.list.blockedPending : copy.list.blockedMissing}
                description={copy.list.needChoice(unresolved.length)}
              />
            )}
            {truncated.length > 0 && (
              <Alert
                type="warning"
                showIcon
                data-testid="stock-list-truncated"
                title={copy.list.truncated(truncated.join('、'))}
              />
            )}
            {excludedCount > 0 && (
              <span data-testid="stock-list-excluded-note" style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
                {copy.list.excludedNote(excludedCount)}
              </span>
            )}
            <Table<ListItem>
              rowKey={(item) => `${item.status}-${item.text}`}
              dataSource={items}
              pagination={false}
              size="small"
              loading={query.isFetching}
              tableLayout="fixed"
              locale={{ emptyText: copy.list.noResult }}
              scroll={{ x: 'max-content' }}
              columns={listColumns({
                chosen,
                excluded,
                onChoose: (value, key) => setChosen((current) => ({ ...current, [value]: key })),
                onToggleExcluded: (value) =>
                  setExcluded((current) =>
                    current.includes(value) ? current.filter((entry) => entry !== value) : [...new Set([...current, value])],
                  ),
              })}
            />
            <Space wrap>
              <Button
                type="primary"
                data-testid="stock-list-apply"
                disabled={!canAct}
                onClick={() => {
                  if (!canAct) return;
                  onAddSelected(rowsToSelection(resolvedRows, layer));
                  onClose();
                }}
              >
                {`${copy.list.apply}（${resolvedRows.length} 行）`}
              </Button>
              <Button
                data-testid="stock-list-preview-image"
                disabled={!canAct}
                onClick={() => {
                  if (!canAct) return;
                  onPreviewImage({ rows: rowsToSelection(resolvedRows, layer), excludedCount });
                }}
              >
                {copy.list.previewImage}
              </Button>
              <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
                {unresolved.length > 0 || truncated.length > 0 || dirty || tooMany
                  ? copy.list.previewBlocked
                  : copy.list.applyHint}
              </span>
            </Space>
          </>
        )}
      </div>
    </Drawer>
  );
}

function listColumns(options: {
  chosen: Record<string, string>;
  excluded: string[];
  onChoose: (value: string, key: string) => void;
  onToggleExcluded: (value: string) => void;
}): TableProps<ListItem>['columns'] {
  const { chosen, excluded, onChoose, onToggleExcluded } = options;
  const statusTag = (item: ListItem) => {
    if (item.status === 'matched') return <Tag color="success">{copy.list.statusMatched}</Tag>;
    if (item.status === 'pending') return item.chosen ? <Tag color="success">{copy.list.candidate}</Tag> : <Tag color="warning">{copy.list.statusPending}</Tag>;
    if (item.status === 'missing') return <Tag color="error">{copy.list.statusMissing}</Tag>;
    if (item.status === 'zero') return <Tag>{copy.list.statusZero}</Tag>;
    if (item.status === 'excluded') return <Tag>{copy.list.statusExcluded}</Tag>;
    return <Tag>{copy.list.statusDuplicate}</Tag>;
  };
  const candidateText = (candidate: Candidate) =>
    `${candidate.ownerName} · ${candidate.productName}${candidate.productModel ? ` · ${candidate.productModel}` : ''}${
      candidate.externalCode ? ` · ${candidate.externalCode}` : ''
    } · ${candidate.packages} 包 / ${tonnes(candidate.weightGrams)} 吨 · ${candidate.warehouseCount} 仓${candidate.zeroStock ? ` · ${copy.list.candidateZero}` : ''}`;
  return [
    {
      title: '清单项',
      dataIndex: 'text',
      width: 150,
      render: (_, item) => <span data-testid="stock-list-item" style={{ overflowWrap: 'anywhere' }}>{item.text}</span>,
    },
    { title: '状态', key: 'status', width: 108, render: (_, item) => statusTag(item) },
    {
      title: '候选（货主 + 商品）',
      key: 'candidates',
      width: 430,
      render: (_, item) => {
        if (item.status === 'duplicate') return copy.missing;
        if (item.status === 'excluded') return copy.list.statusExcluded;
        if (item.status === 'missing') return <span style={{ color: 'var(--wms-color-error)' }}>{copy.list.statusMissing}</span>;
        if (item.candidates.length === 1) return <span data-testid="stock-list-candidate">{candidateText(item.candidates[0]!)}</span>;
        return (
          <Select
            aria-label={copy.list.candidate}
            data-testid="stock-list-candidate-choice"
            style={{ width: '100%' }}
            placeholder={copy.list.candidatePlaceholder}
            value={chosen[item.text]}
            onChange={(value) => onChoose(item.text, value)}
            options={item.candidates.map((candidate) => ({
              value: candidate.key,
              label: candidateText(candidate),
            }))}
          />
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      render: (_, item) =>
        item.status === 'duplicate' ? (
          copy.missing
        ) : excluded.includes(item.text) ? (
          <Button type="link" size="small" onClick={() => onToggleExcluded(item.text)}>
            {copy.list.restoreItem}
          </Button>
        ) : (
          <Button type="link" size="small" data-testid="stock-list-exclude" onClick={() => onToggleExcluded(item.text)}>
            {copy.list.excludeItem}
          </Button>
        ),
    },
  ];
}
