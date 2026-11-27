import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanCheckReasonText, type ScanCandidateCheckResult } from '@wms/contracts';
import {
  PasteCheckError,
  inspectPaste,
  resumePasteCheck,
  type PasteRow,
} from '../../web/src/features/scan-workbench/paste-check.ts';
import { text } from '../../web/src/features/scan-workbench/copy.ts';

function result(barcodes: string[], acceptable: (barcode: string, index: number) => boolean = () => true) {
  return {
    items: barcodes.map((barcode, index) => ({
      barcode,
      acceptable: acceptable(barcode, index),
      reasonCode: acceptable(barcode, index) ? ('available' as const) : ('already_recorded' as const),
      reason: acceptable(barcode, index) ? scanCheckReasonText.available : scanCheckReasonText.already_recorded,
    })),
  } satisfies ScanCandidateCheckResult;
}

test('F11 paste check: 200 lines are sent as two ≤100 batches in order, no merge or loss', async () => {
  const barcodes = Array.from({ length: 200 }, (_, index) => `PASTE-${String(index).padStart(6, '0')}`);
  const batches: string[][] = [];
  const progress: number[] = [];
  const rows = await inspectPaste({
    input: barcodes.join('\n'),
    productCode: 'ACR-032',
    previous: [],
    send: async (batch) => {
      batches.push(batch);
      return result(batch);
    },
    onRows: (next) => progress.push(next.length),
  });
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [100, 100],
  );
  assert.deepEqual(batches[0], barcodes.slice(0, 100));
  assert.deepEqual(batches[1], barcodes.slice(100));
  assert.deepEqual(
    rows.map((row) => row.barcode),
    barcodes,
  );
  assert.ok(rows.every((row) => row.state === 'valid' && row.reason === scanCheckReasonText.available));
  assert.deepEqual(progress, [200, 200]);
});

test('F11 paste check: local duplicate and format rows stay local, order and reasons preserved', async () => {
  const sent: string[][] = [];
  const lines = ['CHECK-1', 'CHECK-1', 'bad format!', 'CHECK-2'];
  const rows = await inspectPaste({
    input: lines.join('\n'),
    productCode: 'ACR-032',
    previous: [],
    send: async (batch) => {
      sent.push(batch);
      return result(batch);
    },
  });
  assert.deepEqual(sent, [['CHECK-1', 'CHECK-2']]);
  assert.deepEqual(
    rows.map((row) => row.barcode),
    lines,
  );
  assert.deepEqual(
    rows.map((row) => row.state),
    ['valid', 'duplicate', 'invalid', 'valid'],
  );
  assert.equal(rows[1]!.reason, scanCheckReasonText.duplicate_in_request);
  assert.equal(rows[2]!.reason, scanCheckReasonText.bad_format);
});

test('F11 paste check: server reason codes map to saved/dedup/invalid states', async () => {
  const barcodes = ['OK-1', 'REC-1', 'MISS-1', 'BAD-1'];
  const rows = await inspectPaste({
    input: barcodes.join('\n'),
    productCode: 'ACR-032',
    previous: [],
    send: async () => ({
      items: [
        { barcode: 'OK-1', acceptable: true, reasonCode: 'available', reason: scanCheckReasonText.available },
        {
          barcode: 'REC-1',
          acceptable: false,
          reasonCode: 'already_recorded',
          reason: scanCheckReasonText.already_recorded,
        },
        { barcode: 'MISS-1', acceptable: false, reasonCode: 'not_in_order', reason: scanCheckReasonText.not_in_order },
        { barcode: 'BAD-1', acceptable: false, reasonCode: 'bad_format', reason: scanCheckReasonText.bad_format },
      ],
    }),
  });
  assert.deepEqual(
    rows.map((row) => row.state),
    ['valid', 'duplicate', 'invalid', 'invalid'],
  );
  assert.deepEqual(
    rows.map((row) => row.reason),
    [
      scanCheckReasonText.available,
      scanCheckReasonText.already_recorded,
      scanCheckReasonText.not_in_order,
      scanCheckReasonText.bad_format,
    ],
  );
});

test('F11 paste check: failed batch is retried alone; returned batch is not resent', async () => {
  const barcodes = Array.from({ length: 200 }, (_, index) => `RETRY-${String(index).padStart(6, '0')}`);
  const batches: string[][] = [];
  let failOnce = true;
  const send = async (batch: string[]) => {
    batches.push(batch);
    if (batch[0] === 'RETRY-000100' && failOnce) {
      failOnce = false;
      throw new Error('提交内容过大，请分批提交');
    }
    return result(batch);
  };
  let rows: PasteRow[] = [];
  let pending: string[] = [];
  try {
    rows = await inspectPaste({ input: barcodes.join('\n'), productCode: 'ACR-032', previous: [], send });
    assert.fail('expected PasteCheckError');
  } catch (error) {
    assert.ok(error instanceof PasteCheckError);
    rows = error.rows;
    pending = error.pending;
    assert.equal(error.message, '提交内容过大，请分批提交');
  }
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [100, 100],
  );
  assert.equal(pending.length, 100);
  assert.deepEqual(pending, barcodes.slice(100));
  assert.deepEqual(
    rows.slice(0, 100).map((row) => row.state),
    Array(100).fill('valid'),
  );
  assert.deepEqual(
    rows.slice(100).map((row) => row.state),
    Array(100).fill('checking'),
  );
  const resumed = await resumePasteCheck({ pending, rows, send });
  assert.equal(batches.length, 3);
  assert.deepEqual(batches[2], barcodes.slice(100));
  assert.ok(resumed.every((row) => row.state === 'valid'));
  assert.deepEqual(
    resumed.map((row) => row.barcode),
    barcodes,
  );
});

test('F11 paste check: mismatched batch response fails that batch and keeps pending rows', async () => {
  const barcodes = ['A-1', 'A-2', 'A-3'];
  await assert.rejects(
    inspectPaste({
      input: barcodes.join('\n'),
      productCode: 'ACR-032',
      previous: [],
      send: async () => result(barcodes.slice(0, 2)),
    }),
    (error: unknown) => {
      assert.ok(error instanceof PasteCheckError);
      assert.deepEqual(error.pending, barcodes);
      assert.ok(error.rows.every((row) => row.state === 'checking'));
      return true;
    },
  );
});

test('F11 paste check: over-limit input is rejected before any request', async () => {
  let calls = 0;
  const lines = Array.from({ length: 201 }, (_, index) => `LIMIT-${index}`);
  await assert.rejects(
    inspectPaste({
      input: lines.join('\n'),
      productCode: 'ACR-032',
      previous: [],
      send: async (batch) => {
        calls += 1;
        return result(batch);
      },
    }),
    new Error(text.limit(200)),
  );
  assert.equal(calls, 0);
});
