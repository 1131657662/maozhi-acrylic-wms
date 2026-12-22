import { RequestError } from '../../components/RequestError';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { RefSelectProps } from 'antd/es/select';
import { Button, Select, Tooltip, Typography } from 'antd';
import { ownerDisplayNote, type MasterCatalog, type MasterItem } from '@wms/contracts';
import { MasterLabel } from './master-label';
import { useMasterOptions } from './use-master-options';
import { useMasterItem } from './use-master-item';
import { ItemEditor } from './item-editor';
import { ProductEditor } from './product-editor';
import { masterCopy as t, masterSearchCopy as searchText, MASTER_OPTION_HEIGHT } from './copy';
import { SearchFeedback } from './search-feedback';
import { SelectFooter } from './select-footer';
import { focusOptionCopy, MasterOptionLabel } from './option-label';
import { isInternalProductCode } from '../../lib/product-label';
import { useOwnerCapabilityEffective } from './owner-capability';

interface Props {
  catalog: MasterCatalog;
  id?: string;
  value?: string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  dropdownCreateLabel?: string;
  /** 是否允许在本次选择中新建资料（P5-3：目录货主选择器仅 admin 可新建）。 */
  canCreate?: boolean;
  /** 商品候选按货主过滤（批次抽屉 P2-2）；其他 catalog 忽略。 */
  owner?: string[];
  /** P8-F：从单据行新建商品时预填并锁定当前货主，保存后自动选用。 */
  createOwnerCode?: string;
  /**
   * P15-B：商品按内部 UUID（id）关联时用 id 作值（批次抽屉、作业设置的商品覆盖）；
   * 单据行仍用 code，默认保持 code 不变。
   */
  valueField?: 'code' | 'id';
  /** P15-B：在商品抽屉内新建分类时走抽屉内步骤，不叠第二层抽屉。 */
  onRequestCreate?: () => void;
  /** P23-05：列表筛选需要包含停用项时传 'all'；表单/单据默认只取启用项。 */
  status?: 'active' | 'all';
  'aria-label'?: string;
}
export function MasterSelect({
  catalog,
  dropdownCreateLabel,
  canCreate = true,
  owner,
  createOwnerCode,
  valueField = 'code',
  onRequestCreate,
  status = 'active',
  ...props
}: Props) {
  const hideCode = catalog === 'owners' || catalog === 'suppliers';
  const valueOf = (item: MasterItem) => (valueField === 'id' ? (item.id ?? item.code) : item.code);
  // P5-3：商品选择器展示列按该货主当前能力的结果字段顺序；未配置时保持「规格」单列。
  const effective = useOwnerCapabilityEffective(catalog === 'products' ? owner?.[0] : undefined);
  const resultFields = effective.data?.search.resultFields ?? [];
  // Owner rows and candidates show name + default contact + address so duplicate names stay distinguishable (Q11).
  const note = (item: {
    contact?: string | null;
    phone?: string | null;
    address?: string | null;
    model?: string | null;
    externalCode?: string | null;
    packageType?: string | null;
    packageColor?: string | null;
    categoryCode?: string | null;
    unit?: string | null;
    customFields?: Record<string, unknown>;
  }) => {
    if (hideCode) return ownerDisplayNote(item);
    const extra = resultFields
      .filter((key) => key !== 'name')
      .map((key) => capabilityFieldText(item, key))
      .filter(Boolean);
    // 有作业设置时按配置的结果列展示（不额外补规格）；未配置时保持原有「规格」单列。
    if (resultFields.length) return extra.join(' · ');
    return item.model ?? null;
  };
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState(false);
  const select = useRef<RefSelectProps>(null);
  const panel = useRef<HTMLDivElement>(null);
  const valueText = useRef<HTMLSpanElement>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const { search, enabled, list, candidates, loading } = useMasterOptions(
    catalog,
    open && !props.disabled,
    browse,
    owner,
    status,
  );
  const { data: selected, error: selectedError } = useMasterItem(catalog, props.value);
  function changeOpen(next: boolean) {
    if (panel.current) panel.current.inert = !next;
    setOpen(next);
    if (!next) { setBrowse(false); search.onSearch(''); }
  }
  function onTriggerKey(event: KeyboardEvent) {
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) setBrowse(true);
    const input = event.target;
    if (!open || !panel.current || panel.current.inert || !(input instanceof HTMLInputElement)) return;
    if (event.key === 'F2') {
      focusOptionCopy(event);
      return;
    }
    if (event.key !== 'Tab' || event.shiftKey) return;
    const action = panel.current.querySelector<HTMLButtonElement>('button:not([tabindex="-1"]):not(:disabled)');
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action.focus();
  }
  const rows = new Map([...(selected ? [selected] : []), ...candidates].map((item) => [valueOf(item), item]));
  const current = rows.get(props.value ?? '');
  // 商品（P2-1）的 code 是内部 UUID，只在内部关联；候选与回显都不展示。
  const showCode = (code: string, hidden: boolean) => !hidden && !isInternalProductCode(code);
  const options = candidates.map((item) => ({
    value: valueOf(item),
    label: <>{showCode(item.code, hideCode) ? `${item.name} · ${item.code}` : item.name}</>,
    'aria-label': showCode(item.code, hideCode) ? `${item.name} · ${item.code}` : item.name,
  }));
  return (
    <>
      <Tooltip
        title={
          current
            ? showCode(current.code, hideCode)
              ? `${current.name} · ${current.code}`
              : current.name
            : undefined
        }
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
          onSelect={() => changeOpen(false)}
          aria-keyshortcuts="F2"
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
            return item ? (
              <MasterOptionLabel
                name={item.name}
                code={item.code}
                model={catalog === 'categories' ? null : item.model}
                note={note(item)}
                hideCode={hideCode}
              />
            ) : (
              option.label
            );
          }}
          labelRender={(option) => {
            const item = rows.get(String(option.value));
            return item ? (
              <Typography.Text
                ref={valueText}
                ellipsis
                style={{ display: 'block', maxWidth: '100%', color: 'inherit' }}
              >
                <MasterLabel item={item} hideCode={hideCode} note={note(item)} />
              </Typography.Text>
            ) : (
              <span>
                {showCode(String(option.value), hideCode) ? `${option.value} · ` : null}
                {selectedError ? searchText.unavailable : searchText.selectedLoading}
              </span>
            );
          }}
          showSearch={{ filterOption: false, onSearch: search.onSearch }}
          placeholder={props.placeholder ?? searchText.placeholderByCatalog[catalog] ?? searchText.placeholder}
          notFoundContent={
            <SearchFeedback catalog={catalog} loading={loading} hasInput={search.hasInput || enabled} error={list.error} />
          }
          popupRender={menu => (
            <div ref={panel} inert={!open} onKeyDown={event => {
              if (event.key === 'Escape') { event.preventDefault(); changeOpen(false); select.current?.focus(); }
            }}>
              {!search.hasInput && browse && <span className="master-select-hint">{searchText.browseHint}</span>}
              {menu}
              {enabled && list.error && <RequestError type="error" error={list.error} action={
                <Button aria-label={t.retry} onMouseDown={event => event.preventDefault()} onClick={() => void list.refetch()}>{t.retry}</Button>
              } />}
              <SelectFooter page={search.query.page} total={enabled && !loading && !list.error ? list.data?.total ?? 0 : 0}
                changePage={next => { select.current?.scrollTo(0); search.changePage(next); }}
                createLabel={props.disabled || !canCreate ? undefined : dropdownCreateLabel}
                onCreate={() => { changeOpen(false); if (onRequestCreate) onRequestCreate(); else setCreating(true); }} />
            </div>
          )}
        />
      </Tooltip>
      {!dropdownCreateLabel && !props.disabled && canCreate && (
        <Button type="link" onClick={() => (onRequestCreate ? onRequestCreate() : setCreating(true))}>
          {t.newItem}
        </Button>
      )}
      {!onRequestCreate &&
        creating &&
        (catalog === 'products' ? (
          <ProductEditor
            editing={null}
            lockOwnerCode={createOwnerCode}
            onClose={() => setCreating(false)}
            onSaved={(item) => {
              setCreating(false);
              props.onChange?.(valueOf(item));
              window.setTimeout(() => select.current?.focus(), 0);
            }}
          />
        ) : (
          <ItemEditor
            catalog={catalog}
            editing={null}
            onClose={() => setCreating(false)}
            onSaved={(item) => {
              setCreating(false);
              props.onChange?.(valueOf(item));
              window.setTimeout(() => select.current?.focus(), 0);
            }}
          />
        ))}
    </>
  );
}

function capabilityFieldText(item: { customFields?: Record<string, unknown> }, key: string): string {
  if (key.startsWith('cf:')) {
    const value = item.customFields?.[key.slice(3)];
    return value === null || value === undefined || value === '' ? '' : String(value);
  }
  const value = (item as unknown as Record<string, unknown>)[key];
  return value === null || value === undefined || value === '' ? '' : String(value);
}
