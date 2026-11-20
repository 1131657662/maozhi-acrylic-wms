import { RequestError } from '../../components/RequestError';
import { useRef, useState, type KeyboardEvent } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import { Button, Select, Tooltip, Typography } from 'antd';
import type { MasterCatalog } from '@wms/contracts';
import { MasterLabel } from './master-label';
import { useMasterItems } from './use-master-items';
import { useMasterItem } from './use-master-item';
import { ItemEditor } from './item-editor';
import { masterCopy as t, masterSearchCopy as searchText, MASTER_PAGE_SIZE } from './copy';
import { useMasterSearch } from './use-master-search';
import { SearchFeedback } from './search-feedback';
import { SearchPagination } from './search-pagination';
import { MasterOptionLabel } from './option-label';

interface Props {
  catalog: MasterCatalog;
  id?: string;
  value?: string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  dropdownCreateLabel?: string;
}
export function MasterSelect({ catalog, dropdownCreateLabel, ...props }: Props) {
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const valueText = useRef<HTMLSpanElement>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const search = useMasterSearch();
  const {
    data: page,
    isFetching,
    error,
    refetch,
  } = useMasterItems(
    catalog,
    {
      ...search.query,
      pageSize: MASTER_PAGE_SIZE,
      status: 'active',
      ...(catalog === 'products' ? { scope: 'inventory' as const } : {}),
    },
    search.enabled && !props.disabled,
  );
  const { data: selected, error: selectedError } = useMasterItem(catalog, props.value);
  const loading = search.pending || (search.enabled && isFetching);
  const candidates =
    search.enabled && !loading
      ? (page?.items ?? []).filter((item) => item.active && (catalog !== 'products' || item.inventoryEligible))
      : [];
  const rows = new Map([...(selected ? [selected] : []), ...candidates].map((item) => [item.code, item]));
  const current = rows.get(props.value ?? '');
  const options = candidates.map((item) => ({
    value: item.code,
    label: (
      <>
        {item.name} · {item.code}
      </>
    ),
    'aria-label': `${item.name} · ${item.code}`,
  }));
  return (
    <>
      <Tooltip
        title={current ? `${current.name} · ${current.code}` : undefined}
        trigger={['hover', 'focus']}
        open={hintOpen && Boolean(current)}
        onOpenChange={(next) => {
          const element = valueText.current;
          setHintOpen(Boolean(next && element && element.scrollWidth > element.clientWidth));
        }}
      >
        <Select<string>
          {...props}
          {...(dropdownCreateLabel && {
            open,
            onOpenChange: setOpen,
            onKeyDownCapture: (event: KeyboardEvent) => {
              if (open && event.key === 'Tab' && !event.shiftKey && createButton.current) {
                event.preventDefault();
                event.stopPropagation();
                createButton.current.focus();
              }
            },
          })}
          allowClear
          loading={loading}
          options={options}
          optionRender={(option) => {
            const item = rows.get(String(option.value));
            return item ? <MasterOptionLabel item={item} /> : option.label;
          }}
          labelRender={(option) => {
            const item = rows.get(String(option.value));
            return item ? (
              <Typography.Text
                ref={valueText}
                ellipsis
                style={{ display: 'block', maxWidth: '100%', color: 'inherit' }}
              >
                <MasterLabel item={item} />
              </Typography.Text>
            ) : (
              <span>
                {option.value} · {selectedError ? searchText.unavailable : searchText.selectedLoading}
              </span>
            );
          }}
          showSearch={{ filterOption: false, onSearch: search.onSearch }}
          placeholder={props.placeholder ?? searchText.placeholder}
          notFoundContent={
            <SearchFeedback catalog={catalog} loading={loading} hasInput={search.hasInput} error={error} />
          }
          popupRender={(menu) => (
            <>
              {menu}
              {search.enabled && error && (
                <RequestError
                  type="error"
                  error={error}
                  action={
                    <Button
                      aria-label={t.retry}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void refetch()}
                    >
                      {t.retry}
                    </Button>
                  }
                />
              )}
              <SearchPagination
                page={search.query.page}
                total={page?.total ?? 0}
                disabled={!search.enabled || loading || !!error}
                onChange={search.changePage}
              />
              {dropdownCreateLabel && !props.disabled && (
                <Button block type="text" icon={<PlusOutlined aria-hidden />} ref={createButton}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setOpen(false); setCreating(true); }}>
                  {dropdownCreateLabel}
                </Button>
              )}
            </>
          )}
        />
      </Tooltip>
      {!dropdownCreateLabel && !props.disabled && (
        <Button type="link" onClick={() => setCreating(true)}>
          {t.newItem}
        </Button>
      )}
      {creating && (
        <ItemEditor
          catalog={catalog}
          editing={null}
          onClose={() => setCreating(false)}
          onSaved={(item) => {
            setCreating(false);
            props.onChange?.(item.code);
          }}
        />
      )}
    </>
  );
}
