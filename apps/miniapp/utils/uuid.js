let lastTimestamp = 0;
let sameTimestampSequence = 0;

/** 生成稳定的 RFC 4122 v4 形状 UUID；同一动作只生成一次并持久化复用。 */
function newUuid(random) {
  const rng = typeof random === 'function' ? random : Math.random;
  const now = Date.now();
  if (now === lastTimestamp) sameTimestampSequence += 1;
  else {
    lastTimestamp = now;
    sameTimestampSequence = 0;
  }
  const bytes = [];
  for (let i = 0; i < 16; i += 1) bytes.push(Math.floor(rng() * 256) & 0xff);
  bytes[0] = (bytes[0] ^ (now & 0xff)) & 0xff;
  bytes[1] = (bytes[1] ^ ((now >>> 8) & 0xff)) & 0xff;
  bytes[2] = (bytes[2] ^ ((now >>> 16) & 0xff)) & 0xff;
  bytes[3] = (bytes[3] ^ sameTimestampSequence) & 0xff;
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

module.exports = { newUuid, isUuid };
