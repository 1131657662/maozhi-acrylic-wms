import { randomBytes, randomUUID } from 'node:crypto';
import { AUTH_POLICY, SESSION_TTL_MS, type SessionChannel } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { hash } from '../../shared/hash.ts';

/** 按渠道 TTL 签发会话：Web/小程序 8h，PDA 30d（服务端预留）。 */
export async function issueSession(
  db: Database,
  input: { username: string; channel: SessionChannel; epoch: number; now?: number },
): Promise<string> {
  const token = randomBytes(AUTH_POLICY.tokenBytes).toString('base64url');
  const now = input.now ?? Date.now();
  await db.run(
    `INSERT INTO sessions(token_hash,username,channel,expires_at,id,created_at,epoch)
    VALUES(?,?,?,?,?,?,?)`,
    [
      hash(token),
      input.username,
      input.channel,
      now + SESSION_TTL_MS[input.channel],
      randomUUID(),
      sqlDate(new Date(now).toISOString()),
      input.epoch,
    ],
  );
  return token;
}
