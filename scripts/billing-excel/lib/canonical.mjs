import { createHash } from 'node:crypto';
import { fail } from './errors.mjs';

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]));
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

export function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function computeSnapshotSha256(frozen) {
  const { snapshotSha256: _ignored, ...payload } = frozen;
  return sha256Text(canonicalJson(payload));
}

export function assertSnapshotHash(frozen) {
  if (typeof frozen.snapshotSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(frozen.snapshotSha256)) {
    fail('SNAPSHOT_HASH_FORMAT', 'snapshotSha256 必须是 64 位小写十六进制');
  }
  const actual = computeSnapshotSha256(frozen);
  if (actual !== frozen.snapshotSha256) {
    fail('SNAPSHOT_HASH_MISMATCH', '冻结输入哈希不匹配，拒绝生成核对 Excel');
  }
}
