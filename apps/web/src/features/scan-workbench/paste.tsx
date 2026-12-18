import { useState } from 'react';
import { SCAN_PASTE_SUBMIT_LIMIT } from '@wms/contracts';
import { Button, Flex, Input, Table, Typography } from 'antd';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { RequestError } from '../../components/RequestError';
import { scanErrorText, text } from './copy';
import { PasteCheckError, inspectPaste, resumePasteCheck, type PasteRow } from './paste-check';
import { fetchCandidateCheck } from './keys';
import type { CountingCommand } from './use-counting-command';
import { isInternalProductCode } from '../../lib/product-label';

export function CountingPaste({
  id,
  lineId,
  productCode,
  command,
  products,
}: {
  id: string;
  lineId: string;
  productCode: string;
  command: CountingCommand;
  products: { productCode: string; productName: string }[];
}) {
  const [value, setValue] = useState('');
  const [rows, setRows] = useState<PasteRow[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [error, setError] = useState<unknown>();
  const [retryPending, setRetryPending] = useState(false);
  const lock = useSubmitLock({ lockMs: 0 }); // 动作结束即可重试；busy 只覆盖真实请求期
  const valid = rows.filter((row) => row.state === 'valid');
  const send = (barcodes: string[]) => fetchCandidateCheck(id, { productCode, lineId, barcodes });
  async function inspect() {
    setError(undefined);
    const retry = pending.length > 0;
    const base = rows;
    try {
      await lock.run(async () => {
        if (retry) {
          const updated = await resumePasteCheck({ pending, rows, send, onRows: setRows });
          setRows(updated);
        } else {
          const additions = await inspectPaste({
            input: value,
            productCode,
            previous: base,
            send,
            onRows: (next) => setRows([...base, ...next]),
          });
          setRows([...base, ...additions]);
        }
        setPending([]);
        setValue('');
      });
    } catch (e) {
      setError(e);
      if (e instanceof PasteCheckError) {
        setPending(e.pending);
        setValue(e.pending.join('\n'));
        setRows(retry ? e.rows : [...base, ...e.rows]);
      }
    }
  }
  async function add() {
    try {
      await lock.run(async () => {
        for (let offset = 0; offset < valid.length; offset += SCAN_PASTE_SUBMIT_LIMIT) {
          const records = valid
            .slice(offset, offset + SCAN_PASTE_SUBMIT_LIMIT)
            .map(({ barcode, productCode }) => ({ barcode, productCode, lineId }));
          const result = await command.run({ kind: 'batch', input: { records, source: 'paste' } });
          if (!result) return;
          const byBarcode = new Map(result.items.map((item) => [item.barcode, item]));
          setRows((previous) =>
            previous.map((row) => {
              const item = row.state === 'valid' && byBarcode.get(row.barcode);
              return item
                ? {
                    ...row,
                    state: item.ok ? 'saved' : 'failed',
                    reason: item.ok
                      ? item.reason
                      : (item.errorCode ? scanErrorText[item.errorCode] : undefined) || item.reason,
                  }
                : row;
            }),
          );
          setRetryPending(false);
        }
      });
    } catch {
      setRetryPending(true);
    }
  }
  return (
    <Flex vertical gap="small">
      <Input.TextArea
        aria-label={text.pasteLabel}
        placeholder={text.pasteLabel}
        value={value}
        disabled={lock.busy || command.busy || pending.length > 0}
        onChange={(e) => setValue(e.target.value)}
        autoSize={{ minRows: 3, maxRows: 8 }}
      />
      <Flex gap="small">
        <Button
          disabled={lock.busy || !value.trim() || command.busy || retryPending}
          loading={lock.busy}
          onClick={() => void inspect()}
        >
          {text.inspect}
        </Button>
        <Button disabled={lock.busy || command.busy || retryPending} onClick={() => setRows([])}>
          {text.clear}
        </Button>
      </Flex>
      {Boolean(error) && <RequestError error={error} />}
      <span>
        {text.valid} {valid.length} · {text.duplicate} {rows.filter((r) => r.state === 'duplicate').length} ·{' '}
        {text.invalid} {rows.filter((r) => r.state === 'invalid').length}
      </span>
      {rows.length > 0 && (
        <Table
          size="small"
          rowKey={(_, i) => String(i)}
          dataSource={rows}
          columns={[
            { title: text.barcode, dataIndex: 'barcode' },
            {
              title: text.product,
              render: (_, row) => (
                <>
                  <div>{products.find((p) => p.productCode === row.productCode)?.productName ?? text.unknown}</div>
                  {isInternalProductCode(row.productCode) ? null : (
                    <Typography.Text type="secondary">{row.productCode}</Typography.Text>
                  )}
                </>
              ),
            },
            { title: text.result, dataIndex: 'reason' },
          ]}
        />
      )}
      <Button
        disabled={!valid.length || command.busy || lock.busy || pending.length > 0}
        loading={command.busy}
        onClick={() => void add()}
      >
        {text.count(valid.length)}
      </Button>
    </Flex>
  );
}
