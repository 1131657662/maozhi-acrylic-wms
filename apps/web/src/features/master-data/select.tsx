import { RequestError } from '../../components/RequestError';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { RefSelectProps } from 'antd/es/select';
import './select-popup.css';
import { Button, Select, Tooltip, Typography } from 'antd';
import type { MasterCatalog } from '@wms/contracts';
import { MasterLabel } from './master-label';
import { useMasterOptions } from './use-master-options';
import { useMasterItem } from './use-master-item';
import { ItemEditor } from './item-editor';
import { masterCopy as t, masterSearchCopy as searchText, MASTER_OPTION_HEIGHT } from './copy';
import { SearchFeedback } from './search-feedback';
import { SelectFooter } from './select-footer';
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
  const [browse, setBrowse] = useState(false);
  const select = useRef<RefSelectProps>(null);
  const panel = useRef<HTMLDivElement>(null);
  const valueText = useRef<HTMLSpanElement>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const { search, enabled, list, candidates, loading } = useMasterOptions(catalog, open && !props.disabled, browse);
  const { data: selected, error: selectedError } = useMasterItem(catalog, props.value);
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) { setBrowse(false); search.onSearch(''); }
  }
  function onTriggerKey(event: KeyboardEvent) {
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) setBrowse(true);
    if (event.target instanceof HTMLInputElement && open && event.key === 'Tab' && !event.shiftKey) {
      const first = panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      if (first) { event.preventDefault(); event.stopPropagation(); first.focus(); }
    }
  }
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
          ref={select}
          open={open}
          onOpenChange={changeOpen}
          onMouseDown={() => { if (!open) setBrowse(true); }}
          onInputKeyDown={onTriggerKey}
          popupMatchSelectWidth
          virtual={false}
          listItemHeight={MASTER_OPTION_HEIGHT}
          classNames={{ popup: { root: 'master-select-popup' } }}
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
            <SearchFeedback catalog={catalog} loading={loading} hasInput={search.hasInput || enabled} error={list.error} />
          }
          popupRender={menu => (
            <div ref={panel} onKeyDown={event => {
              if (event.key === 'Escape') { event.preventDefault(); changeOpen(false); select.current?.focus(); }
            }}>
              {!search.hasInput && browse && <span className="master-select-hint">{searchText.browseHint}</span>}
              {menu}
              {enabled && list.error && <RequestError type="error" error={list.error} action={
                <Button aria-label={t.retry} onMouseDown={event => event.preventDefault()} onClick={() => void list.refetch()}>{t.retry}</Button>
              } />}
              <SelectFooter page={search.query.page} total={enabled && !loading && !list.error ? list.data?.total ?? 0 : 0}
                changePage={next => { select.current?.scrollTo(0); search.changePage(next); }}
                createLabel={props.disabled ? undefined : dropdownCreateLabel} onCreate={() => { changeOpen(false); setCreating(true); }} />
            </div>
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
