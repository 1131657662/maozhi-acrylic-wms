import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Input, Radio, Space, Table, Tag, theme } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type WebStockQueryRow } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { stockListQuery } from './keys';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';

const copy = stockPageCopy;

type ItemStatus = 'matched' | 'pending' | 'missing' | 'zero' | 'excluded' | 'duplicate';

interface ListItem {
  text: string;
  status: ItemStatus;
  matched: WebStockQueryRow[];
  candidates: string[];
}

const MAX_ITEMS = 200;

function parseItems(text: string): { items: string[]; duplicates: string[] } {
  const seen = new Set<string>();
  const items: string[] = [];
  const duplicates: string[] = [];
  for (const part of text.split(/[,\n，]/)) {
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

function matchesItem(row: WebStockQueryRow, item: string): boolean {
  const target = item.toLowerCase();
  return [row.productCode, row.productName, row.productModel, row.externalCode].some(
    (value) => typeof value === 'string' && value.trim().toLowerCase() === target,
  );
}

/**
 * 按清单找货（§4.2）：逐项给出已匹配/多候选待选/未找到/零库存/已排除/重复去重；
 * 清单条件仍由服务端匹配（productList 整字段、底层行去重），前端只做状态说明与显式排除。
 */
export function StockListSearchDrawer({
  open,
  state,
  onClose,
}: {
  open: boolean;
  state: ListState;
  onClose: () => void;
}) {
  const { token } = theme.useToken();
  const [text, setText] = useState(state.params.productList?.replaceAll(',', '\n') ?? '');
  const [mode, setMode] = useState<'match' | 'exclude'>(state.params.listMode === 'exclude' ? 'exclude' : 'match');
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const parsed = useMemo(() => parseItems(text), [text]);
  const tooMany = parsed.items.length > MAX_ITEMS;
  const listParams = useMemo<ListParams>(() => {
    const next: ListParams = {};
    for (const [key, value] of Object.entries(state.params)) {
      if (['page', 'pageSize', 'sortBy', 'direction', 'view', 'split', 'productList', 'listMode', 'productCode'].includes(key)) continue;
      if (!value) continue;
      next[key] = value;
    }
    if (submitted.length) next.productList = submitted.join(',');
    next.listMode = mode;
    next.view = 'rows';
    next.page = '1';
    next.pageSize = '200';
    return next;
  }, [state.params, submitted, mode]);
  const query = useQuery({
    ...stockListQuery(listParams),
    enabled: open && submitted.length > 0 && !tooMany,
    retry: false,
    staleTime: 0,
  });
  const items = useMemo<ListItem[]>(() => {
    const rows = query.data?.items ?? [];
    const statusFor = (value: string): ListItem => {
      if (excluded.includes(value)) return { text: value, status: 'excluded', matched: [], candidates: [] };
      const matched = rows.filter((row) => matchesItem(row, value));
      if (!matched.length) return { text: value, status: 'missing', matched, candidates: [] };
      if (mode === 'exclude') return { text: value, status: 'excluded', matched, candidates: [] };
      const products = [...new Set(matched.map((row) => row.productCode))];
      if (products.length > 1)
        return {
          text: value,
          status: 'pending',
          matched,
          candidates: [...new Set(matched.map((row) => `${row.productName}${row.productModel ? ` · ${row.productModel}` : ''}`))],
        };
      const zero = matched.every((row) => row.packages === 0 && row.weightGrams === 0);
      return { text: value, status: zero ? 'zero' : 'matched', matched, candidates: [] };
    };
    return [
      ...submitted.map(statusFor),
      ...duplicates.map((value) => ({ text: value, status: 'duplicate' as const, matched: [], candidates: [] })),
    ];
  }, [submitted, excluded, mode, query.data, duplicates]);
  const counts = {
    matched: items.filter((item) => item.status === 'matched').length,
    pending: items.filter((item) => item.status === 'pending').length,
    missing: items.filter((item) => item.status === 'missing').length,
  };
  const remaining = submitted.filter((value) => !excluded.includes(value));
  const apply = () => {
    if (!remaining.length) return;
    state.change({
      productList: remaining.join('\n'),
      listMode: mode,
      productCode: '',
      page: '1',
      view: '',
      split: '',
    });
    onClose();
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={720}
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
      <div data-testid="stock-list-search" style={{ display: 'grid', gap: spacing[16] }}>
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.list.hint}</span>
          <Input.TextArea
            aria-label={copy.list.title}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={copy.list.placeholder}
            autoSize={{ minRows: 5, maxRows: 10 }}
          />
          <Space size={spacing[16]} wrap>
            <Radio.Group
              aria-label={copy.list.mode}
              value={mode}
              onChange={(event) => setMode(event.target.value as 'match' | 'exclude')}
              options={[
                { value: 'match', label: copy.list.match },
                { value: 'exclude', label: copy.list.exclude },
              ]}
            />
            <Button
              type="primary"
              data-testid="stock-list-check"
              disabled={!parsed.items.length || tooMany}
              onClick={() => {
                setExcluded([]);
                setSubmitted(parsed.items);
                setDuplicates(parsed.duplicates);
              }}
            >
              {copy.list.check}
            </Button>
            <Button
              onClick={() => {
                setText('');
                setSubmitted([]);
                setDuplicates([]);
                setExcluded([]);
              }}
            >
              {copy.list.clear}
            </Button>
          </Space>
          {tooMany && <Alert type="warning" showIcon title={copy.list.tooMany} />}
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
            <Table<ListItem>
              rowKey={(item) => `${item.status}-${item.text}`}
              dataSource={items}
              pagination={false}
              size="small"
              loading={query.isFetching}
              tableLayout="fixed"
              locale={{ emptyText: copy.list.noResult }}
              scroll={{ x: 'max-content' }}
              columns={listColumns(token.colorError, excluded, (value, action) =>
                setExcluded((current) =>
                  action === 'exclude' ? [...new Set([...current, value])] : current.filter((entry) => entry !== value),
                ),
              )}
            />
            <Space>
              <Button type="primary" data-testid="stock-list-apply" disabled={!remaining.length} onClick={apply}>
                {`${copy.list.apply}（${remaining.length}）`}
              </Button>
              <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
                {copy.list.hint}
              </span>
            </Space>
          </>
        )}
      </div>
    </Drawer>
  );
}

