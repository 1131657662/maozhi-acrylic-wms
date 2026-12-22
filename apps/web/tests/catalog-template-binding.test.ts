import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  canCommitValidation,
  createValidationEpoch,
  invalidateValidationContext,
  isValidationTicketCurrent,
  selectValidationFile,
  startValidationTicket,
  templateContextKey,
} from '../src/features/catalog/template-validation-binding';

/** 仅用于身份引用比较的 File 替身（真实浏览器里 File 同样是对象引用）。 */
function fakeFile(name: string, size = 10): File {
  return { name, size, lastModified: 1 } as unknown as File;
}

const ctx = templateContextKey({
  versionId: 7,
  ownerCode: 'S0001',
  templateId: 'tpl-1',
  templateVersion: 2,
  sourceSnapshotSha256: 'a'.repeat(64),
  sourceKeyDefSha256: 'b'.repeat(64),
});

test('R04 校验绑定：当前文件 + 最新序号的结果才有效', () => {
  const fileA = fakeFile('A.xlsx');
  let epoch = createValidationEpoch(ctx);
  assert.equal(startValidationTicket(epoch).ticket, null, '未选文件不能发起校验');
  epoch = selectValidationFile(epoch, fileA);
  const started = startValidationTicket(epoch);
  assert.ok(started.ticket);
  assert.equal(isValidationTicketCurrent(started.epoch, started.ticket), true);
  assert.equal(canCommitValidation(started.epoch, started.ticket), true);
  // 同一份结果仍有效时重复询问仍是当前。
  assert.equal(isValidationTicketCurrent(started.epoch, { ...started.ticket }), true);
});

test('R04 校验绑定：在途换文件，旧响应过期；只接受新文件的新请求', () => {
  const fileA = fakeFile('A.xlsx');
  const fileB = fakeFile('B.xlsx');
  let epoch = selectValidationFile(createValidationEpoch(ctx), fileA);
  const slowA = startValidationTicket(epoch);
  epoch = slowA.epoch;
  // A 在途时换 B：序号推进、当前文件变为 B。
  epoch = selectValidationFile(epoch, fileB);
  assert.equal(isValidationTicketCurrent(epoch, slowA.ticket), false);
  assert.equal(canCommitValidation(epoch, slowA.ticket), false);
  // 对 B 发起校验：B 的票有效，A 的旧票仍无效（即使 A 更晚返回也不能再生效）。
  const fastB = startValidationTicket(epoch);
  epoch = fastB.epoch;
  assert.equal(isValidationTicketCurrent(epoch, fastB.ticket), true);
  assert.equal(isValidationTicketCurrent(epoch, slowA.ticket), false);
  assert.equal(canCommitValidation(epoch, slowA.ticket), false);
});

test('R04 校验绑定：在途删除文件，旧响应不复活；重新选文件后必须重新校验', () => {
  const fileA = fakeFile('A.xlsx');
  const fileB = fakeFile('B.xlsx');
  let epoch = selectValidationFile(createValidationEpoch(ctx), fileA);
  const slowA = startValidationTicket(epoch);
  epoch = slowA.epoch;
  // 移除文件：当前无文件。
  epoch = selectValidationFile(epoch, null);
  assert.equal(epoch.file, null);
  assert.equal(isValidationTicketCurrent(epoch, slowA.ticket), false);
  assert.equal(startValidationTicket(epoch).ticket, null);
  // 重新选择文件 B：旧 A 的票依然无效，不能直接应用/显示旧结果。
  epoch = selectValidationFile(epoch, fileB);
  assert.equal(isValidationTicketCurrent(epoch, slowA.ticket), false);
  assert.equal(isValidationTicketCurrent(epoch, fastTicketFor(epoch)), false);
  const startedB = startValidationTicket(epoch);
  assert.equal(isValidationTicketCurrent(startedB.epoch, startedB.ticket), true);
});

function fastTicketFor(epoch: ReturnType<typeof createValidationEpoch>) {
  // 构造一个“序号/文件都匹配但上下文不同”的伪票，确保上下文也参与判定。
  return { seq: epoch.seq, file: epoch.file as File, contextKey: 'other-context' };
}

test('R04 校验绑定：连续校验乱序（A 慢 B 快），最终只认 B 的票', () => {
  const fileA = fakeFile('A.xlsx');
  const fileB = fakeFile('B.xlsx');
  let epoch = selectValidationFile(createValidationEpoch(ctx), fileA);
  const requestA = startValidationTicket(epoch);
  epoch = requestA.epoch;
  epoch = selectValidationFile(epoch, fileB);
  const requestB = startValidationTicket(epoch);
  epoch = requestB.epoch;
  // 即使响应到达顺序是 B 先、A 后：A 的票不满足最新序号/当前文件，一律丢弃。
  assert.equal(isValidationTicketCurrent(epoch, requestA.ticket), false);
  assert.equal(isValidationTicketCurrent(epoch, requestB.ticket), true);
});

