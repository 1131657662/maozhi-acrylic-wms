import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { RefSelectProps } from 'antd/es/select';
import { AutoComplete, Button, Spin } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import { vehicleKeys } from './vehicle-keys';
import { masterCopy as t, masterSearchCopy, MASTER_PAGE_SIZE, MASTER_SEARCH } from './copy';
import { useMasterSearch } from './use-master-search';
import { SearchFeedback } from './search-feedback';
import { SearchPagination } from './search-pagination';
import { RequestError } from '../../components/RequestError';
import { focusOptionCopy, MasterOptionLabel } from './option-label';
export function VehicleField() {
  return (
    <ProForm.Item name="vehicleNo" label={t.plate} rules={[{ required: true, whitespace: true }]}>
      <VehicleInput />
    </ProForm.Item>
  );
}
export function VehicleInput(props: { value?: string; onChange?: (value: string) => void; id?: string; placeholder?: string }) {
  const input = useRef<RefSelectProps>(null);
  const [open, setOpen] = useState(false);
  const search = useMasterSearch();
  const {
    data: vehicles,
    isFetching,
    error,
    refetch,
  } = useQuery({
    ...vehicleKeys.list({ ...search.query, pageSize: MASTER_PAGE_SIZE, status: 'active' }),
    enabled: search.enabled,
  });
  const loading = search.pending || (search.enabled && isFetching);
  const options =
    search.enabled && !loading ? vehicles?.items.filter((row) => row.active).map(({ plate, driver }) => ({
      value: plate,
      'aria-label': [plate, driver].filter(Boolean).join(' · '),
      label: <MasterOptionLabel name={plate} plate={plate} model={driver} />,
    })) : [];
  return (
    <AutoComplete
      {...props}
      ref={input}
      open={open}
      onOpenChange={setOpen}
      aria-keyshortcuts="F2"
      onInputKeyDown={focusOptionCopy}
      virtual={false}
      classNames={{ popup: { root: 'master-select-popup' } }}
      showSearch={{ filterOption: false, onSearch: search.onSearch }}
      options={options}
      placeholder={props.placeholder ?? masterSearchCopy.vehiclePlaceholder}
      suffix={loading ? <Spin size="small" /> : null}
      notFoundContent={<SearchFeedback catalog="vehicles" loading={loading} hasInput={search.hasInput} error={error} />}
      popupRender={(menu) => (
        <div inert={!open} onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            setOpen(false);
            input.current?.focus();
          }
        }}>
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
            total={vehicles?.total ?? 0}
            disabled={!search.enabled || loading || !!error}
            onChange={search.changePage}
          />
        </div>
      )}
      maxLength={MASTER_SEARCH.vehicleMaxLength}
    />
  );
}