function listColumns(
  errorColor: string,
  excludedItems: string[],
  toggleExcluded: (value: string, action: 'exclude' | 'restore') => void,
): TableProps<ListItem>['columns'] {
  const statusTag = (status: ItemStatus) => {
    if (status === 'matched') return <Tag color="success">{copy.list.statusMatched}</Tag>;
    if (status === 'pending') return <Tag color="warning">{copy.list.statusPending}</Tag>;
    if (status === 'missing') return <Tag color="error">{copy.list.statusMissing}</Tag>;
    if (status === 'zero') return <Tag>{copy.list.statusZero}</Tag>;
    if (status === 'excluded') return <Tag>{copy.list.statusExcluded}</Tag>;
    return <Tag>{copy.list.statusDuplicate}</Tag>;
  };
  return [
    { title: '清单项', dataIndex: 'text', width: 200, render: (_, item) => <span data-testid="stock-list-item">{item.text}</span> },
    { title: '状态', key: 'status', width: 130, render: (_, item) => statusTag(item.status) },
    {
      title: '命中',
      key: 'matched',
      ellipsis: true,
      render: (_, item) =>
        item.matched.length === 0 ? (
          copy.missing
        ) : (
          <span>
            {item.matched
              .slice(0, 2)
              .map(
                (row) =>
                  `${row.productName}${row.productModel ? ` · ${row.productModel}` : ''} · ${row.packages} 包 / ${tonnes(row.weightGrams)} 吨`,
              )
              .join('；')}
            {item.matched.length > 2 ? ` 等 ${item.matched.length} 行` : ''}
          </span>
        ),
    },
    {
      title: '候选',
      key: 'candidates',
      width: 220,
      render: (_, item) =>
        item.status === 'pending' ? (
          <span style={{ color: errorColor }}>{item.candidates.join('；')}</span>
        ) : item.status === 'zero' ? (
          <span>{copy.list.zeroHint}</span>
        ) : (
          copy.missing
        ),
    },
    {
      title: '操作',
      key: 'action',
      width: 150,
      render: (_, item) =>
        item.status === 'duplicate' ? (
          copy.missing
        ) : excludedItems.includes(item.text) ? (
          <Button type="link" size="small" onClick={() => toggleExcluded(item.text, 'restore')}>
            {copy.list.restoreItem}
          </Button>
        ) : (
          <Button type="link" size="small" onClick={() => toggleExcluded(item.text, 'exclude')}>
            {copy.list.excludeItem}
          </Button>
        ),
    },
  ];
}