test('R04 校验绑定：同名同大小但不同文件对象不视为同一文件；重新选择也会推进序号', () => {
  const first = fakeFile('same.xlsx', 128);
  const second = fakeFile('same.xlsx', 128);
  let epoch = selectValidationFile(createValidationEpoch(ctx), first);
  const started = startValidationTicket(epoch);
  epoch = started.epoch;
  assert.equal(isValidationTicketCurrent(epoch, started.ticket), true);
  // 重新选择（哪怕同名同大小）得到新的 File 对象 → 旧票作废。
  epoch = selectValidationFile(epoch, second);
  assert.equal(isValidationTicketCurrent(epoch, started.ticket), false);
  // 直接把文件换成另一个引用（无序号推进）也必须判定为过期（文件对象参与判定）。
  const withOtherFile = { ...epoch, file: second };
  assert.equal(isValidationTicketCurrent(withOtherFile, { ...started.ticket, seq: withOtherFile.seq, contextKey: withOtherFile.contextKey }), false);
});

test('R04 校验绑定：模板/版本/货主上下文变化使旧票失效；模板上下文键随硬上下文变化', () => {
  const fileA = fakeFile('A.xlsx');
  const base = { versionId: 7, ownerCode: 'S0001', templateId: 'tpl-1', templateVersion: 2, sourceSnapshotSha256: 'a'.repeat(64), sourceKeyDefSha256: 'b'.repeat(64) };
  const key = templateContextKey(base);
  assert.equal(key, ctx);
  assert.notEqual(templateContextKey({ ...base, templateVersion: 3 }), key);
  assert.notEqual(templateContextKey({ ...base, sourceSnapshotSha256: 'c'.repeat(64) }), key);
  assert.notEqual(templateContextKey({ ...base, sourceKeyDefSha256: 'd'.repeat(64) }), key);
  assert.notEqual(templateContextKey({ ...base, templateId: 'tpl-2' }), key);
  assert.notEqual(templateContextKey({ ...base, ownerCode: 'S0002' }), key);
  assert.notEqual(templateContextKey({ ...base, versionId: 8 }), key);
  const nextKey = templateContextKey({ ...base, sourceSnapshotSha256: 'c'.repeat(64) });
  let epoch = selectValidationFile(createValidationEpoch(key), fileA);
  const started = startValidationTicket(epoch);
  epoch = started.epoch;
  assert.equal(canCommitValidation(epoch, started.ticket), true);
  // 模板上下文变化：旧序号作废，已选文件保留但必须按新上下文重新校验。
  epoch = invalidateValidationContext(epoch, nextKey);
  assert.equal(epoch.file, fileA);
  assert.equal(epoch.contextKey, nextKey);
  assert.equal(isValidationTicketCurrent(epoch, started.ticket), false);
  assert.equal(canCommitValidation(epoch, started.ticket), false);
  const restarted = startValidationTicket(epoch);
  assert.equal(restarted.ticket?.contextKey, nextKey);
  assert.equal(isValidationTicketCurrent(restarted.epoch, restarted.ticket), true);
});

test('R04 校验绑定：应用弹窗打开后换/删文件或重新校验，捕获的票无法通过提交前复检', () => {
  const fileA = fakeFile('A.xlsx');
  const fileB = fakeFile('B.xlsx');
  let epoch = selectValidationFile(createValidationEpoch(ctx), fileA);
  const started = startValidationTicket(epoch);
  epoch = started.epoch;
  const captured = started.ticket!;
  assert.equal(canCommitValidation(epoch, captured), true);
  // 弹窗打开后换文件 → 复检失败。
  const swapped = selectValidationFile(epoch, fileB);
  assert.equal(canCommitValidation(swapped, captured), false);
  // 弹窗打开后移除文件 → 复检失败。
  const removed = selectValidationFile(epoch, null);
  assert.equal(canCommitValidation(removed, captured), false);
  // 弹窗打开后重新校验（同文件再校验，序号推进）→ 旧票复检失败，必须按新票确认。
  const again = startValidationTicket(epoch);
  assert.equal(canCommitValidation(again.epoch, captured), false);
  assert.equal(canCommitValidation(again.epoch, again.ticket), true);
  // 上下文失效同样令捕获票失效。
  assert.equal(canCommitValidation(invalidateValidationContext(epoch, 'ctx-2'), captured), false);
});
